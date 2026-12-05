# Three-Check Chess

Chess with a second way to win: put the enemy king in check three times. Checkmate still wins, but every check counts, so king safety matters from move one.

**Live:** https://three-check-chess.vercel.app

**Mirror:** https://zach-shirley.github.io/three-check-chess/ (GitHub Pages, built by `.github/workflows/pages.yml` on every push to `main`)

**Status:** Playable v1.0 (2026-12-03): full rules, a check counter, a bot at three strengths that hunts and avoids checks, pass-and-play and offline install.

![White has given two checks (2/3) and threatens the third with Bc4-f7+](docs/screenshots/two-checks.jpg)

## How to play

1. **Normal chess, plus a check counter.** Every move that puts the enemy king in check scores one check for you.
2. **The third check wins immediately,** even if the king could escape it.
3. **A double check counts once,** and checks never reset.
4. **Checkmate also wins.** Stalemate, threefold repetition (with the same check score) and the fifty-move rule are draws. Insufficient material only draws with bare kings, because any other piece can still give checks.

The side panel shows each player's checks as three pips, and each king wears a badge with the checks it has taken.

## What it is

- **Full chess rules** (castling, en passant, promotion, check, checkmate) plus the three-check win.
- **A bot that knows the score.** Each check given is worth about a minor piece, then a rook. With two checks and a checking move available it sees an immediate win, even at the edge of its search.
- **Play modes:** vs bot (Easy, Medium, Hard) as either colour, or pass-and-play. Undo, resign, a move list with `+` marks, material counts.
- **Installable and offline** (web app manifest and service worker). It works at a domain root or under any sub-path (`/play/three-check-chess/` in the Foundry Arcade). The game in progress is saved.

## Run it locally

```powershell
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # rules, perft, bot and Three-Check tests
npm run build      # type-check and build to dist/ (with the offline service worker)
```

Build for a sub-path: `npx vite build --base=/play/three-check-chess/`.

## How it works

