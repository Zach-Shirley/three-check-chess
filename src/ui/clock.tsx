// Chess clocks for timed games: the time controls, the picker on the home screen, the ticking
// clock hook and the clock face in the player bars. A side's clock runs while it is to move
// (from the first move on); finishing a turn adds the increment. Running out of time loses.
import { useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";
import { engine, type GameState, type Player } from "../game";

export type TimeControl = { id: string; label: string; title: string; minutes: number; increment: number };

export const TIME_CONTROLS: TimeControl[] = [
  { id: "off", label: "Off", title: "No clock", minutes: 0, increment: 0 },
  { id: "3+2", label: "3+2", title: "3 minutes each, plus 2 seconds per turn", minutes: 3, increment: 2 },
  { id: "5+3", label: "5+3", title: "5 minutes each, plus 3 seconds per turn", minutes: 5, increment: 3 },
  { id: "10+5", label: "10+5", title: "10 minutes each, plus 5 seconds per turn", minutes: 10, increment: 5 }
];

export function timeControl(id: string | undefined): TimeControl {
  return TIME_CONTROLS.find((control) => control.id === id) ?? TIME_CONTROLS[0];
}

// The clock a saved game carries: its time control and the time left on each side.
export type ClockState = { control: string; remaining: Record<Player, number> };

export function freshClock(control: TimeControl): ClockState | null {
  if (!control.minutes) return null;
  const ms = control.minutes * 60_000;
  return { control: control.id, remaining: { white: ms, black: ms } };
}

const KEY = `${engine.variant.id}:time-control`;

export function preferredTimeControl(): TimeControl {
  try {
    return timeControl(localStorage.getItem(KEY) ?? undefined);
  } catch {
    return TIME_CONTROLS[0];
  }
}

function setPreferredTimeControl(control: TimeControl) {
  try {
    localStorage.setItem(KEY, control.id);
  } catch {
    // Not remembered; the choice still applies now.
  }
}

// Home screen: the clock for new games (remembered on this device).
export function TimeControlPicker() {
  const [value, setValue] = useState(preferredTimeControl);
  return (
    <div className="clock-pick" role="radiogroup" aria-label="Clock for new games">
      <span className="clock-pick-label">
        <Timer aria-hidden="true" size={16} />
        Clock
      </span>
      {TIME_CONTROLS.map((control) => (
        <button
          key={control.id}
          type="button"
          role="radio"
          aria-checked={value.id === control.id}
          title={control.title}
          data-clock={control.id}
          onClick={() => {
            setValue(control);
            setPreferredTimeControl(control);
          }}
        >
          {control.label}
        </button>
      ))}
    </div>
  );
}

// "4:59", and tenths under ten seconds ("8.3").
export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10_000) return (Math.floor(clamped / 100) / 10).toFixed(1);
  const total = Math.ceil(clamped / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function ClockFace({ ms, active }: { ms: number; active: boolean }) {
  const low = ms < 20_000;
  return (
    <span className={`player-clock ${active ? "running" : ""} ${low ? "low" : ""}`} role="timer" aria-label={`${formatClock(ms)} left`}>
      {formatClock(ms)}
    </span>
  );
}

// Ticks the side to move's clock while `running`. Adds the increment when a turn passes by a new
// move (not by Undo). Calls onFlag once when a clock reaches zero.
export function useChessClock({
  initial,
  state,
  historyLength,
  running,
  onFlag
}: {
  initial: ClockState | null;
  state: GameState;
  historyLength: number;
  running: boolean;
  onFlag: (player: Player) => void;
}) {
  const [clock, setClock] = useState<ClockState | null>(initial);
  const increment = timeControl(clock?.control).increment * 1000;
  const turn = useRef({ player: state.currentPlayer, length: historyLength });
  const flag = useRef(onFlag);
  flag.current = onFlag;

  // A turn that passed by a new move earns the increment.
  useEffect(() => {
    const previous = turn.current;
    turn.current = { player: state.currentPlayer, length: historyLength };
    if (!clock || historyLength <= previous.length || state.currentPlayer === previous.player) return;
    setClock((current) =>
      current ? { ...current, remaining: { ...current.remaining, [previous.player]: current.remaining[previous.player] + increment } } : current
    );
  }, [state.currentPlayer, historyLength]);

  const mover = state.currentPlayer;
  const ticking = Boolean(clock) && running;
  useEffect(() => {
    if (!ticking) return;
    let last = performance.now();
    let flagged = false;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const spent = now - last;
      last = now;
      setClock((current) => {
        if (!current) return current;
        const left = Math.max(0, current.remaining[mover] - spent);
        if (left === 0 && !flagged) {
          flagged = true;
          window.setTimeout(() => flag.current(mover), 0);
        }
        return { ...current, remaining: { ...current.remaining, [mover]: left } };
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [ticking, mover]);

  return [clock, setClock] as const;
}
