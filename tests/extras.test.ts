// Copy moves (PGN text) and the record against the bots (src/ui/extras.tsx).
import { describe, expect, it } from "vitest";
import { addResult, gameRecordText, loadRecord, movetext, tallyText } from "../src/ui/extras";
import { engine } from "../src/game";

describe("extras", () => {
  it("numbers the moves PGN-style and keeps a multi-step turn together", () => {
    const entry = (turn: number, player: "white" | "black", notation: string) => ({ turn, player, notation }) as never;
    expect(movetext([entry(1, "white", "e4"), entry(1, "black", "e5"), entry(2, "white", "Nf3")])).toBe("1. e4 e5 2. Nf3");
    expect(movetext([entry(1, "white", "Roll 3"), entry(1, "white", "e4"), entry(1, "black", "Roll 5")])).toBe("1. Roll 3 e4 Roll 5");
    expect(movetext([entry(4, "black", "Kh8"), entry(5, "white", "Qh5")])).toBe("4... Kh8 5. Qh5");
  });

  it("writes a header, the moves and the result", () => {
    let state = engine.createInitialState();
    // The first move, or the first action (a roll) where a turn starts with one.
    state = engine.apply(state, engine.legalMoves(state)[0]?.id ?? engine.actions(state)[0].id);
    state = engine.resign(state, "black");
    const text = gameRecordText(state, { White: "You" });
    expect(text).toContain(`[Variant "${engine.variant.name}"]`);
    expect(text).toContain('[White "You"]');
    expect(text).toContain('[Result "1-0"]');
    expect(text.trim().endsWith("1-0")).toBe(true);
    expect(text).toContain("1. ");
  });

  it("tallies results per bot level", () => {
    let record = loadRecord();
    record = addResult(addResult(addResult(record, "medium", "win"), "medium", "loss"), "medium", "loss");
    expect(record.medium).toEqual({ wins: 1, draws: 0, losses: 2 });
    expect(record.easy).toEqual({ wins: 0, draws: 0, losses: 0 });
    expect(tallyText(record.medium)).toBe("1 win · 0 draws · 2 losses");
    expect(tallyText(record.hard)).toBe("No games yet");
  });
});
