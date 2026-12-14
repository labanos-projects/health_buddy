#!/usr/bin/env python3
"""
Pull your own data from Garmin's Personal API and write a Health Buddy import file.

Your data goes Garmin -> this Mac -> a file you import in the app ("My data" -> "Import from file").
No server, nothing stored except the output file.

Setup (once):
  1. Create a Personal API key in Garmin Connect (web) and save it in your Mac's Keychain as a
     password item. Note the item's name ("service" / "Where" field in Keychain Access).
  2. Run:  python3 garmin_personal_api.py --keychain "<item name>"
     macOS asks once whether "security" may read the item: choose Always Allow.

Options:
  --since YYYY-MM-DD   first day to fetch (default: 2026-03-01)
  --out PATH           output file (default: iCloud Drive/Health Buddy/ so it shows up in Files on the iPhone)
  --probe              only print the shape of what each endpoint returns (field names), write nothing

Standard library only. The API key and tokens are never printed or written to disk.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.parse

BASE = "https://personal.connectapi.garmin.com"
TOKEN_URL = BASE + "/personalapitoken-service/personal-api/personal-api-key/token"
UA = "HealthBuddy-personal-pull/1.0"

# Same activity mapping as the app's Garmin export import (src/garmin/parse.ts).
ACTIVITY_TYPES = {
    "running": "running", "treadmill_running": "running", "trail_running": "running", "track_running": "running",
    "indoor_running": "running", "virtual_run": "running",
    "cycling": "cycling", "road_biking": "cycling", "mountain_biking": "cycling", "gravel_cycling": "cycling",
    "virtual_ride": "cycling", "e_bike_fitness": "cycling",
    "walking": "walk", "casual_walking": "walk", "speed_walking": "walk",
    "hiking": "hiking", "golf": "golf", "soccer": "soccer", "football": "soccer", "handball": "handball",
    "strength_training": "gym", "hiit": "gym", "elliptical": "gym", "indoor_cardio": "gym", "indoor_rowing": "gym",
    "stair_climbing": "gym", "fitness_equipment": "gym", "indoor_cycling": "gym", "cardio": "gym", "training": "gym",
    "yoga": "yoga", "pilates": "pilates",
    "lap_swimming": "swimming", "open_water_swimming": "swimming", "swimming": "swimming",
}


def stable_id(key: str) -> str:
    """Same as the app's stableId(): ids match rows from the Garmin export import, so nothing is duplicated."""
    h = hashlib.sha256(key.encode()).hexdigest()
    return f"{h[0:8]}-{h[8:12]}-5{h[13:16]}-a{h[17:20]}-{h[20:32]}"


def read_key(item: str) -> str:
    try:
        out = subprocess.run(["security", "find-generic-password", "-s", item, "-w"],
                             capture_output=True, text=True, check=True)
    except subprocess.CalledProcessError:
        # Maybe it was saved with that name as the label instead of the service.
        try:
            out = subprocess.run(["security", "find-generic-password", "-l", item, "-w"],
                                 capture_output=True, text=True, check=True)
        except subprocess.CalledProcessError:
            sys.exit(f'Could not read "{item}" from the Keychain. Check the item name (Keychain Access -> "Where" or "Name").')
    raw = out.stdout.rstrip("\n")
    key = raw.strip().strip("[]<>\"'")
    if not key:
        sys.exit("The Keychain item is empty.")
    notes = []
    if raw != key:
        notes.append("removed surrounding spaces/brackets/quotes")
    if any(c.isspace() for c in key):
        notes.append("WARNING: the key contains spaces or line breaks")
    print(f"Key from Keychain: {len(key)} characters" + (f" ({'; '.join(notes)})" if notes else ""))
    return key


def http(method: str, url: str, headers: dict, data: bytes | None = None):
    """HTTP via macOS's curl: the Python that ships with Apple's command-line tools links an old LibreSSL
    without TLS 1.3, which Garmin requires. Headers go to curl on stdin, so the key/token never appear in
    the process list."""
    cfg = "".join(f'header = "{k}: {v}"\n' for k, v in {"User-Agent": UA, "Accept": "application/json", **headers}.items())
    for attempt in range(4):
        cmd = ["curl", "-sS", "--max-time", "60", "-K", "-", "-X", method, "-w", "\n%{http_code}", url]
        if data:
            cmd += ["--data-binary", data.decode()]
        p = subprocess.run(cmd, input=cfg, capture_output=True, text=True)
        if p.returncode != 0:
            raise SystemExit(f"{method} {url.split('?')[0]} failed: {p.stderr.strip()[:300]}")
        body, _, code = p.stdout.rpartition("\n")
        code = int(code or 0)
        if code == 429 and attempt < 3:
            time.sleep(10 * (attempt + 1))
            continue
        if code >= 400:
            hint = ""
            if code == 401 and "token" in url:
                hint = ("\nGarmin rejected the key. Check that the Keychain item holds exactly the key Garmin showed "
                        "(not its name), that it hasn't expired, and that it wasn't deleted in Garmin Connect.")
            raise SystemExit(f"{method} {url.split('?')[0]} -> HTTP {code}: {body[:300]}{hint}")
        if not body.strip():
            return None
        try:
            return json.loads(body)
        except json.JSONDecodeError:
            return body.strip()
    raise SystemExit("Too many retries (rate limited).")


