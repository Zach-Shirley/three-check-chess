// Three-Check: normal chess, plus a second way to win. Every time you put the enemy king in check,
// you score one check; the third check wins on the spot. Checkmate still wins. A double check
// counts once (it is one move giving check). Insufficient material only draws when both sides
// have a bare king, since any other piece can still deliver checks. Stalemate, threefold repetition
// (counting the check score) and the fifty-move rule are draws.
import { defineVariant, findPieces, opponentOf, playerName, type GameState, type Player, type StdRules } from "../engine";

export const CHECKS_TO_WIN = 3;
export type ThreeCheckExtra = { checks: Record<Player, number> };

const bareKing = (state: GameState, player: Player) => findPieces(state.board, (piece) => piece.player === player && piece.kind !== "king").length === 0;

// True if the side to move has a move that gives check (used by the bot near the third check).
function hasCheckingMove(state: GameState, std: StdRules): boolean {
  const player = state.currentPlayer;
  const enemy = opponentOf(player);
  for (const move of std.legalMoves(state)) {
    if (std.isInCheck(std.applyBoardMove(state, move), enemy)) return true;
  }
  return false;
}

// What each check already given is worth to the bot, in centipawns.
const CHECK_VALUE = [0, 160, 520];

export const threeCheck = defineVariant<ThreeCheckExtra>({
  id: "three-check-chess",
  name: "Three-Check",
  tagline: "Foundry Chess",
  summary: "Chess with a second way to win: put the enemy king in check three times.",
  rules: [
    { title: "Three checks win", text: "Every move that puts the enemy king in check scores one check. The player who gives the third check wins immediately, even if the check could be escaped." },
    { title: "Counting", text: "A double check is one move and counts as one check. Checks are counted for the whole game; they do not reset." },
    { title: "Checkmate", text: "Checkmate still wins too. Castling, en passant and promotion are normal." },
    {
      title: "Draws",
      text: "Stalemate, threefold repetition (the same position with the same check score) and the fifty-move rule are draws. Insufficient material only draws when both players have nothing but a king."
    }
  ],
  credit: "Three-Check is a traditional chess variant, popular on Lichess, chess.com and FICS. This app is an independent implementation.",

  initExtra: () => ({ checks: { white: 0, black: 0 } }),

  applyMove(state, move, std) {
    const next = std.applyBoardMove(state, move);
    const gaveCheck = std.isInCheck(next, opponentOf(move.player));
    const checks = gaveCheck ? { ...state.extra.checks, [move.player]: state.extra.checks[move.player] + 1 } : state.extra.checks;
    return { ...next, extra: { checks } };
  },

  positionKeyExtra: (state) => `${state.extra.checks.white}${state.extra.checks.black}`,

  outcome(state, context, std) {
    const mover = opponentOf(state.currentPlayer);
    if (state.extra.checks[mover] >= CHECKS_TO_WIN) {
      return { winner: mover, reason: "three-check", message: `${playerName(mover)} gave the third check` };
    }
    const result = std.outcome(state, context);
    if (result?.reason !== "insufficient-material") return result;
    if (bareKing(state, "white") && bareKing(state, "black")) return result;
    // Not a draw here: keep the draws std.outcome checks after insufficient material.
    if ((state.positionCounts[std.positionKey(state)] ?? 0) >= 3) {
      return { winner: null, reason: "threefold-repetition", message: "Draw by threefold repetition" };
    }
    if (state.halfmoveClock >= 100) return { winner: null, reason: "fifty-move", message: "Draw by the fifty-move rule" };
    return null;
  },

  evaluate(state, me, std) {
    const you = opponentOf(me);
    const toMove = state.currentPlayer;
    // Two checks given and a checking move available: the side to move wins next move. The search's
    // quiescence only looks at captures, so this keeps quiet third checks from hiding at the horizon.
    if (state.extra.checks[toMove] === CHECKS_TO_WIN - 1 && hasCheckingMove(state, std)) return toMove === me ? 20_000 : -20_000;
    let score = std.evaluate(state, me);
    score += CHECK_VALUE[Math.min(state.extra.checks[me], 2)] - CHECK_VALUE[Math.min(state.extra.checks[you], 2)];
    return score;
  }
});
