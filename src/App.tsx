import { useEffect, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Action,
  GameState,
  Kind,
  WIDTH,
  createGame,
  levelOf,
  pieceCells,
  reduce,
  shapeCells,
} from './game/logic';
import { addEntry, loadLeaderboard, saveLeaderboard, type Entry } from './game/leaderboard';

const reducer = (state: GameState, action: Action) => reduce(state, action);

/** Milliseconds between gravity steps; faster each level, with a floor. */
function gravityMs(lines: number): number {
  return Math.max(60, 800 - (levelOf(lines) - 1) * 70);
}

function Mini({ kind }: { kind: Kind }) {
  const on = new Set(shapeCells(kind, 0).map((c) => c.y * 4 + c.x));
  return (
    <div className="mini" aria-hidden="true">
      {Array.from({ length: 16 }, (_, i) => (
        <div key={i} className={on.has(i) ? `mini-cell k-${kind}` : 'mini-cell'} />
      ))}
    </div>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
      <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M7 5v14l12-7z" fill="currentColor" />
    </svg>
  );
}

function TrophyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M7 4h10v5a5 5 0 0 1-10 0z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M7 6H4.5a2.5 2.5 0 0 0 2.5 4M17 6h2.5a2.5 2.5 0 0 1-2.5 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 14v4M8.5 20h7M9.5 18h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function RestartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        d="M19 12a7 7 0 1 1-2.05-4.95"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M19 4v5h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, () => createGame());
  const boardRef = useRef<HTMLDivElement>(null);
  const [leaderboard, setLeaderboard] = useState<Entry[]>(loadLeaderboard);
  const [showBoard, setShowBoard] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const recordedPiece = useRef(-1); // the finished run already saved (by piece id)
  const pausedByBoard = useRef(false);

  const record = (score: number, lines: number) => {
    const next = addEntry(loadLeaderboard(), { score, lines, date: new Date().toISOString() });
    saveLeaderboard(next);
    setLeaderboard(next);
  };

  // A run ends at game over: save it once.
  useEffect(() => {
    if (!state.over || recordedPiece.current === state.pieceId) return;
    recordedPiece.current = state.pieceId;
    record(state.score, state.lines);
  }, [state.over, state.pieceId, state.score, state.lines]);

  // Restarting mid-run also saves that run. Uses the latest state, so the keyboard can call it too.
  const restartRun = () => {
    const s = stateRef.current;
    if (!s.over && (s.score > 0 || s.lines > 0)) record(s.score, s.lines);
    dispatch({ type: 'restart' });
  };
  const restartRef = useRef(restartRun);
  restartRef.current = restartRun;

  const openBoard = () => {
    if (!stateRef.current.paused && !stateRef.current.over) {
      dispatch({ type: 'togglePause' });
      pausedByBoard.current = true;
    }
    setShowBoard(true);
  };
  const closeBoard = () => {
    setShowBoard(false);
    if (pausedByBoard.current && stateRef.current.paused) dispatch({ type: 'togglePause' });
    pausedByBoard.current = false;
  };

  // Block all page-level touch movement so swipes never scroll or pull-to-refresh.
  // Pointer events on the play area still work.
  useEffect(() => {
    const block = (e: TouchEvent) => e.preventDefault();
    document.addEventListener('touchmove', block, { passive: false });
    return () => document.removeEventListener('touchmove', block);
  }, []);

  // Gravity. Restarts whenever the speed changes or the game pauses/ends.
  const ms = gravityMs(state.lines);
  useEffect(() => {
    if (state.over || state.paused) return;
    const id = window.setInterval(() => dispatch({ type: 'tick' }), ms);
    return () => window.clearInterval(id);
  }, [ms, state.over, state.paused]);

  // Keyboard controls (desktop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      let action: Action | null = null;
      switch (e.key) {
        case 'ArrowLeft':
          action = { type: 'left' };
          break;
        case 'ArrowRight':
          action = { type: 'right' };
          break;
        case 'ArrowDown':
          action = { type: 'softDrop' };
          break;
        case 'ArrowUp':
        case 'x':
        case 'X':
          action = { type: 'rotate', dir: 1 };
          break;
        case 'z':
        case 'Z':
          action = { type: 'rotate', dir: -1 };
          break;
        case ' ':
          action = { type: 'hardDrop' };
          break;
        case 'c':
        case 'C':
          action = { type: 'hold' };
          break;
        case 'p':
        case 'P':
          action = { type: 'togglePause' };
          break;
        case 'r':
        case 'R':
          e.preventDefault();
          restartRef.current();
          return;
      }
      if (action) {
        e.preventDefault();
        dispatch(action);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Pause when the tab is hidden.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) dispatch({ type: 'togglePause' });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Touch on the whole play area (not just the grid):
  //   Tap: rotate.
  //   Slide sideways: one column per column of travel, then it stops with your finger.
  //   Slide down: soft drop.  Quick downward flick: hard drop.
  // The first real movement decides the direction (sideways or down), so a
  // slightly diagonal swipe can't both slide and drop.
  const LOCK_PX = 10; // movement needed before the direction is decided

  const gesture = useRef<{
    id: number;
    startX: number;
    startY: number;
    startTime: number;
    stepsX: number;
    stepsDown: number;
    moved: boolean;
    axis: 'x' | 'y' | null;
    pieceId: number;
    samples: { y: number; t: number }[];
  } | null>(null);

  /** Width of one board column, in screen pixels. */
  const cellWidth = () => (boardRef.current?.getBoundingClientRect().width ?? 1) / WIDTH;

  const onStageDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    gesture.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: now,
      stepsX: 0,
      stepsDown: 0,
      moved: false,
      axis: null,
      pieceId: state.pieceId,
      samples: [{ y: e.clientY, t: now }],
    };
  };

  const onStageMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;

    // A new piece has spawned since the last move (the old one locked while the
    // finger was down). Restart the drag from here, so the new piece only
    // follows movement made after it appeared.
    if (g.pieceId !== state.pieceId) {
      g.pieceId = state.pieceId;
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.stepsX = 0;
      g.stepsDown = 0;
      g.axis = null;
    }

    const now = performance.now();
    g.samples.push({ y: e.clientY, t: now });
    if (g.samples.length > 6) g.samples.shift();

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.hypot(dx, dy) > 8) g.moved = true;

    if (g.axis === null && Math.hypot(dx, dy) > LOCK_PX) {
      g.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }

    const cell = cellWidth();

    if (g.axis === 'x') {
      // One column per column of drag, so the piece stays with the finger.
      const targetX = Math.round(dx / cell);
      for (; g.stepsX < targetX; g.stepsX++) dispatch({ type: 'right', pieceId: g.pieceId });
      for (; g.stepsX > targetX; g.stepsX--) dispatch({ type: 'left', pieceId: g.pieceId });
    } else if (g.axis === 'y') {
      // About one row per 60% of a column of downward drag. Upward drag does nothing.
      const targetDown = Math.max(0, Math.trunc(dy / (cell * 0.6)));
      for (; g.stepsDown < targetDown; g.stepsDown++) dispatch({ type: 'softDrop', pieceId: g.pieceId });
    }
  };

  const onStageUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    const now = performance.now();

    if (!g.moved && now - g.startTime < 400) {
      dispatch({ type: 'rotate', dir: 1, pieceId: g.pieceId });
      return;
    }

    // Flick: a fast, clearly downward release drops the piece. Speed is measured
    // over the last 80 ms only, so a finger that slows down before lifting doesn't count.
    if (g.axis === 'y') {
      const recent = g.samples.filter((s) => now - s.t <= 80);
      if (recent.length >= 2) {
        const first = recent[0];
        const last = recent[recent.length - 1];
        const elapsed = Math.max(1, last.t - first.t);
        const speed = (last.y - first.y) / elapsed; // px per ms, downward is positive
        const distance = e.clientY - g.startY;
        if (speed > 1.0 && distance > cellWidth() * 1.5 && now - last.t < 60) {
          dispatch({ type: 'hardDrop', pieceId: g.pieceId });
        }
      }
    }
  };

  const onStageCancel = () => {
    gesture.current = null;
  };

  // Locked blocks; the falling piece is drawn separately so it can glide.
  const next = state.queue[0];
  const paused = state.paused;
  const over = state.over;
  const activePieceCells =
    state.active && !over ? pieceCells(state.active).filter((c) => c.y >= 0) : [];
  const activeCellsAll = state.active && !over ? pieceCells(state.active) : [];

  return (
    <div
      className={[
        'app',
        paused || over ? 'dimmed' : '',
        // No grid lines by default. Add ?grid=on to the address to show them.
        new URLSearchParams(window.location.search).get('grid') === 'on' ? '' : 'nogrid',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <header className="top">
        <div className="next" aria-label="Next piece">
          <span className="label">Next</span>
          <div className="slot">{next && <Mini kind={next} />}</div>
        </div>
      </header>

      <div className="stats-line">
        <span>
          Score <strong>{state.score}</strong>
        </span>
        <span>
          Lines <strong>{state.lines}</strong>
        </span>
        <span>
          Level <strong>{levelOf(state.lines)}</strong>
        </span>
      </div>

      <div
        className="stage"
        onPointerDown={onStageDown}
        onPointerMove={onStageMove}
        onPointerUp={onStageUp}
        onPointerCancel={onStageCancel}
      >
        <div className="board" ref={boardRef} role="grid" aria-label="Playfield">
          {state.grid.flat().map((kind, i) => (
            <div key={i} className={kind ? `cell k-${kind}` : 'cell'} />
          ))}

          {state.active && !over && (
            <div className="layer">
              {activeCellsAll.map((c, i) =>
                c.y < 0 ? null : (
                  <div
                    key={`${state.pieceId}-${i}`}
                    className={`block k-${state.active!.kind}`}
                    style={{ left: `${c.x * 10}%`, top: `${c.y * 5}%` }}
                  />
                ),
              )}
            </div>
          )}
        </div>

        {state.stackLineId > 0 && (
          <div key={state.stackLineId} className="stack-flash" aria-live="polite">
            <div className="stack-burst" />
            <div className="stack-text">
              <strong>STACK LINE!</strong>
              <span>+{state.lastBonus}</span>
            </div>
          </div>
        )}
      </div>

      <div className="controls">
        <button
          type="button"
          className="icon-btn"
          aria-label="Restart"
          onClick={() => restartRun()}
        >
          <RestartIcon />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={paused ? 'Resume' : 'Pause'}
          onClick={() => dispatch({ type: 'togglePause' })}
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
        </button>
        <button type="button" className="icon-btn" aria-label="Leaderboard" onClick={openBoard}>
          <TrophyIcon />
        </button>
      </div>

      {over && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Game over">
          <div className="modal-box">
            <h2>Game over</h2>
            <p className="modal-label">Final score</p>
            <strong className="final">{state.score}</strong>
            <button
              type="button"
              className="play-again"
              onClick={() => restartRun()}
            >
              Play again
            </button>
          </div>
        </div>
      )}

      {showBoard && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Leaderboard">
          <div className="modal-box board-box">
            <h2>Leaderboard</h2>
            {leaderboard.length === 0 ? (
              <p className="modal-label">No runs yet</p>
            ) : (
              <table className="scores">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Score</th>
                    <th>Lines</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((e, i) => (
                    <tr key={i} className={i === 0 ? 'best' : undefined}>
                      <td>{i + 1}</td>
                      <td>{e.score}</td>
                      <td>{e.lines}</td>
                      <td>{formatDate(e.date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <button type="button" className="play-again" onClick={closeBoard}>
              Close
            </button>
          </div>
        </div>
      )}

      <p className="hint">
        ← → move · ↓ soft drop · ↑ / X rotate · Z rotate back · Space hard drop · C hold · P pause · R restart
      </p>
    </div>
  );
}
