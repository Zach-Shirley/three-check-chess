import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, EyeOff, Flag, Home, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { engine, opponentOf, playerName, getPieceAt, type GameState, type Move, type Player, type Square } from "../game";
import { BOT_LEVELS, type BotLevel } from "../bot";
import { requestBotMove } from "../botClient";
import { clearSavedGame, loadSavedGame, saveGame } from "../savedGame";
import { playSound, soundForEntry } from "../sound";
import { Board, groupMovesByPiece, moveAnimation, movesTo } from "../ui/Board";
import { MoveList, PlayerBar, RulesDialog, SoundToggle, TurnStatus } from "../ui/GameChrome";
import { GameOverDialog } from "../ui/GameOverDialog";
import { Modal } from "../ui/Modal";
import type { PieceAnimation } from "../ui/PieceToken";
import { PromotionPicker } from "../ui/PromotionPicker";
import { redoCount, rewindTarget, undoTarget } from "../ui/timeline";
import { ClockFace, freshClock, preferredTimeControl, timeControl, useChessClock } from "../ui/clock";
import { VARIANT_UI } from "../variant/ui";

type GameDialog = "new-game" | "rules" | "resign" | null;

// Pause before the bot moves so its reply reads as a move, not a flicker.
const BOT_MIN_THINK_MS = 650;

export type BotOpponent = { player: Player; level: BotLevel };

type LocalGamePageProps = {
  onExit: () => void;
  // Without a bot this is pass-and-play.
  bot?: BotOpponent;
  // A saved game to continue.
  resume?: GameState[];
};

const hidden = Boolean(engine.variant.hiddenInformation);

