/**
 * Sudoku engine: makes puzzles on the phone (no server, works offline) and explains the next step as a hint.
 *
 * Every puzzle can be solved by logic alone, never by guessing. Clues are removed only while the logic solver
 * below still finishes the grid, and a grid that logic can finish has exactly one solution.
 * - easy:   single-candidate steps, many clues
 * - medium: the same steps, fewer clues
 * - hard:   also needs locked numbers, pairs or triples
 * Pure functions, no database or UI. Cells are numbered 0-80 (row by row), 0 = empty, candidates are bitmasks.
 */
export type SudokuLevel = 'easy' | 'medium' | 'hard';
export const SUDOKU_LEVELS: { key: SudokuLevel; label: string }[] = [
  { key: 'easy', label: 'Easy' }, { key: 'medium', label: 'Medium' }, { key: 'hard', label: 'Hard' },
];
export const levelLabel = (l: string) => SUDOKU_LEVELS.find((x) => x.key === l)?.label ?? l;

/** Fewest clues per level. Hard stops earlier when no more can go. */
const CLUES: Record<SudokuLevel, number> = { easy: 40, medium: 31, hard: 24 };

/** What is saved for a game. Strings and numbers only, so the export stays readable. */
export interface SudokuState {
  /** 81 digits, 0 = empty */
  puzzle: string;
  solution: string;
  /** The grid as filled in so far, clues included */
  cells: string;
  /** Pencil notes per cell: bit 0 = 1 ... bit 8 = 9 */
  notes: number[];
}

const ALL = 0x1ff;
export const bit = (d: number) => 1 << (d - 1);
const bitCount = (m: number) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
const digitOf = (m: number) => 32 - Math.clz32(m);
const digitsOf = (m: number) => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => m & bit(d));
export const rowOf = (i: number) => Math.floor(i / 9);
export const colOf = (i: number) => i % 9;
export const boxOf = (i: number) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

/** 0-8 rows, 9-17 columns, 18-26 boxes */
const UNITS: number[][] = Array.from({ length: 27 }, () => []);
for (let i = 0; i < 81; i++) {
  UNITS[rowOf(i)].push(i);
  UNITS[9 + colOf(i)].push(i);
  UNITS[18 + boxOf(i)].push(i);
}
export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) =>
  [...new Set([...UNITS[rowOf(i)], ...UNITS[9 + colOf(i)], ...UNITS[18 + boxOf(i)]])].filter((j) => j !== i));

export const parseGrid = (g: string) => Array.from(g, Number);
export const gridString = (g: number[]) => g.join('');

const BOX_NAMES = ['top left', 'top middle', 'top right', 'middle left', 'centre', 'middle right',
  'bottom left', 'bottom middle', 'bottom right'];
const unitName = (u: number) => u < 9 ? `row ${u + 1}` : u < 18 ? `column ${u - 8}` : `the ${BOX_NAMES[u - 18]} box`;

function candidates(grid: number[]): number[] {
  return grid.map((v, i) => {
    if (v) return 0;
    let m = ALL;
    for (const p of PEERS[i]) if (grid[p]) m &= ~bit(grid[p]);
    return m;
  });
}

// ---------- logic solver ----------

interface Single { cell: number; digit: number; unit: number | null }

/** A number with only one place in a box, row or column, or a cell with only one number left. */
function findSingle(cand: number[]): Single | null {
  for (let n = 0; n < 27; n++) {
    const u = (n + 18) % 27; // boxes first: easiest to see
    let once = 0;
    let more = 0;
    for (const i of UNITS[u]) { more |= once & cand[i]; once |= cand[i]; }
    const only = once & ~more;
    if (only) {
      const b = only & -only;
      return { cell: UNITS[u].find((i) => cand[i] & b)!, digit: digitOf(b), unit: u };
    }
  }
  for (let i = 0; i < 81; i++) if (bitCount(cand[i]) === 1) return { cell: i, digit: digitOf(cand[i]), unit: null };
  return null;
}

interface Elimination { why: string; removed: Map<number, number> }

