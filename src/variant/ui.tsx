// Presentation for Three-Check: a check counter per player (three pips), a badge on each king
// with the checks it has taken, and a pop on the pip that was just scored.
import type { ReactNode } from "react";
import { PLAYERS, playerName, type GameState, type Piece, type Player, type PlayerView, type Square } from "../engine";
import { CHECKS_TO_WIN, type ThreeCheckExtra } from "./three-check";

export type VariantUi = {
  pieceBadge?: (view: PlayerView, piece: Piece, square: Square) => ReactNode;
  squareClassName?: (view: PlayerView, square: Square, piece: Piece | null) => string;
  panel?: (state: GameState, view: PlayerView, viewer: Player | null) => ReactNode;
};

// Checks given by each player, counted from the move log (the view has no `extra`).
function checksFromLog(view: PlayerView): Record<Player, number> {
  const checks: Record<Player, number> = { white: 0, black: 0 };
  for (const entry of view.moveLog) if (entry.check) checks[entry.player] += 1;
  return checks;
}

export const VARIANT_UI: VariantUi = {
  pieceBadge: (view, piece) => {
    if (piece.kind !== "king") return null;
    // Checks this king has taken = checks the other side has given.
    const taken = checksFromLog(view)[piece.player === "white" ? "black" : "white"];
    return taken > 0 ? (
      <span className={`piece-badge check-badge checks-${Math.min(taken, 3)}`} title={`Checked ${taken} time${taken === 1 ? "" : "s"}`}>
        {taken}
      </span>
    ) : null;
  },

  panel: (state, view) => {
    const checks = (state.extra as ThreeCheckExtra).checks;
    const last = view.moveLog[view.moveLog.length - 1];
    return (
      <div className="three-check-panel">
        <p className="tc-title">First to give {CHECKS_TO_WIN} checks wins</p>
        {PLAYERS.map((player) => (
          <div key={player} className="tc-row">
            <span className="tc-name">{playerName(player)}</span>
            <span className="tc-pips" aria-label={`${playerName(player)} has given ${checks[player]} of ${CHECKS_TO_WIN} checks`}>
              {Array.from({ length: CHECKS_TO_WIN }, (_, index) => {
                const filled = index < checks[player];
                const fresh = filled && index === checks[player] - 1 && last?.check && last.player === player;
                return <span key={`${index}-${fresh ? view.moveLog.length : 0}`} className={`tc-pip ${filled ? "on" : ""} ${fresh ? "fresh" : ""}`} />;
              })}
            </span>
            <span className="tc-count">
              {checks[player]}/{CHECKS_TO_WIN}
            </span>
          </div>
        ))}
      </div>
    );
  }
};