def get_token(key: str) -> str:
    # The token comes back as plain text (a JWT), not JSON, so accept anything here.
    resp = http("POST", TOKEN_URL, {"Authorization": f"ApiKey {key}", "Accept": "*/*"})
    if isinstance(resp, dict):
        for k in ("access_token", "accessToken", "token"):
            if resp.get(k):
                return resp[k]
        raise SystemExit(f"Token response had no token field (fields: {sorted(resp)})")
    if isinstance(resp, str) and resp:
        return resp
    raise SystemExit("Unexpected token response.")


def chunks(start: dt.date, end: dt.date, days: int):
    cur = start
    while cur <= end:
        stop = min(end, cur + dt.timedelta(days=days - 1))
        yield cur, stop
        cur = stop + dt.timedelta(days=1)


def shape(x, depth=0):
    """Field names and types, no values, for --probe."""
    if isinstance(x, dict):
        if depth > 1:
            return "{...}"
        return {k: shape(v, depth + 1) for k, v in list(x.items())[:60]}
    if isinstance(x, list):
        return [shape(x[0], depth)] if x else []
    return type(x).__name__


def first(x):
    if isinstance(x, list):
        return x[0] if x else None
    if isinstance(x, dict):
        for k in ("data", "items", "dailySummaries", "dateWeightList", "activities"):
            if isinstance(x.get(k), list):
                return x[k][0] if x[k] else None
    return x


def steps_value(x):
    """movement.steps is an object; take its count whatever the field is called (value/total/count/...)."""
    if isinstance(x, dict):
        for k in ("value", "total", "count", "totalSteps", "steps"):
            if num(x.get(k)) is not None:
                return x[k]
        nums = [v for k, v in x.items() if num(v) is not None and "goal" not in k.lower()]
        return nums[0] if nums else None
    return num(x)


