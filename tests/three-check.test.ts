// Three-Check: counting checks, the third-check win, checkmate, draws and the bot.
import { describe, expect, it } from "vitest";
import { chooseBotMove } from "../src/bot";
import { createEngine, type GameState } from "../src/engine";
import { threeCheck, type ThreeCheckExtra } from "../src/variant/three-check";

const engine = createEngine(threeCheck);
const ids = (state: GameState) => engine.legalMoves(state).map((move) => move.id);
const checks = (state: GameState) => (state as GameState<ThreeCheckExtra>).extra.checks;
const withChecks = (fen: string, white: number, black: number) => ({ ...engine.fromFen(fen), extra: { checks: { white, black } } }) as GameState<ThreeCheckExtra>;
function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

describe("counting checks", () => {
  it("starts at zero for both", () => {
    expect(checks(engine.createInitialState())).toEqual({ white: 0, black: 0 });
  });

  it("scores a check for the player who gives it, and nothing for quiet moves", () => {
    let state: GameState = engine.createInitialState();
    for (const id of ["e2e4", "e7e5", "f1c4", "b8c6"]) state = engine.apply(state, id);
    expect(checks(state)).toEqual({ white: 0, black: 0 });
    state = engine.apply(state, "c4f7"); // Bxf7+
    expect(checks(state)).toEqual({ white: 1, black: 0 });
    expect(state.moveLog.at(-1)?.notation).toBe("Bxf7+");
  });

  it("a discovered check scores, and a double check counts once", () => {
    // Rook e1 behind a knight on e4, black king e8.
    const fen = "4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1";
    // Nc5 uncovers the rook: one check.
    expect(checks(engine.apply(withChecks(fen, 0, 0), "e4c5")).white).toBe(1);
    // Nd6 checks with the knight AND uncovers the rook: still one check.
    const double = engine.apply(withChecks(fen, 0, 0), "e4d6");
    expect(engine.std.isSquareAttacked(double, { row: 0, col: 4 }, "white")).toBe(true);
    expect(checks(double).white).toBe(1);
  });

  it("checks are part of the repetition key", () => {
    const a = withChecks("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", 1, 0);
    const b = withChecks("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", 0, 0);
    expect(engine.std.positionKey(a) === engine.std.positionKey(b)).toBe(false);
  });
});

describe("winning", () => {
  it("the third check wins immediately, even when the king could escape", () => {
    const state = withChecks("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", 2, 0);
    const won = engine.apply(state, "a1a8");
    expect(won.status).toMatchObject({ phase: "won", winner: "white", reason: "three-check" });
  });

  it("Black can win by three checks too", () => {
    const state = withChecks("r3k3/8/8/8/8/8/8/4K3 b - - 0 1", 0, 2);
    expect(engine.apply(state, "a8a1").status).toMatchObject({ phase: "won", winner: "black", reason: "three-check" });
  });

  it("two checks do not win", () => {
    const state = withChecks("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", 1, 0);
    expect(engine.apply(state, "a1a8").status.phase).toBe("playing");
  });

  it("checkmate still wins with fewer than three checks", () => {
    const state = withChecks("6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1", 0, 0);
    expect(engine.apply(state, "d1d8").status).toMatchObject({ phase: "won", winner: "white", reason: "checkmate" });
  });
});

describe("draws", () => {
  it("bare kings are a draw", () => {
    expect(engine.fromFen("4k3/8/8/8/8/8/8/4K3 w - - 0 1").status).toMatchObject({ phase: "draw", reason: "insufficient-material" });
  });

  it("king and bishop against king is NOT a draw: the bishop can still give checks", () => {
    expect(engine.fromFen("4k3/8/8/8/8/8/8/2B1K3 w - - 0 1").status.phase).toBe("playing");
  });

  it("stalemate is a draw", () => {
    expect(engine.fromFen("k7/2Q5/1K6/8/8/8/8/8 b - - 0 1").status).toMatchObject({ phase: "draw", reason: "stalemate" });
  });

  it("the fifty-move rule still applies with a lone minor piece", () => {
    expect(engine.apply(engine.fromFen("4k3/8/8/8/8/8/8/2B1K3 w - - 99 80"), "e1d1").status).toMatchObject({ phase: "draw", reason: "fifty-move" });
  });
});

describe("bot", () => {
  it("gives the winning third check", () => {
    const state = withChecks("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", 2, 0);
    const id = chooseBotMove(engine, state, "medium", { random: seeded(123456), timeLimitMs: 300 });
    expect(engine.apply(state, id!).status.phase).toBe("won");
  });

  it("avoids allowing a third check when it can", () => {
    // White has given 2 checks and threatens Ra8+. Black (to move) must stop every third check.
    const state = withChecks("4k3/8/8/8/8/8/1q6/R3K3 b - - 0 1", 2, 0);
    const id = chooseBotMove(engine, state, "hard", { random: seeded(2), timeLimitMs: 800 })!;
    const after = engine.apply(state, id);
    const winning = engine.legalMoves(after).filter((move) => engine.apply(after, move.id).status.phase === "won");
    expect(winning).toHaveLength(0);
  });

  it("Hard beats Easy, and bot-vs-bot games stay legal and plain JSON", () => {
    let hardWins = 0;
    for (const seed of [1, 2]) {
      const random = seeded(seed);
      const hard = seed % 2 ? "white" : "black";
      let state: GameState = engine.createInitialState();
      while (state.status.phase === "playing" && state.ply < 200) {
        const id = chooseBotMove(engine, state, state.currentPlayer === hard ? "hard" : "easy", { random, timeLimitMs: state.currentPlayer === hard ? 120 : 20 });
        expect(ids(state)).toContain(id);
        state = engine.apply(state, id!);
      }
      expect(JSON.parse(JSON.stringify(state))).toEqual(state);
      if (state.status.phase === "won" && state.status.winner === hard) hardWins += 1;
    }
    expect(hardWins).toBe(2);
  }, 120000);
});
