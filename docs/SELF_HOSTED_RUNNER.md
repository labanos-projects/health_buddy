# Building on your own Mac (self-hosted runner)

The TestFlight workflow builds on your Mac by default. GitHub sends the job to a small agent
("runner") on your Mac, and the result goes to TestFlight exactly as before. Signing still uses the
App Store Connect API key from the GitHub secrets; nothing is stored on the Mac.

Takes about 20–30 minutes the first time, mostly waiting for Xcode to download.

## 1. Xcode 26

1. Install **Xcode** from the Mac App Store (or update it), version 26.x.
2. Open Xcode once, accept the license and let it install "additional components". Close it.
3. In Terminal, check that the command-line tools point at it:
   ```bash
   xcode-select -p          # should print /Applications/Xcode.app/Contents/Developer
   xcodebuild -version      # should print Xcode 26.x
   ```
   If the first line is wrong: `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`

## 2. Homebrew and CocoaPods

1. If you don't have Homebrew (`brew --version` fails), install it from https://brew.sh (one command, follow its
   "Next steps" lines at the end).
2. Install CocoaPods: `brew install cocoapods`
3. Check: `pod --version`

Node isn't needed: the workflow installs its own.

## 3. Register the runner with GitHub

1. Go to https://github.com/labanos-projects/health_buddy → **Settings** → **Actions** → **Runners** →
   **New self-hosted runner**.
2. Choose **macOS** and architecture **ARM64** (Apple silicon; choose x64 only on an Intel Mac).
3. GitHub shows a block of commands. Run them in Terminal, **one section at a time**:
   - **Download**: creates `~/actions-runner` (or put it where you like) and downloads the agent.
   - **Configure**: `./config.sh --url … --token …`. Press Enter to accept the defaults for runner group and name,
     and for labels (`self-hosted, macOS, ARM64` are added automatically). Enter for the work folder too.
   - Skip the final `./run.sh`: step 4 runs it as a background service instead.

   The token in those commands expires after an hour; reload the page for a new one if needed.

## 4. Run it in the background

Still in the `actions-runner` folder:

```bash
./svc.sh install
./svc.sh start
./svc.sh status     # should say "Started"
```

It now starts automatically whenever you're logged in on the Mac. On the GitHub page from step 3.1 the runner
should show as **Idle** (green).

To stop it for a while: `./svc.sh stop`. To start again: `./svc.sh start`.

## 5. Make the repo safe for a runner on your Mac

The repo is public, and a self-hosted runner runs whatever a workflow tells it to. Make sure strangers can't
trigger it:

1. Repo **Settings** → **Actions** → **General** → under **Approval for running fork pull request workflows from
   contributors**, choose **Require approval for all external contributors**. Save.
2. That's it: the TestFlight workflow itself only runs when you start it or push an `ios-v*` tag, and CI runs on
   GitHub's own Linux machines, not on your Mac.

## 6. Build

Actions → **iOS build → TestFlight** → **Run workflow** → "Where to build" = **self-hosted** → Run.
The Mac must be on and awake. A build takes ~10–15 minutes the first time (later builds are faster), then
5–30 minutes of Apple processing before it appears in TestFlight.

If the Mac tends to sleep during builds: System Settings → **Battery** / **Energy** → "Prevent automatic sleeping
when the display is off" (on power adapter).

## Troubleshooting

| Symptom | Fix |
|---|---|
| Job stuck on "Waiting for a runner" | Mac asleep/off, or service stopped: `cd ~/actions-runner && ./svc.sh start` |
| "No Xcode 26 found" | Step 1 |
| "CocoaPods missing" | Step 2. If installed but still missing, `./svc.sh stop`, then `./svc.sh start` so the service sees the new PATH |
| Want GitHub's Macs instead | Pick `macos-26` or `macos-15` in "Where to build" |

## Removing it again

GitHub runner page → the runner → **Remove** shows a `./config.sh remove --token …` command. Run
`./svc.sh stop && ./svc.sh uninstall` first, then that command, then delete the `actions-runner` folder.