// Shows the rules once per device, the first time a game starts.
const RULES_SEEN_KEY = `${engine.variant.id}:rules-seen`;
function firstVisit(): boolean {
  try {
    if (localStorage.getItem(RULES_SEEN_KEY)) return false;
    localStorage.setItem(RULES_SEEN_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function LocalGamePage({ onExit, bot, resume }: LocalGamePageProps) {
  const [history, setHistory] = useState<GameState[]>(() => resume ?? [engine.createInitialState()]);
  // States taken back by Undo or by clicking an earlier move, for Redo. Cleared by a new move.
  const [future, setFuture] = useState<GameState[]>([]);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [pieceAnimation, setPieceAnimation] = useState<PieceAnimation | null>(null);
  const [dialog, setDialog] = useState<GameDialog>(() => (!resume && firstVisit() ? "rules" : null));
  // The promotion moves waiting for the player to pick a piece.
  const [promotion, setPromotion] = useState<Move[] | null>(null);
  // Pass-and-play with hidden information: the board stays covered until this player confirms.
  const [coverFor, setCoverFor] = useState<Player | null>(() => (hidden && !bot ? (resume?.at(-1) ?? null)?.currentPlayer ?? "white" : null));
  const [rejected, setRejected] = useState<string | null>(null);

  const state = history[history.length - 1];
  const historyRef = useRef(history);
  historyRef.current = history;
  const playing = state.status.phase === "playing";
  const botPlayer = bot?.player ?? null;
  const humanPlayer = botPlayer ? opponentOf(botPlayer) : null;
  const isBotTurn = Boolean(botPlayer && playing && state.currentPlayer === botPlayer);
  // Who is looking at the screen: the human against a bot; with hidden information in
  // pass-and-play, the side to move; otherwise everyone. A finished game shows everything.
  const viewer: Player | null = !playing ? null : humanPlayer ?? (hidden ? state.currentPlayer : null);
  const view = useMemo(() => engine.view(state, viewer), [state, viewer]);
  const perspective: Player = humanPlayer ?? (hidden ? state.currentPlayer : "white");
  const topPlayer = opponentOf(perspective);

  const realMoves = useMemo(() => engine.legalMoves(state), [state]);
  const humanTurn = playing && !isBotTurn && coverFor === null;
  // With hidden information the player picks from the moves they believe they have.
  const offeredMoves = humanTurn ? view.moves ?? realMoves : [];
  const actions = humanTurn ? engine.actions(state) : [];
  const movesByPiece = useMemo(() => groupMovesByPiece(offeredMoves), [offeredMoves]);
  const selectedMoves = selectedPieceId ? movesByPiece.get(selectedPieceId) ?? [] : [];
  const phase = state.status.phase;
  const winner = state.status.phase === "won" ? state.status.winner : null;
  const timedOut = state.status.phase === "won" && state.status.reason === "timeout";

  // Timed games: the clock of the side to move runs from the first move, paused while a dialog,
  // the promotion picker or the hand-over screen is up.
  const [clock, setClock] = useChessClock({
    initial: useMemo(() => (resume ? loadSavedGame()?.clock ?? null : freshClock(preferredTimeControl())), []),
    state,
    historyLength: history.length,
    running: playing && state.moveLog.length > 0 && dialog === null && promotion === null && coverFor === null,
    onFlag: (loser) => {
      setHistory((current) => {
        const last = current[current.length - 1];
        if (last.status.phase !== "playing") return current;
        const won = opponentOf(loser);
        return [...current, { ...last, status: { phase: "won", winner: won, reason: "timeout", message: `${playerName(loser)} ran out of time` } }];
      });
      setFuture([]);
      clearTransient();
    }
  });
  const clockRef = useRef(clock);
  clockRef.current = clock;

  useEffect(() => {
    if (selectedPieceId && !movesByPiece.has(selectedPieceId)) setSelectedPieceId(null);
  }, [movesByPiece, selectedPieceId]);

  // Keep the game across reloads (and offline app restarts).
  useEffect(() => {
    if (playing && history.length > 1) saveGame({ history, bot: bot ?? null, clock: clockRef.current });
    else clearSavedGame();
  }, [history, playing, bot]);

  // A timed game keeps its clocks when the page is closed between moves.
  useEffect(() => {
    const keep = () => {
      const last = historyRef.current;
      if (clockRef.current && last.length > 1 && last[last.length - 1].status.phase === "playing") {
        saveGame({ history: last, bot: bot ?? null, clock: clockRef.current });
      }
    };
    window.addEventListener("pagehide", keep);
    return () => window.removeEventListener("pagehide", keep);
  }, [bot]);

  useEffect(() => {
    if (!bot || !isBotTurn) return;
    let cancelled = false;
    const started = performance.now();
    requestBotMove(state, bot.level).then((id) => {
      const wait = Math.max(0, BOT_MIN_THINK_MS - (performance.now() - started));
      window.setTimeout(() => {
        if (!cancelled && id) play(id);
      }, wait);
    });
    return () => {
      cancelled = true;
    };
    // play only reads `state`, which is a dependency.
  }, [bot, isBotTurn, state]);

  useEffect(() => {
    if (phase === "draw") playSound("draw");
    if (phase === "won") playSound(humanPlayer && winner !== humanPlayer ? "lose" : "win");
  }, [phase, winner, humanPlayer]);

  // Plays a move or action id for the side to move. Returns false if the engine refused it.
  function play(id: string): boolean {
    let next: GameState;
    try {
      next = engine.apply(state, id);
    } catch {
      return false;
    }
    const entry = next.moveLog[next.moveLog.length - 1];
    const move = realMoves.find((candidate) => candidate.id === id);
    // Animate only what everyone may see.
    if (move && !hidden) {
      setPieceAnimation(moveAnimation(move, { id: next.ply, pieceId: move.pieceId, perspective, direction: "from" }));
    }
    playSound(hidden ? "move" : soundForEntry(entry));
    setHistory((current) => [...current, next]);
    setFuture([]);
    setSelectedPieceId(null);
    setPromotion(null);
    setRejected(null);
    if (hidden && !bot && next.status.phase === "playing" && next.currentPlayer !== state.currentPlayer) setCoverFor(next.currentPlayer);
    return true;
  }

  function playMove(move: Move) {
    if (!play(move.id)) {
      setRejected("That move is not legal in the real position. Try another.");
      setSelectedPieceId(null);
      setPromotion(null);
    }
  }

  function handleSquareClick(square: Square) {
    if (!humanTurn) return;
    const destinationMoves = movesTo(selectedMoves, square);
    if (destinationMoves.length > 1 && destinationMoves.every((move) => move.promotion)) {
      setPromotion(destinationMoves);
      return;
    }
    if (destinationMoves.length >= 1) {
      playMove(destinationMoves[0]);
      return;
    }
    const piece = getPieceAt(view.board, square);
    if (piece && movesByPiece.has(piece.id)) {
      setSelectedPieceId(piece.id === selectedPieceId ? null : piece.id);
      return;
    }
    setSelectedPieceId(null);
  }

  function clearTransient() {
    setSelectedPieceId(null);
    setPieceAnimation(null);
    setPromotion(null);
    setRejected(null);
  }

  // Goes back to history[target]; the states after it wait in `future` for Redo.
  function goBackTo(target: number | null) {
    if (target === null || target >= history.length - 1) return;
    setFuture([...history.slice(target + 1), ...future]);
    setHistory(history.slice(0, target + 1));
    clearTransient();
    playSound("undo");
  }

  // Against a bot, Undo steps back to the start of the human's last turn.
  function undoMove() {
    goBackTo(undoTarget(history, humanPlayer));
  }

  function redoMove() {
    const count = redoCount(state, future, humanPlayer);
    if (count === 0) return;
    setHistory([...history, ...future.slice(0, count)]);
    setFuture(future.slice(count));
    clearTransient();
    playSound("move");
  }

  function rewindTo(logIndex: number) {
    goBackTo(rewindTarget(history, logIndex, humanPlayer));
  }

  function resetBoard() {
    clearSavedGame();
    const fresh = engine.createInitialState();
    setHistory([fresh]);
    setFuture([]);
    setClock(freshClock(timeControl(clock?.control)));
    playSound("start");
    setSelectedPieceId(null);
    setPieceAnimation(null);
    setPromotion(null);
    setRejected(null);
    setDialog(null);
    setCoverFor(hidden && !bot ? fresh.currentPlayer : null);
  }

  function resign() {
    const loser = humanPlayer ?? state.currentPlayer;
    setHistory((current) => [...current, engine.resign(state, loser)]);
    setDialog(null);
  }

  const botName = bot ? `${BOT_LEVELS[bot.level].label} bot` : null;
  const turnTitle = playing ? `${playerName(state.currentPlayer)} to move` : "Game over";
  const turnMessage = isBotTurn
    ? "The bot is thinking..."
    : coverFor
      ? `Hand the device to ${playerName(coverFor)}.`
      : rejected ?? (state.status.message === turnTitle ? (humanPlayer ? "Your move. Select a piece." : "Select a piece to make a move.") : state.status.message);
  // Undo is off in hidden-information pass-and-play: it would show the other player's moves.
  const canUndo =
    !(hidden && !bot) &&
    !timedOut &&
    (humanPlayer ? history.some((entry, index) => index < history.length - 1 && entry.currentPlayer === humanPlayer) : history.length > 1);
  const canRedo = !(hidden && !bot) && !isBotTurn && !timedOut && future.length > 0;
  const canRewind = !(hidden && !bot) && !isBotTurn && !timedOut && coverFor === null;
  const variantPanel = VARIANT_UI.panel?.(state, view, viewer);

  // Keyboard: Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo, ? opens the rules.
  const keys = useRef({ undo: undoMove, redo: redoMove, canUndo, canRedo, dialog, promotion });
  keys.current = { undo: undoMove, redo: redoMove, canUndo, canRedo, dialog, promotion };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.closest("input, textarea, select") || target.isContentEditable)) return;
      const k = keys.current;
      if (k.dialog || k.promotion) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === "z" && !event.shiftKey) {
        if (k.canUndo) k.undo();
        event.preventDefault();
      } else if (mod && (key === "y" || (key === "z" && event.shiftKey))) {
        if (k.canRedo) k.redo();
        event.preventDefault();
      } else if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
        setDialog("rules");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A gentle chime when a fresh game starts.
  useEffect(() => {
    if (!resume) playSound("start");
    // Once, on mount.
  }, []);

  return (
    <main className="game-page">
      <section className="game-workspace" aria-label="Chess game">
        <div className="board-column">
          <PlayerBar
            player={topPlayer}
            name={botName ?? playerName(topPlayer)}
            tag={bot ? `Bot · ${playerName(topPlayer)}` : "Player"}
            view={view}
            active={playing && state.currentPlayer === topPlayer}
            isBot={Boolean(bot)}
            clock={clock ? <ClockFace ms={clock.remaining[topPlayer]} active={playing && state.currentPlayer === topPlayer} /> : undefined}
          />

          <div className="board-stage">
            <Board
              view={view}
              perspective={perspective}
              label={`${engine.variant.name} board`}
              selectedPieceId={selectedPieceId}
              targets={selectedMoves}
              movablePieceIds={humanTurn ? movesByPiece : undefined}
              animation={pieceAnimation}
              onAnimationEnd={(animationId) => setPieceAnimation((current) => (current?.id === animationId ? null : current))}
              onSquareClick={handleSquareClick}
              pieceBadge={VARIANT_UI.pieceBadge ? (piece, square) => VARIANT_UI.pieceBadge!(view, piece, square) : undefined}
              squareClassName={VARIANT_UI.squareClassName ? (square, piece) => VARIANT_UI.squareClassName!(view, square, piece) : undefined}
              hidden={coverFor !== null}
            />
            {coverFor ? (
              <div className="handover" role="dialog" aria-label="Hand the device over">
                <EyeOff aria-hidden="true" size={30} />
                <strong>{playerName(coverFor)}'s turn</strong>
                <p>Hand the device to {playerName(coverFor)}. The other player should look away.</p>
                <button className="button primary" type="button" data-testid="reveal" onClick={() => setCoverFor(null)}>
                  I'm {playerName(coverFor)}, show my board
                </button>
              </div>
            ) : null}
          </div>

          <PlayerBar
            player={perspective}
            name={bot ? "You" : playerName(perspective)}
            tag={bot ? `You · ${playerName(perspective)}` : "Player"}
            view={view}
            active={playing && state.currentPlayer === perspective}
            clock={clock ? <ClockFace ms={clock.remaining[perspective]} active={playing && state.currentPlayer === perspective} /> : undefined}
          />
        </div>

        <aside className="game-panel" aria-label="Game controls and move history">
          <header className="game-panel-header">
            <button className="icon-button" type="button" onClick={onExit} aria-label="Return home" title="Home">
              <Home aria-hidden="true" size={19} />
            </button>
            <div>
              <p className="section-kicker">
                {bot ? "Vs bot" : "Pass & play"}
                {clock ? ` · ${timeControl(clock.control).label}` : ""}
              </p>
              <strong>{botName ?? engine.variant.name}</strong>
            </div>
            <SoundToggle />
          </header>

          <TurnStatus
            state={state}
            title={turnTitle}
            message={turnMessage}
            action={
              actions.length ? (
                <div className="turn-actions">
                  {actions.map((action) => (
                    <button
                      key={action.id}
                      className="button secondary"
                      type="button"
                      title={action.description}
                      data-action={action.id}
                      onClick={() => play(action.id)}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              ) : null
            }
          />

          {view.notice && coverFor === null ? <p className="view-notice">{view.notice}</p> : null}
          {variantPanel ? <div className="variant-panel">{variantPanel}</div> : null}

          <MoveList moveLog={coverFor ? [] : view.moveLog} onPick={canRewind ? rewindTo : undefined} />

          <footer className="game-actions">
            <button type="button" onClick={undoMove} disabled={!canUndo} title="Undo (Ctrl+Z)">
              <Undo2 aria-hidden="true" size={19} />
              <span>Undo</span>
            </button>
            <button type="button" onClick={redoMove} disabled={!canRedo} title="Redo (Ctrl+Y)">
              <Redo2 aria-hidden="true" size={19} />
              <span>Redo</span>
            </button>
            <button type="button" onClick={() => setDialog("resign")} disabled={!playing || isBotTurn} title="Resign this game">
              <Flag aria-hidden="true" size={19} />
              <span>Resign</span>
            </button>
            <button
              type="button"
              onClick={() => (state.moveLog.length === 0 || !playing ? resetBoard() : setDialog("new-game"))}
              title="Start a new game"
            >
              <RotateCcw aria-hidden="true" size={19} />
              <span>New</span>
            </button>
            <button type="button" onClick={() => setDialog("rules")} title="View rules (?)">
              <BookOpen aria-hidden="true" size={19} />
              <span>Rules</span>
            </button>
          </footer>
        </aside>
      </section>

      {promotion ? <PromotionPicker moves={promotion} onPick={playMove} onCancel={() => setPromotion(null)} /> : null}

      {dialog === "new-game" ? (
        <Modal title="Start a new game?" description="The current game and its move history will be cleared." onClose={() => setDialog(null)}>
          <div className="modal-actions">
            <button className="button secondary" type="button" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button className="button primary" type="button" data-autofocus onClick={resetBoard}>
              <RotateCcw aria-hidden="true" size={17} />
              Start new game
            </button>
          </div>
        </Modal>
      ) : null}

      {dialog === "resign" ? (
        <Modal
          title="Resign?"
          description={`${playerName(humanPlayer ?? state.currentPlayer)} gives up and ${playerName(opponentOf(humanPlayer ?? state.currentPlayer))} wins.`}
          onClose={() => setDialog(null)}
        >
          <div className="modal-actions">
            <button className="button secondary" type="button" onClick={() => setDialog(null)}>
              Keep playing
            </button>
            <button className="button primary" type="button" data-autofocus onClick={resign}>
              <Flag aria-hidden="true" size={17} />
              Resign
            </button>
          </div>
        </Modal>
      ) : null}

      {dialog === null && !promotion ? (
        <GameOverDialog
          state={state}
          you={humanPlayer}
          actions={[
            { label: "Play again", onClick: resetBoard },
            { label: "Main menu", onClick: onExit }
          ]}
        />
      ) : null}

      {dialog === "rules" ? <RulesDialog onClose={() => setDialog(null)} /> : null}
    </main>
  );
}
