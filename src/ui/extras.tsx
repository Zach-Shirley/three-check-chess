// Extras around a game: the moves as PGN-style text to copy, the player's record against each bot
// level, and the hint marker. Pure helpers plus small components.
import { useState } from "react";
import { BOT_LEVELS, type BotLevel } from "../bot";
import { engine, type GameState, type MoveLogEntry } from "../game";

// ---- Moves as text ----

function resultTag(state: GameState): string {
  const { status } = state;
  if (status.phase === "won") return status.winner === "white" ? "1-0" : "0-1";
  if (status.phase === "draw") return "1/2-1/2";
  return "*";
}

// PGN-style movetext: "1. e4 e5 2. Nf3 ...". Several steps in one turn (a roll and its moves)
// stay together; a game that starts with Black to move gets "1..." first.
export function movetext(moveLog: MoveLogEntry[]): string {
  const parts: string[] = [];
  let previous: MoveLogEntry | null = null;
  for (const entry of moveLog) {
    const sameTurn = previous && previous.turn === entry.turn && previous.player === entry.player;
    if (!sameTurn) {
      if (entry.player === "white") parts.push(`${entry.turn}.`);
      else if (!previous) parts.push(`${entry.turn}...`);
    }
    parts.push(entry.notation);
    previous = entry;
  }
  return parts.join(" ");
}

export function gameRecordText(state: GameState, extraTags: Record<string, string> = {}): string {
  const date = new Date();
  const tags: Record<string, string> = {
    Event: `${engine.variant.name} game`,
    Site: typeof location === "undefined" ? "" : location.origin + import.meta.env.BASE_URL,
    Date: `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`,
    Variant: engine.variant.name,
    ...extraTags,
    Result: resultTag(state)
  };
  const header = Object.entries(tags)
    .filter(([, value]) => value)
    .map(([key, value]) => `[${key} "${value.replace(/"/g, "'")}"]`)
    .join("\n");
  const ending = state.status.phase === "playing" ? "" : `{${state.status.message}} `;
  return `${header}\n\n${movetext(state.moveLog)} ${ending}${resultTag(state)}\n`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers or a denied permission: fall back to a hidden textarea.
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

// ---- Record against the bots ----

export type Tally = { wins: number; draws: number; losses: number };
export type BotRecord = Record<BotLevel, Tally>;
export type GameResult = "win" | "draw" | "loss";

const RECORD_KEY = `${engine.variant.id}:bot-record:v1`;
const LEVELS = Object.keys(BOT_LEVELS) as BotLevel[];

function emptyRecord(): BotRecord {
  return Object.fromEntries(LEVELS.map((level) => [level, { wins: 0, draws: 0, losses: 0 }])) as BotRecord;
}

export function loadRecord(): BotRecord {
  const record = emptyRecord();
  try {
    const saved = JSON.parse(localStorage.getItem(RECORD_KEY) ?? "null") as Partial<BotRecord> | null;
    for (const level of LEVELS) {
      const tally = saved?.[level];
      if (tally) record[level] = { wins: Number(tally.wins) || 0, draws: Number(tally.draws) || 0, losses: Number(tally.losses) || 0 };
    }
  } catch {
    // A broken record starts again.
  }
  return record;
}

export function addResult(record: BotRecord, level: BotLevel, result: GameResult): BotRecord {
  const tally = { ...record[level] };
  if (result === "win") tally.wins += 1;
  else if (result === "draw") tally.draws += 1;
  else tally.losses += 1;
  return { ...record, [level]: tally };
}

export function recordResult(level: BotLevel, result: GameResult) {
  try {
    localStorage.setItem(RECORD_KEY, JSON.stringify(addResult(loadRecord(), level, result)));
  } catch {
    // Not kept; the game itself is unaffected.
  }
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;
}

export function tallyText(tally: Tally): string {
  if (!tally.wins && !tally.draws && !tally.losses) return "No games yet";
  return `${plural(tally.wins, "win")} · ${plural(tally.draws, "draw")} · ${plural(tally.losses, "loss")}`;
}

// Bot setup dialog: the record against the chosen level, with a reset.
export function BotRecordLine({ level }: { level: BotLevel }) {
  const [record, setRecord] = useState(loadRecord);
  const tally = record[level];
  const any = LEVELS.some((each) => record[each].wins + record[each].draws + record[each].losses > 0);
  return (
    <div className="bot-record" data-testid="bot-record">
      <span>
        Your record vs {BOT_LEVELS[level].label}: <strong>{tallyText(tally)}</strong>
      </span>
      {any ? (
        <button
          type="button"
          className="bot-record-reset"
          onClick={() => {
            try {
              localStorage.removeItem(RECORD_KEY);
            } catch {
              // ignore
            }
            setRecord(emptyRecord());
          }}
        >
          Reset
        </button>
      ) : null}
    </div>
  );
}
