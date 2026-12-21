// Pure game logic for Stackline. No React imports, so it can be tested directly.

export type Kind = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export const KINDS: readonly Kind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
export const WIDTH = 10;
export const HEIGHT = 20;

export interface Cell {
  x: number;
  y: number;
}

export interface Piece {
  kind: Kind;
  rot: number;
  /** Column of the box's left edge. */
  x: number;
  /** Row of the box's top edge. May be negative while spawning. */
  y: number;
}

export type Grid = (Kind | null)[][];
export type Rng = () => number;

export interface GameState {
  grid: Grid;
  active: Piece | null;
  /** Increments every time a piece spawns. Used to tell new pieces from moved ones. */
  pieceId: number;
  queue: Kind[];
  bag: Kind[];
  hold: Kind | null;
  canHold: boolean;
  score: number;
  lines: number;
  over: boolean;
  paused: boolean;
  /** Increments on every four-row clear ("stack line"). The UI keys its celebration on it. */
  stackLineId: number;
  /** Points awarded for the most recent stack line. */
  lastBonus: number;
}

/** Extra points for a stack line (four rows at once), per level. */
export const STACK_LINE_BONUS = 500;

/**
 * Actions from a touch gesture carry the piece id the gesture started on. If that
 * piece has already locked, the action is ignored, so a drag that was still
 * in progress can't push the next piece.
 */
export type Action =
  | { type: 'left'; pieceId?: number }
  | { type: 'right'; pieceId?: number }
  | { type: 'rotate'; dir: 1 | -1; pieceId?: number }
  | { type: 'softDrop'; pieceId?: number }
  | { type: 'hardDrop'; pieceId?: number }
  | { type: 'hold' }
  | { type: 'tick' }
  | { type: 'togglePause' }
  | { type: 'restart' };

/**
 * Box size for each piece. Pieces rotate around the centre of their box:
 * the centre block for 3x3 pieces, and the centre point for I (4x4) and O (2x2).
 * That keeps every piece turning on its own centre.
 */
const SIZE: Record<Kind, number> = { I: 4, O: 2, T: 3, S: 3, Z: 3, J: 3, L: 3 };

// Rotation 0 layouts. x = column, y = row (0 is the top row).
const BASE: Record<Kind, Cell[]> = {
  I: [{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }],
  O: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
  T: [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }],
  S: [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
  Z: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 1 }],
  J: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }],
  L: [{ x: 2, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }],
};

export function shapeCells(kind: Kind, rot: number): Cell[] {
  const n = SIZE[kind];
  let cells = BASE[kind];
  const turns = ((rot % 4) + 4) % 4;
  for (let i = 0; i < turns; i++) {
    // One clockwise quarter turn inside the box, about its centre.
    cells = cells.map((c) => ({ x: n - 1 - c.y, y: c.x }));
  }
  return cells;
}

export function pieceCells(p: Piece): Cell[] {
  return shapeCells(p.kind, p.rot).map((c) => ({ x: p.x + c.x, y: p.y + c.y }));
}

export function emptyGrid(): Grid {
  return Array.from({ length: HEIGHT }, () => Array<Kind | null>(WIDTH).fill(null));
}

export function fits(grid: Grid, p: Piece): boolean {
  return pieceCells(p).every(
    ({ x, y }) => x >= 0 && x < WIDTH && y < HEIGHT && (y < 0 || grid[y][x] === null),
  );
}

export function lockPiece(grid: Grid, p: Piece): Grid {
  const next = grid.map((row) => [...row]);
  for (const { x, y } of pieceCells(p)) {
    if (y >= 0) next[y][x] = p.kind;
  }
  return next;
}

export function clearRows(grid: Grid): { grid: Grid; cleared: number } {
  const kept = grid.filter((row) => !row.every((c) => c !== null));
  const cleared = grid.length - kept.length;
  const blank = Array.from({ length: cleared }, () => Array<Kind | null>(WIDTH).fill(null));
  return { grid: [...blank, ...kept], cleared };
}

/** Where the piece would land if dropped straight down. */
export function ghostOf(grid: Grid, p: Piece): Piece {
  let g = p;
  while (fits(grid, { ...g, y: g.y + 1 })) g = { ...g, y: g.y + 1 };
  return g;
}

export function levelOf(lines: number): number {
  return Math.floor(lines / 10) + 1;
}