/** Removes `mask` from `cells`; null if there was nothing to remove. */
function remove(cand: number[], cells: number[], mask: number, why: () => string): Elimination | null {
  const removed = new Map<number, number>();
  for (const i of cells) {
    if (cand[i] & mask) { removed.set(i, cand[i] & mask); cand[i] &= ~mask; }
  }
  return removed.size ? { why: why(), removed } : null;
}

const list = (ds: number[]) => `${ds.slice(0, -1).join(', ')} and ${ds[ds.length - 1]}`;

/** One step that rules numbers out without placing any. Changes `cand`. */
function eliminate(cand: number[]): Elimination | null {
  // Locked numbers: all places for a digit in one unit also lie in another, so the rest of that one is out.
  for (let u = 0; u < 27; u++) {
    for (let d = 1; d <= 9; d++) {
      const at = UNITS[u].filter((i) => cand[i] & bit(d));
      if (at.length < 2 || at.length > 3) continue;
      const others = u >= 18 ? [rowOf(at[0]), 9 + colOf(at[0])] : [18 + boxOf(at[0])];
      for (const o of others) {
        if (!at.every((i) => UNITS[o].includes(i))) continue;
        const e = remove(cand, UNITS[o].filter((i) => !at.includes(i)), bit(d),
          () => `In ${unitName(u)}, ${d} can only go in ${unitName(o)}. So no other cell in ${unitName(o)} can be ${d}.`);
        if (e) return e;
      }
    }
  }
  // Pairs and triples: n cells in a unit that share the same n numbers keep them for themselves.
  for (const size of [2, 3]) {
    for (let u = 0; u < 27; u++) {
      const cells = UNITS[u].filter((i) => cand[i] && bitCount(cand[i]) <= size);
      const groups = cells.flatMap((a, x) => cells.slice(x + 1).flatMap((b, y) =>
        size === 2 ? [[a, b]] : cells.slice(x + y + 2).map((c) => [a, b, c])));
      for (const g of groups) {
        const mask = g.reduce((m, i) => m | cand[i], 0);
        if (bitCount(mask) !== size) continue;
        const e = remove(cand, UNITS[u].filter((i) => !g.includes(i)), mask,
          () => `In ${unitName(u)}, ${size === 2 ? 'two' : 'three'} cells share ${list(digitsOf(mask))} between them. ` +
            `So no other cell in ${unitName(u)} can be any of those.`);
        if (e) return e;
      }
    }
  }
  // Hidden pairs: two numbers with the same two places leave no room for others there.
  for (let u = 0; u < 27; u++) {
    for (let a = 1; a < 9; a++) {
      const at = UNITS[u].filter((i) => cand[i] & bit(a));
      if (at.length !== 2) continue;
      for (let b = a + 1; b <= 9; b++) {
        const bt = UNITS[u].filter((i) => cand[i] & bit(b));
        if (bt.length !== 2 || bt[0] !== at[0] || bt[1] !== at[1]) continue;
        const e = remove(cand, at, ALL & ~(bit(a) | bit(b)),
          () => `In ${unitName(u)}, ${a} and ${b} only fit in the same two cells. So nothing else can go in those two.`);
        if (e) return e;
      }
    }
  }
  return null;
}

function place(grid: number[], cand: number[], { cell, digit }: Single) {
  grid[cell] = digit;
  cand[cell] = 0;
  for (const p of PEERS[cell]) cand[p] &= ~bit(digit);
}

/** Can logic finish the grid? With `basic`, using only single-candidate steps. */
export function solvable(puzzle: number[], basic: boolean): boolean {
  const grid = [...puzzle];
  const cand = candidates(grid);
  let left = grid.filter((v) => !v).length;
  while (left) {
    const s = findSingle(cand);
    if (s) { place(grid, cand, s); left--; } else if (basic || !eliminate(cand)) return false;
  }
  return true;
}

// ---------- making puzzles ----------

