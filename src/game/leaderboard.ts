// Best runs, kept in the browser's local storage. Pure helpers plus a thin storage layer.

export interface Entry {
  score: number;
  lines: number;
  /** ISO date the run was recorded. */
  date: string;
}

export const LEADERBOARD_KEY = 'stackline-leaderboard';
export const LEADERBOARD_SIZE = 10;

/** Adds a run, keeps the best `max` by score (higher first), and drops empty runs. */
export function addEntry(list: Entry[], entry: Entry, max = LEADERBOARD_SIZE): Entry[] {
  if (entry.score <= 0 && entry.lines <= 0) return list;
  return [...list, entry]
    .sort((a, b) => b.score - a.score || b.lines - a.lines)
    .slice(0, max);
}

function isEntry(v: unknown): v is Entry {
  const e = v as Entry;
  return (
    typeof e === 'object' &&
    e !== null &&
    typeof e.score === 'number' &&
    typeof e.lines === 'number' &&
    typeof e.date === 'string'
  );
}

export function loadLeaderboard(): Entry[] {
  try {
    const raw = window.localStorage.getItem(LEADERBOARD_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isEntry).slice(0, LEADERBOARD_SIZE) : [];
  } catch {
    return [];
  }
}

export function saveLeaderboard(list: Entry[]): void {
  try {
    window.localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(list));
  } catch {
    // Storage can be unavailable (private browsing); the run just isn't kept.
  }
}
