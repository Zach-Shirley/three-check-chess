// Undo, redo and "go back to this move" over a game's history (src/ui/timeline.ts).
import { describe, expect, it } from "vitest";
import { redoCount, rewindTarget, turnStart, undoTarget } from "../src/ui/timeline";
import { applyMove, createInitialState, type GameState } from "./plain";

// e4 e5 Nf3 Nc6: five states, White to move at 0, 2, 4.
function game(): GameState[] {
  const history = [createInitialState()];
  for (const id of ["e2e4", "e7e5", "g1f3", "b8c6"]) history.push(applyMove(history[history.length - 1], id));
  return history;
}

// A fake multi-step turn: White to move at 0 and still at 1 (mid-turn), Black at 2, White at 3.
function multiStep(): GameState[] {
  const h = game();
  return [h[0], { ...h[1], currentPlayer: "white" }, h[1], h[2]];
}

describe("timeline", () => {
  it("turnStart walks back over a multi-step turn", () => {
    const h = multiStep();
    expect(turnStart(h, 2)).toBe(2);
    expect(turnStart(h, 1)).toBe(0);
  });

  it("Undo in pass-and-play takes back one turn", () => {
    expect(undoTarget(game(), null)).toBe(3);
    expect(undoTarget([createInitialState()], null)).toBeNull();
  });

  it("Undo against a bot returns to the human's last turn", () => {
    expect(undoTarget(game(), "white")).toBe(2);
    expect(undoTarget(game(), "black")).toBe(3);
  });

  it("going back to a move lands after it, at the human's turn against a bot", () => {
    // After 1...e5 (log index 1) it is White's turn: state 2.
    expect(rewindTarget(game(), 1, null)).toBe(2);
    expect(rewindTarget(game(), 1, "white")).toBe(2);
    // After 1.e4 it is Black's turn; a White player is taken back to before it.
    expect(rewindTarget(game(), 0, "white")).toBe(0);
    // The latest move is not a target.
    expect(rewindTarget(game(), 3, null)).toBeNull();
  });

  it("Redo brings back one turn in pass-and-play, and the bot's reply too against a bot", () => {
    const h = game();
    expect(redoCount(h[2], h.slice(3), null)).toBe(1);
    expect(redoCount(h[2], h.slice(3), "white")).toBe(2);
    expect(redoCount(h[4], [], "white")).toBe(0);
  });

  it("Redo restores a whole multi-step turn", () => {
    const h = multiStep();
    expect(redoCount(h[0], h.slice(1), null)).toBe(2);
  });
});
