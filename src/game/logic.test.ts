import { describe, expect, it } from 'vitest';
import {
  KINDS,
  HEIGHT,
  WIDTH,
  Grid,
  Kind,
  Piece,
  clearRows,
  createGame,
  emptyGrid,
  fits,
  levelOf,
  reduce,
  shapeCells,
} from './logic';

const constantRng = () => 0.5;

describe('shapes', () => {
  it('keeps every rotation inside the 4x4 box with 4 cells', () => {
    for (const kind of KINDS) {
      for (let r = 0; r < 4; r++) {
        const cells = shapeCells(kind, r);
        expect(cells).toHaveLength(4);
        for (const c of cells) {
          expect(c.x).toBeGreaterThanOrEqual(0);
          expect(c.x).toBeLessThanOrEqual(3);
          expect(c.y).toBeGreaterThanOrEqual(0);
          expect(c.y).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it('returns to the start after four clockwise turns', () => {
    const key = (cs: { x: number; y: number }[]) =>
      cs.map((c) => `${c.x},${c.y}`).sort().join('|');
    for (const kind of KINDS) {
      expect(key(shapeCells(kind, 4))).toBe(key(shapeCells(kind, 0)));
    }
  });
});

describe('fits', () => {
  it('rejects pieces outside the walls and accepts pieces inside', () => {
    const grid = emptyGrid();
    const i = (x: number): Piece => ({ kind: 'I', rot: 0, x, y: 5 });
    expect(fits(grid, i(-1))).toBe(false);
    expect(fits(grid, i(0))).toBe(true);
    expect(fits(grid, i(WIDTH - 4))).toBe(true);
    expect(fits(grid, i(WIDTH - 3))).toBe(false);
  });
});

describe('clearRows', () => {
  it('removes a full row and shifts the rows above it down', () => {
    const grid: Grid = emptyGrid();
    grid[HEIGHT - 1] = Array<Kind | null>(WIDTH).fill('O');
    grid[HEIGHT - 2][0] = 'T';

    const result = clearRows(grid);
    expect(result.cleared).toBe(1);
    expect(result.grid).toHaveLength(HEIGHT);
    expect(result.grid[HEIGHT - 1][0]).toBe('T');
    expect(result.grid[0].every((c) => c === null)).toBe(true);
  });
});

describe('levels', () => {
  it('goes up one level every 10 lines', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(9)).toBe(1);
    expect(levelOf(10)).toBe(2);
  });
});

describe('reduce', () => {
  it('creates a game with an active piece and a 3-piece queue', () => {
    const game = createGame(constantRng);
    expect(game.active).not.toBeNull();
    expect(game.queue).toHaveLength(3);
    expect(game.over).toBe(false);
  });

  it('hard drop awards 2 points per row and locks the piece', () => {
    const game = createGame(constantRng);
    const after = reduce(game, { type: 'hardDrop' }, constantRng);
    expect(after.score).toBeGreaterThan(0);
    expect(after.score % 2).toBe(0);
    expect(after.grid.flat().some((c) => c !== null)).toBe(true);
  });

  it('holds a piece and only once per drop', () => {
    const game = createGame(constantRng);
    const firstKind = game.active!.kind;
    const held = reduce(game, { type: 'hold' }, constantRng);
    expect(held.hold).toBe(firstKind);
    expect(held.canHold).toBe(false);
    expect(reduce(held, { type: 'hold' }, constantRng)).toBe(held);
  });

  it('ends the game when pieces stop fitting', () => {
    let state = createGame(constantRng);
    for (let i = 0; i < 500 && !state.over; i++) {
      state = reduce(state, { type: 'hardDrop' }, constantRng);
    }
    expect(state.over).toBe(true);
  });

  it('spawns every piece kind exactly once per bag of 7', () => {
    let state = createGame(Math.random);
    const spawned: Kind[] = [state.active!.kind];
    for (let i = 0; i < 6; i++) {
      state = reduce(state, { type: 'hardDrop' }, Math.random);
      spawned.push(state.active!.kind);
    }
    expect(new Set(spawned).size).toBe(KINDS.length);
  });
});

describe('stack lines', () => {
  it('a four-row clear adds the bonus and bumps stackLineId', () => {
    const base = createGame(constantRng);
    const grid = emptyGrid();
    for (let y = HEIGHT - 4; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH - 1; x++) grid[y][x] = 'O';
    }
    // Vertical I in the open column 9, resting on the floor.
    const state = {
      ...base,
      grid,
      active: { kind: 'I' as Kind, rot: 1, x: 7, y: HEIGHT - 4 },
      score: 0,
      lines: 0,
      stackLineId: 0,
      lastBonus: 0,
    };
    const after = reduce(state, { type: 'hardDrop' }, constantRng);
    expect(after.lines).toBe(4);
    expect(after.stackLineId).toBe(1);
    expect(after.lastBonus).toBe(500);
    expect(after.score).toBe(800 + 500);
  });

  it('a three-row clear is not a stack line', () => {
    const base = createGame(constantRng);
    const grid = emptyGrid();
    for (let y = HEIGHT - 3; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH - 1; x++) grid[y][x] = 'O';
    }
    const state = {
      ...base,
      grid,
      active: { kind: 'I' as Kind, rot: 1, x: 7, y: HEIGHT - 4 },
      score: 0,
      lines: 0,
      stackLineId: 0,
      lastBonus: 0,
    };
    const after = reduce(state, { type: 'hardDrop' }, constantRng);
    expect(after.stackLineId).toBe(0);
    expect(after.lastBonus).toBe(0);
  });
});

describe('gesture actions from a locked piece', () => {
  it('ignores a sideways or drop action tagged with an older piece id', () => {
    const game = createGame(constantRng);
    const stale = game.pieceId - 1;
    const x = game.active!.x;
    expect(reduce(game, { type: 'right', pieceId: stale }, constantRng)).toBe(game);
    expect(reduce(game, { type: 'softDrop', pieceId: stale }, constantRng)).toBe(game);
    expect(reduce(game, { type: 'hardDrop', pieceId: stale }, constantRng)).toBe(game);
    expect(reduce(game, { type: 'right', pieceId: game.pieceId }, constantRng).active!.x).toBe(x + 1);
  });
});
