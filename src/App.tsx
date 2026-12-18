import { useEffect, useReducer, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Action,
  GameState,
  Kind,
  WIDTH,
  createGame,
  ghostOf,
  levelOf,
  pieceCells,
  reduce,
  shapeCells,
} from './game/logic';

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

/** A touch button that fires once on press and can auto-repeat while held. */
function PadButton({
  label,
  onPress,
  repeat = false,
  wide = false,
}: {
  label: string;
  onPress: () => void;
  repeat?: boolean;
  wide?: boolean;
}) {
  const timer = useRef<number | undefined>(undefined);

  const stop = () => {
    if (timer.current !== undefined) {
      window.clearInterval(timer.current);
      timer.current = undefined;
    }
  };

  useEffect(() => stop, []);

  return (
    <button
      type="button"
      className={`pad-btn${wide ? ' wide' : ''}`}
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
        if (repeat) timer.current = window.setInterval(onPress, 110);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
    >
      {label}
    </button>
  );
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, () => createGame());

  // Gravity. Restarts whenever the speed changes or the game pauses/ends.
  const ms = gravityMs(state.lines);
  useEffect(() => {
    if (state.over || state.paused) return;
    const id = window.setInterval(() => dispatch({ type: 'tick' }), ms);
    return () => window.clearInterval(id);
  }, [ms, state.over, state.paused]);

  // Keyboard controls.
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
          action = { type: 'restart' };
          break;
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

  // Build the display grid: locked blocks, then ghost, then the active piece.
  const view: { kind: Kind | null; ghost: boolean }[][] = state.grid.map((row) =>
    row.map((kind) => ({ kind, ghost: false })),
  );
  if (state.active && !state.over) {
    for (const { x, y } of pieceCells(ghostOf(state.grid, state.active))) {
      if (y >= 0) view[y][x] = { kind: state.active.kind, ghost: true };
    }
    for (const { x, y } of pieceCells(state.active)) {
      if (y >= 0) view[y][x] = { kind: state.active.kind, ghost: false };
    }
  }

  // Touch controls on the board.
  //   Tap: rotate.  Slide sideways: move.  Slide down: soft drop.
  const gesture = useRef<{
    id: number;
    startX: number;
    startY: number;
    startTime: number;
    stepsX: number;
    stepsDown: number;
    moved: boolean;
  } | null>(null);

  const onBoardDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      stepsX: 0,
      stepsDown: 0,
      moved: false,
    };
  };

  const onBoardMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.hypot(dx, dy) > 8) g.moved = true;

    // One step per board cell of travel.
    const cell = e.currentTarget.getBoundingClientRect().width / WIDTH;

    const targetX = Math.trunc(dx / cell);
    for (; g.stepsX < targetX; g.stepsX++) dispatch({ type: 'right' });
    for (; g.stepsX > targetX; g.stepsX--) dispatch({ type: 'left' });

    const targetDown = Math.max(0, Math.trunc(dy / cell));
    for (; g.stepsDown < targetDown; g.stepsDown++) dispatch({ type: 'softDrop' });
  };

  const onBoardUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    const quick = performance.now() - g.startTime < 400;
    if (!g.moved && quick) dispatch({ type: 'rotate', dir: 1 });
  };

  const onBoardCancel = () => {
    gesture.current = null;
  };

  const act = (a: Action) => () => dispatch(a);

  return (
    <div className="app">
      <header className="top">
        <div className="panel">
          <span className="label">Hold</span>
          <div className="slot">{state.hold && <Mini kind={state.hold} />}</div>
        </div>

        <div className="stats">
          <div><span className="label">Score</span><strong>{state.score}</strong></div>
          <div><span className="label">Lines</span><strong>{state.lines}</strong></div>
          <div><span className="label">Level</span><strong>{levelOf(state.lines)}</strong></div>
        </div>

        <div className="panel">
          <span className="label">Next</span>
          <div className="slot next">
            {state.queue.slice(0, 2).map((k, i) => (
              <Mini key={i} kind={k} />
            ))}
          </div>
        </div>
      </header>

      <div className="board-wrap">
        <div
          className="board"
          role="grid"
          aria-label="Playfield"
          style={{ touchAction: 'none' }}
          onPointerDown={onBoardDown}
          onPointerMove={onBoardMove}
          onPointerUp={onBoardUp}
          onPointerCancel={onBoardCancel}
        >
          {view.flat().map((c, i) => (
            <div
              key={i}
              className={[
                'cell',
                c.kind ? `k-${c.kind}` : '',
                c.ghost ? 'ghost' : '',
              ].join(' ')}
            />
          ))}
        </div>

        {(state.over || state.paused) && (
          <div className="overlay">
            <div className="overlay-box">
              <h2>{state.over ? 'Game over' : 'Paused'}</h2>
              {state.over ? (
                <button type="button" className="pad-btn wide" onClick={act({ type: 'restart' })}>
                  Play again
                </button>
              ) : (
                <button type="button" className="pad-btn wide" onClick={act({ type: 'togglePause' })}>
                  Resume
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="pad">
        <div className="pad-row">
          <PadButton label="◀" repeat onPress={act({ type: 'left' })} />
          <PadButton label="▶" repeat onPress={act({ type: 'right' })} />
          <PadButton label="⟳" onPress={act({ type: 'rotate', dir: 1 })} />
          <PadButton label="▼" repeat onPress={act({ type: 'softDrop' })} />
        </div>
        <div className="pad-row">
          <PadButton label="Hold" onPress={act({ type: 'hold' })} />
          <PadButton label="Drop" onPress={act({ type: 'hardDrop' })} />
          <PadButton label={state.paused ? 'Resume' : 'Pause'} onPress={act({ type: 'togglePause' })} />
          <PadButton label="Restart" onPress={act({ type: 'restart' })} />
        </div>
      </div>

      <p className="hint">
        ← → move · ↓ soft drop · ↑ / X rotate · Z rotate back · Space hard drop · C hold · P pause · R restart
      </p>
    </div>
  );
}
