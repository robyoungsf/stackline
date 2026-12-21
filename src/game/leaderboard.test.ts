import { describe, expect, it } from 'vitest';
import { addEntry, type Entry } from './leaderboard';

const run = (score: number, lines: number): Entry => ({ score, lines, date: '2026-12-21T00:00:00Z' });

describe('addEntry', () => {
  it('keeps the highest scores first', () => {
    let list: Entry[] = [];
    list = addEntry(list, run(100, 2));
    list = addEntry(list, run(900, 9));
    list = addEntry(list, run(400, 5));
    expect(list.map((e) => e.score)).toEqual([900, 400, 100]);
  });

  it('keeps only the top ten', () => {
    let list: Entry[] = [];
    for (let i = 1; i <= 12; i++) list = addEntry(list, run(i * 10, i), 10);
    expect(list).toHaveLength(10);
    expect(list[0].score).toBe(120);
    expect(list[9].score).toBe(30);
  });

  it('ignores empty runs', () => {
    expect(addEntry([], run(0, 0))).toEqual([]);
  });
});