function shuffled<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** A random full grid: always fill the cell with the fewest options, step back when stuck. */
function fullGrid(): number[] {
  const grid: number[] = Array(81).fill(0);
  const fill = (): boolean => {
    let best = -1;
    let options = 0;
    let fewest = 10;
    for (let i = 0; i < 81 && fewest > 1; i++) {
      if (grid[i]) continue;
      let m = ALL;
      for (const p of PEERS[i]) if (grid[p]) m &= ~bit(grid[p]);
      const n = bitCount(m);
      if (n < fewest) { best = i; options = m; fewest = n; }
    }
    if (best < 0) return true;
    for (const d of shuffled(digitsOf(options))) {
      grid[best] = d;
      if (fill()) return true;
    }
    grid[best] = 0;
    return false;
  };
  fill();
  return grid;
}

export function newSudoku(level: SudokuLevel): SudokuState {
  for (let attempt = 0; ; attempt++) {
    const solution = fullGrid();
    const puzzle = [...solution];
    let clues = 81;
    for (const i of shuffled(Array.from({ length: 81 }, (_, x) => x))) {
      if (clues <= CLUES[level]) break;
      puzzle[i] = 0;
      if (solvable(puzzle, level !== 'hard')) clues--;
      else puzzle[i] = solution[i];
    }
    // A hard puzzle must really need more than the basic steps. About one in three does, so this takes a few tries.
    if (level === 'hard' && solvable(puzzle, true) && attempt < 100) continue;
    const p = gridString(puzzle);
    return { puzzle: p, solution: gridString(solution), cells: p, notes: Array(81).fill(0) };
  }
}

// ---------- playing ----------

/** Cells that clash: the same number twice in a row, column or box. */
export function clashes(grid: number[]): Set<number> {
  const out = new Set<number>();
  grid.forEach((v, i) => { if (v && PEERS[i].some((p) => grid[p] === v)) out.add(i); });
  return out;
}

/** Writes a number (0 = clear) and drops it from the notes of the cells it rules out. Clues can't be changed. */
export function setCell(st: SudokuState, cell: number, digit: number): SudokuState {
  if (st.puzzle[cell] !== '0') return st;
  const cells = parseGrid(st.cells);
  const notes = [...st.notes];
  cells[cell] = digit;
  notes[cell] = 0;
  if (digit) for (const p of PEERS[cell]) notes[p] &= ~bit(digit);
  return { ...st, cells: gridString(cells), notes };
}

export function toggleNote(st: SudokuState, cell: number, digit: number): SudokuState {
  if (st.cells[cell] !== '0') return st;
  const notes = [...st.notes];
  notes[cell] ^= bit(digit);
  return { ...st, notes };
}

export const isSolved = (st: SudokuState) => st.cells === st.solution;

export interface Hint {
  cell: number;
  text: string;
  /** The number to put there, or 0 to clear a wrong one */
  digit: number;
}

/** The next step in words. It points at a cell and says why, but leaves the number to the player where it can. */
export function hint(st: SudokuState): Hint | null {
  const grid = parseGrid(st.cells);
  const wrong = grid.findIndex((v, i) => v !== 0 && String(v) !== st.solution[i]);
  if (wrong >= 0) return { cell: wrong, digit: 0, text: `The ${grid[wrong]} in this cell isn't right.` };
  const empty = grid.indexOf(0);
  if (empty < 0) return null;

  const cand = candidates(grid);
  const steps: Elimination[] = [];
  for (;;) {
    const found = findSingle(cand);
    if (found) {
      const { cell, digit, unit } = found;
      // The step that made this one possible, if it took more than looking.
      const because = steps.filter((e) => unit == null
        ? e.removed.has(cell)
        : UNITS[unit].some((i) => (e.removed.get(i) ?? 0) & bit(digit))).pop();
      const text = unit == null ? 'Only one number still fits in this cell.'
        : `Look at ${unitName(unit)}: there is only one place left for ${digit}.`;
      return { cell, digit, text: because ? `${because.why} ${text}` : text };
    }
    const e = eliminate(cand);
    if (!e) return { cell: empty, digit: Number(st.solution[empty]), text: 'Try this cell next.' };
    steps.push(e);
  }
}