function shuffle(rng: Rng): Kind[] {
  const a = [...KINDS];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Takes the next kind from the 7-piece bag, reshuffling when it runs out. */
function pullKind(bag: Kind[], rng: Rng): { kind: Kind; bag: Kind[] } {
  const b = bag.length > 0 ? bag : shuffle(rng);
  return { kind: b[0], bag: b.slice(1) };
}

function spawn(state: GameState, kind: Kind): GameState {
  const n = SIZE[kind];
  const piece: Piece = { kind, rot: 0, x: Math.floor((WIDTH - n) / 2), y: -1 };
  const pieceId = state.pieceId + 1;
  if (fits(state.grid, piece)) return { ...state, active: piece, pieceId };
  return { ...state, active: null, over: true, pieceId };
}

/** Starts the front of the queue and refills the queue from the bag. */
function spawnFromQueue(state: GameState, rng: Rng): GameState {
  const [kind, ...rest] = state.queue;
  const pulled = pullKind(state.bag, rng);
  return spawn({ ...state, queue: [...rest, pulled.kind], bag: pulled.bag }, kind);
}

function lockAndAdvance(state: GameState, rng: Rng): GameState {
  if (!state.active) return state;
  const locked = lockPiece(state.grid, state.active);
  const { grid, cleared } = clearRows(locked);
  const level = levelOf(state.lines);
  const base = cleared > 0 ? [0, 100, 300, 500, 800][cleared] * level : 0;
  const stackLine = cleared === 4;
  const bonus = stackLine ? STACK_LINE_BONUS * level : 0;
  return spawnFromQueue(
    {
      ...state,
      grid,
      active: null,
      score: state.score + base + bonus,
      lines: state.lines + cleared,
      canHold: true,
      stackLineId: stackLine ? state.stackLineId + 1 : state.stackLineId,
      lastBonus: stackLine ? bonus : state.lastBonus,
    },
    rng,
  );
}

function stepDown(state: GameState, rng: Rng, scores: boolean): GameState {
  if (!state.active) return state;
  const moved = { ...state.active, y: state.active.y + 1 };
  if (fits(state.grid, moved)) {
    return { ...state, active: moved, score: scores ? state.score + 1 : state.score };
  }
  return lockAndAdvance(state, rng);
}

/** `firstId` keeps piece ids increasing across restarts. */
export function createGame(rng: Rng = Math.random, firstId = 0): GameState {
  let bag: Kind[] = [];
  const queue: Kind[] = [];
  for (let i = 0; i < 3; i++) {
    const pulled = pullKind(bag, rng);
    queue.push(pulled.kind);
    bag = pulled.bag;
  }
  const base: GameState = {
    grid: emptyGrid(),
    active: null,
    pieceId: firstId,
    queue,
    bag,
    hold: null,
    canHold: true,
    score: 0,
    lines: 0,
    over: false,
    paused: false,
    stackLineId: 0,
    lastBonus: 0,
  };
  return spawnFromQueue(base, rng);
}

export function reduce(state: GameState, action: Action, rng: Rng = Math.random): GameState {
  if (action.type === 'restart') return createGame(rng, state.pieceId + 1);
  if (action.type === 'togglePause') return state.over ? state : { ...state, paused: !state.paused };
  if (state.over || state.paused || !state.active) return state;
  const tagged = 'pieceId' in action ? action.pieceId : undefined;
  if (tagged !== undefined && tagged !== state.pieceId) return state;

  const p = state.active;

  switch (action.type) {
    case 'left':
    case 'right': {
      const moved = { ...p, x: p.x + (action.type === 'left' ? -1 : 1) };
      return fits(state.grid, moved) ? { ...state, active: moved } : state;
    }

    case 'rotate': {
      const rotated = { ...p, rot: p.rot + action.dir };
      // Small sideways nudges so pieces can turn against a wall.
      for (const kick of [0, -1, 1, -2, 2]) {
        const candidate = { ...rotated, x: rotated.x + kick };
        if (fits(state.grid, candidate)) return { ...state, active: candidate };
      }
      return state;
    }

    case 'softDrop':
      return stepDown(state, rng, true);

    case 'tick':
      return stepDown(state, rng, false);

    case 'hardDrop': {
      let landed = p;
      let distance = 0;
      while (fits(state.grid, { ...landed, y: landed.y + 1 })) {
        landed = { ...landed, y: landed.y + 1 };
        distance++;
      }
      return lockAndAdvance(
        { ...state, active: landed, score: state.score + distance * 2 },
        rng,
      );
    }

    case 'hold': {
      if (!state.canHold) return state;
      const previous = state.hold;
      const swapped = { ...state, hold: p.kind, canHold: false, active: null };
      return previous ? spawn(swapped, previous) : spawnFromQueue(swapped, rng);
    }
  }
}