def num(x):
    return x if isinstance(x, (int, float)) and not isinstance(x, bool) else None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--keychain", required=True, help="Keychain item name holding the Personal API key")
    ap.add_argument("--since", default="2026-03-01")
    ap.add_argument("--out")
    ap.add_argument("--probe", action="store_true")
    a = ap.parse_args()

    since = dt.date.fromisoformat(a.since)
    today = dt.date.today()
    token = get_token(read_key(a.keychain))
    auth = {"Authorization": f"Bearer {token}"}
    get = lambda path, **q: http("GET", BASE + path + ("?" + urllib.parse.urlencode(q) if q else ""), auth)

    if a.probe:
        recent = today - dt.timedelta(days=6)
        probes = {
            "activities": get("/activitylist-service/activities/search/activities",
                              startDate=since.isoformat(), endDate=today.isoformat(), start=0, limit=1),
            "sleep": get("/sleep-service/sleep/dailySleepSummariesByDate", startDate=recent.isoformat(), endDate=today.isoformat()),
            "dailysummaries": get("/usersummary-service/v2/dailysummaries", startDate=recent.isoformat(), endDate=today.isoformat()),
            "weight": get(f"/weight-service/weight/all/{since.isoformat()}/{today.isoformat()}"),
            "vo2max": get(f"/metrics-service/metrics/maxmet/daily/{recent.isoformat()}/{today.isoformat()}"),
        }
        for name, resp in probes.items():
            print(f"\n== {name}: top level {type(resp).__name__}"
                  + (f" with keys {sorted(resp)[:20]}" if isinstance(resp, dict) else f" of {len(resp)}" if isinstance(resp, list) else ""))
            print(json.dumps(shape(first(resp)), indent=1)[:2500])
        ds = first(probes["dailysummaries"]) or {}
        print("\n== movement.steps fields:", json.dumps(shape((ds.get("movement") or {}).get("steps"))))
        # Also how far back activities go, without fetching them all.
        oldest = get("/activitylist-service/activities/search/activities", start=0, limit=1, sortOrder="asc")
        o = first(oldest)
        print("\n== oldest activity available:", (o or {}).get("startTimeLocal") if isinstance(o, dict) else o)
        return

    now = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    base = {"createdAt": now, "updatedAt": now, "source": "garmin_export", "origin": "Garmin API"}
    activities, measurements, sleep = [], {}, []

    # Activities (paginated)
    start = 0
    while True:
        page = get("/activitylist-service/activities/search/activities",
                   startDate=since.isoformat(), endDate=today.isoformat(), start=start, limit=100, sortOrder="asc")
        page = page if isinstance(page, list) else (page or {}).get("activities", [])
        for x in page:
            type_key = ((x.get("activityType") or {}).get("typeKey")) or "other"
            local = str(x.get("startTimeLocal") or "")
            gmt = str(x.get("startTimeGMT") or "")
            start_at = None
            if gmt:
                start_at = dt.datetime.fromisoformat(gmt.replace(" ", "T")[:19]).replace(tzinfo=dt.timezone.utc).isoformat().replace("+00:00", ".000Z")
            dur = num(x.get("duration"))      # seconds
            dist = num(x.get("distance"))     # meters
            name = x.get("activityName")
            activities.append({
                **base, "id": stable_id(f"garmin:activity:{x.get('activityId')}"),
                "date": local[:10], "type": ACTIVITY_TYPES.get(type_key, type_key),
                "durationMin": round(dur / 60, 1) if dur else None,
                "distanceKm": round(dist / 1000, 2) if dist else None,
                "note": name if name and name != type_key else None,
                "startAt": start_at,
                "avgHr": round(x["averageHR"]) if num(x.get("averageHR")) else None,
            })
        print(f"activities: {len(activities)}", end="\r")
        if len(page) < 100:
            break
        start += 100
    print(f"activities: {len(activities)}")

    def put(kind, date, value, unit):
        if value is None or not date:
            return
        measurements[f"{kind}:{date}"] = {**base, "id": stable_id(f"garmin:{kind}:{date}"),
                                          "date": date, "kind": kind, "value": value, "unit": unit}

    # Daily summaries: steps + resting HR (max 1 year per request)
    for s, e in chunks(since, today, 365):
        resp = get("/usersummary-service/v2/dailysummaries", startDate=s.isoformat(), endDate=e.isoformat())
        rows = resp if isinstance(resp, list) else (resp or {}).get("data") or (resp or {}).get("dailySummaries") or []
        for d in rows:
            date = d.get("calendarDate")
            put("steps", date, steps_value((d.get("movement") or {}).get("steps")), "steps")
            put("resting_hr", date, num((d.get("heartRate") or {}).get("restingValue")), "bpm")
            im = d.get("intensityMinutes") or {}
            if steps_value((d.get("movement") or {}).get("steps")) or im:
                put("moderate_min", date, num(im.get("moderate")) or 0, "min")
                put("vigorous_min", date, num(im.get("vigorous")) or 0, "min")
    print(f"daily values: {len(measurements)}")

    # Sleep (max 31 days per request)
    for s, e in chunks(since, today, 31):
        for n in get("/sleep-service/sleep/dailySleepSummariesByDate", startDate=s.isoformat(), endDate=e.isoformat()) or []:
            deep, light, rem = (n.get("deepSleepSeconds") or 0), (n.get("lightSleepSeconds") or 0), (n.get("remSleepSeconds") or 0)
            if deep + light + rem < 3600 or not n.get("calendarDate"):
                continue
            stages = deep + rem > 0
            iso = lambda ms: dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).isoformat().replace("+00:00", ".000Z") if num(ms) else ""
            sleep.append({**base, "id": stable_id(f"garmin:sleep:{n['calendarDate']}"), "date": n["calendarDate"],
                          "asleepMin": round((deep + light + rem) / 60),
                          "deepMin": round(deep / 60) if stages else None, "remMin": round(rem / 60) if stages else None,
                          "coreMin": round(light / 60) if stages else None,
                          "awakeMin": round((n.get("awakeSleepSeconds") or 0) / 60),
                          "startAt": iso(n.get("sleepStartTimestampGMT")), "endAt": iso(n.get("sleepEndTimestampGMT"))})
    print(f"sleep nights: {len(sleep)}")

    # Weight (max 364 days per request); grams in the API
    for s, e in chunks(since, today, 364):
        resp = get(f"/weight-service/weight/all/{s.isoformat()}/{e.isoformat()}") or []
        rows = resp if isinstance(resp, list) else resp.get("dateWeightList") or resp.get("data") or []
        for w in rows:
            g = num(w.get("weight"))
            date = w.get("calendarDate") or (dt.datetime.fromtimestamp(w["date"] / 1000).date().isoformat() if num(w.get("date")) else None)
            if g:
                put("weight", date, round(g / 1000, 1) if g > 1000 else round(g, 1), "kg")

    # VO2max
    for s, e in chunks(since, today, 365):
        for m in get(f"/metrics-service/metrics/maxmet/daily/{s.isoformat()}/{e.isoformat()}") or []:
            for sport in ("generic", "cycling"):
                v = m.get(sport) or {}
                val = num(v.get("vo2MaxPreciseValue")) or num(v.get("vo2MaxValue"))
                date = v.get("calendarDate") or m.get("calendarDate")
                if val and (f"vo2max:{date}" not in measurements or val > measurements[f"vo2max:{date}"]["value"]):
                    put("vo2max", date, round(val, 1), "ml/kg/min")
    print(f"all measurements: {len(measurements)}")

    out = {
        "format": "health_buddy_export", "formatVersion": 3, "schemaVersion": 3, "exportedAt": now,
        "data": {"activities": activities, "measurements": sorted(measurements.values(), key=lambda m: m["date"]),
                 "goals": [], "sleep": sleep, "golfRounds": []},
    }
    path = a.out or os.path.expanduser(
        f"~/Library/Mobile Documents/com~apple~CloudDocs/Health Buddy/garmin-{today.isoformat()}.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(out, f)
    print(f"\nWrote {path}\nOn the iPhone: Health Buddy -> My data -> Import from file -> iCloud Drive -> Health Buddy.")


if __name__ == "__main__":
    main()
