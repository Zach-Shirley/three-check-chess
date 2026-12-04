// Undo, redo and "go back to this move" over the game's history of states. Pure functions: the
// page keeps `history` (the states played so far) and `future` (states undone, for Redo).
// A turn can span several states (a roll and its moves, a multi-step turn): these functions
// always stop at the start of a turn, and against a bot at the start of the human's turn.
import type { GameState, Player } from "../engine";

// Index of the state that starts the turn containing `index`.
export function turnStart(history: GameState[], index: number): number {
  let start = index;
  while (start > 0 && history[start - 1].currentPlayer === history[start].currentPlayer) start -= 1;
  return start;
}

// Steps back from `index` until the human is to move (no-op in pass-and-play).
function backToHuman(history: GameState[], index: number, human: Player | null): number {
  let target = turnStart(history, index);
  if (human) while (target > 0 && history[target].currentPlayer !== human) target = turnStart(history, target - 1);
  return target;
}

// The state Undo returns to: the start of the previous turn (against a bot, the human's last turn).
export function undoTarget(history: GameState[], human: Player | null): number | null {
  if (history.length <= 1) return null;
  return backToHuman(history, history.length - 2, human);
}

// The state for "go back to after move `logIndex`" (an index into the move log).
export function rewindTarget(history: GameState[], logIndex: number, human: Player | null): number | null {
  const after = history.findIndex((state) => state.moveLog.length === logIndex + 1);
  if (after < 0) return null;
  const target = backToHuman(history, after, human);
  return target < history.length - 1 ? target : null;
}

// How many states Redo brings back from `future`: up to the start of the next turn (against a
// bot, the next turn of the human), or the end of the game.
export function redoCount(last: GameState, future: GameState[], human: Player | null): number {
  let previous = last;
  for (let i = 0; i < future.length; i += 1) {
    const state = future[i];
    const over = state.status.phase !== "playing";
    const newTurn = state.currentPlayer !== previous.currentPlayer;
    previous = state;
    if (over || (newTurn && (!human || state.currentPlayer === human))) return i + 1;
  }
  return future.length;
}