Copied from the [Foundry chess starter](https://github.com/Zach-Shirley/chess-starter). All the rules live in `src/variant/three-check.ts`:

- **`extra`** keeps the check count for each player.
- **`applyMove`** adds one when a move leaves the enemy king in check.
- **`positionKeyExtra`** puts the score into the repetition key.
- **`outcome`** adds the third-check win and narrows insufficient material to bare kings.
- **`evaluate`** values each check given and recognises a forced third check.

`src/variant/ui.tsx` draws the pips and the king badges.

## Verification

- **Automated (`npm test`, 130 tests):**
  - Three-Check (`tests/three-check.test.ts`, 15 tests):
    - **Counting:** the score starts at zero, only checking moves count (`Bxf7+`), a discovered check scores, a double check counts once, and the score is part of the repetition key.
    - **Wins:** the third check wins for either colour even when it could be escaped, two checks don't win, and checkmate still wins.
    - **Draws:** bare kings draw. King and bishop against king plays on. Stalemate and the fifty-move rule are draws.
    - **Bot:** it gives the winning third check, stops a third check, and Hard beat Easy in both seeded games, which stayed legal and plain JSON.
  - The starter's perft, rules and bot suites still pass.
- **Browser:** a headless Playwright run played 1.e4 f6 2.Qh5+ g6 3.Qxg6+ hxg6 4.Bc4 a6. The panel showed White 2/3 with two lit pips and a "2" badge on the black king. Then 5.Bf7+ gave "White wins! White gave the third check", with no console errors.
- **AI browser tester (Claude Haiku), live site:**
  - The rules card and credit are present.
  - The 2/3 pips and the king badge were right, and 5.Bf7+ won by third check.
  - 1.f3 e5 2.g4 Qh4# showed a Black win by checkmate with Black at 1/3.
  - The Medium bot gave three checks and won within 12 moves against random play.
  - No console or network errors.
  - Its one note, the unlabeled material totals in the game-over dialog, comes from the starter's shared dialog.
- **Not tested:** real phones (emulated only), sound on real speakers, installing the app on iOS.

- **Polish pass (2026-12-04):**
  - An AI play-tester (Claude Haiku) passed the rules, pips, badges and rules card on desktop and phone.
  - Its one issue, unlabeled totals in the game-over dialog, is fixed: they now read "White material" and "Black material".
  - Phone check (360x740 and 390x844): no horizontal overflow, and the board, pips and status fit on screen.

- **Polish pass 2 (2026-12-04): move list, undo, rules, sound and animation.**
  - Earlier moves in the move list are buttons that go back to that position (against a bot, to the start of your turn).
  - Undo and going back now feed a **Redo** button. Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes, and `?` opens the rules.
  - The rules open automatically the first time a device starts a game.
  - New sounds for a game starting and for undo. A ring bursts from the square of a capture, the newest move pops into the list, and moves within one turn are spaced apart.
  - `src/ui/timeline.ts` holds the undo/redo/go-back logic as pure functions, with 6 tests in `tests/timeline.test.ts`.
  - A headless browser check of the built app passed with no console errors. It covered the first-game rules overlay (shown once only), Ctrl+Z, Ctrl+Y, the Redo button, clicking an earlier move, `?`, and Undo/Redo against the bot.
  - AI play-testers (Claude Haiku, one per game, on local builds of this code) passed every game, with no functional bugs:
    - the rules overlay shows once only;
    - clicking a move jumps back, and Redo returns;
    - Ctrl+Z, Ctrl+Y and the buttons work, and a new move clears Redo;
    - Undo against the Medium bot returns to your turn;
    - all five footer buttons fit on a phone;
    - the capture burst was confirmed only through the page's code: screenshots came too late to see it.
  - Fixes from that run:
    - each move button now has its own label for screen readers ("Go back to after e4");
    - the key handler ignores key events that don't come from an element;
    - Shift+/ also opens the rules.

## Timed games (clock pass)

- **Chess clocks.** Pick a clock on the home screen: Off, 3+2, 5+3 or 10+5 (minutes each, plus seconds added per turn). The choice is remembered on this device and used for new Pass & Play and bot games.
- Each player bar shows its side's time. The clock of the side to move runs from the first move, and finishing a turn adds the increment. It pauses while the rules, a dialog or the promotion picker is open. Under 20 seconds it turns red, and under 10 it shows tenths.
- Running out of time loses the game. Undo, Redo and going back to a move are locked after a timeout. Undo during a game does not refund time.
- A reload or closing the tab mid-game keeps both clocks.
- Verified by a headless check of the built app (picker, increment, reload, flag, Off) and `tests/clock.test.ts`.

## Hints, records and move export

- **Hint** (lightbulb in the game panel, or the H key): the hard bot's pick for your position. The status box names the move, the piece is outlined and selected, and its target square pulses, so one click plays it. The hint disappears as soon as the position changes. When the best step is a button (such as a roll), the hint names the button and never reveals a random result.
- **Record against the bots:** the Play a Bot dialog shows your wins, draws and losses against the chosen level, with a Reset. A finished bot game counts once, and the game-over dialog shows the updated record and how many hints you used.
- **Copy moves** (clipboard button in the game panel, or in the game-over dialog): copies the game as PGN-style text with a header (players, date, time control, result) and numbered moves.
- Verified by a headless check of the built app (hint, copy, record, game-over note), `tests/extras.test.ts` and a Haiku play-test.
- Play-test results: two Haiku testers played all five games with hints, copying, records, clocks, undo and Pass & Play. Fixed after their run: a bot game resigned before any move now counts toward the record; pressing H again on the same position no longer counts another hint; the hint stays shut while a dialog is open. A report of the clock running on the wrong side in Dice Chess did not reproduce (40 headless samples through rolls and bot turns).

## Known limitations

- No online multiplayer. Copied moves use this game's own notation, so standard chess apps may not import them. A timeout always wins for the other side, even when they could not checkmate.
- The bot is a compact JavaScript search: strong for casual play, nowhere near a dedicated engine.

## Story

Zach is building a family of chess variants for the Foundry Arcade, one repo per variant, each copied from a shared chess starter. Three-Check is one of the most played online variants and rewards sharp, attacking chess. Built in one session on 2026-12-03.

## AI assistance and Zach's role

Built by Claude (Anthropic) coding agents in Zach's Foundry workflow. Zach picked the variant list and set the requirements and publication standard. The agent wrote the variant, tests and docs, and an AI browser tester (Claude Haiku) played the live build.

## Attribution

- **Three-Check** is a traditional chess variant with no single credited inventor, popular on Lichess, chess.com and FICS. This app is an independent implementation of the common rules (insufficient material draws only with bare kings).

- Piece, board and home-screen art are original renders from this repo's three.js studio (`art/`).
- Fonts: Inter and Unbounded (SIL Open Font License), bundled via Fontsource.
- Icons: Lucide (ISC License).
- Bot evaluation tables: Tomasz Michniewski's "Simplified Evaluation Function" (Chess Programming Wiki).
- Perft reference counts: Chess Programming Wiki, "Perft Results".

## License

None. All rights reserved; source is public to read.
