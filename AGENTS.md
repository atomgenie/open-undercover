# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot, Gemini, …)
working on this repository. Human contributors: see [README.md](README.md).

## Project

Open Undercover is a client-only web version of the social deduction party game
_Undercover_. Next.js 16 app, Pages Router, React 19, TypeScript (strict), Tailwind
CSS 4, installable PWA. There is no backend, no API route and no database: all state
lives in the browser.

**The whole app lives in `front/`.** Run every command from there.

## Commands

Use **Bun** for everything (never npm / yarn / pnpm / npx):

```bash
cd front
bun install           # install dependencies
bun run dev           # dev server on http://localhost:3000
bun run build         # production build (also type-checks)
bun run typecheck     # tsc --noEmit
bun run test          # bun test (unit tests, *.test.ts)
bun run format        # prettier --write .
bun run format:check  # prettier --check .
bun run check         # typecheck + format:check + test (run this before committing)
```

There is no ESLint setup.

## Definition of done

1. `bun run check` passes.
2. For UI changes, `bun run build` passes too, and you have looked at the result in
   the dev server, ideally at a mobile viewport. The UI is mobile-first.
3. New pure logic in `helpers/` comes with tests.
4. Docs (`AGENTS.md`, `README.md`, `helpers/words/README.md`) are updated if you changed
   something they describe.

## Architecture

| Path                         | Purpose                                                       |
| ---------------------------- | ------------------------------------------------------------- |
| `front/pages/`               | `_document.tsx` (`<html lang>`, icons), `_app.tsx` (providers, SW registration), `index.tsx` (router) |
| `front/components/<feature>` | UI by feature: `starter`, `game-init`, `round`, `game-settings`, `player-photo`, `session`, `header`, `dark-mode`, `seo`; shared primitives in `ui/` |
| `front/helpers/redux/`       | Global store: React Context + `useReducer`. **Not Redux**, despite the name |
| `front/helpers/redux/round/` | Per-round store (roles, words, votes, Mr. White guess)        |
| `front/helpers/session/`     | Multi-phone P2P sync: `SessionProvider`, Y.js `Y.Doc` bridge (`sync.ts`), Trystero & Offline QR WebRTC transports, message chunking & SDP codec |
| `front/helpers/undercover/`  | Pure game rules: win conditions, max undercovers, setup validation, weighted starter pick, round setup, vote tally, Mr. White guess check |
| `front/helpers/player/`      | Pure player helpers: initials, name validation, avatar colors |
| `front/helpers/photo/`       | Player photos: crops a camera frame or image file to a small JPEG data URL |
| `front/helpers/words/`       | Word pair database `words-i18n.json` (432 pairs, FR/EN/ES) + guide |
| `front/helpers/seo/`         | SEO metadata (site URL, title, description), JSON-LD builder |
| `front/types/`               | `Player` (persisted across rounds), `PlayerRound` (one round) |
| `front/styles/globals.css`   | Tailwind 4 entry point: theme tokens, dark variant, keyframes |
| `front/public/`              | PWA manifest, service worker (`sw.js`), icons, `robots.txt`, `sitemap.xml`, `og-image.png` |

### Game flow

`pages/index.tsx` switches on `GAME_STEPS` (`helpers/redux/store.tsx`):

1. `EMPTY`: starter screen
2. `INIT`: player setup, undercover count, Mr. White toggle
3. `STARTED`: rounds, cycling through `ROUND_STEP` (`helpers/redux/round/actions.ts`):
   `INITIALISATION → DISTRIBUTION → VOTE → CONCLUSION → INITIALISATION…`

`components/round/Round.tsx` runs `createRoundSetup` (from `helpers/undercover/`) on the
controller (`local` or `host`) to pick a random pair, assign roles, and choose the first
speaker in a single `INIT_ROUND` action. Pairs already played (`State.playedPairs`) are not
drawn again until all of them have been. The round store keeps `wordPairIndex` /
`validWordIndex`, so `Distribution.tsx` (via shared `WordCard.tsx`) can show each player
the word in their own language (`Player.language`, default `fr`).

### Multi-phone mode

`SessionProvider` (`helpers/session/`) wraps `StoreProvider` and supports three modes:
`local` (single phone), `host` (main phone, always a player), and `client` (child phone).
`host` runs the exact same reducers as `local` and syncs public `State` / redacted
`RoundState` over a shared Y.js `Y.Doc` (with photos in a separate `Y.Map` and `darkMode`
kept device-local), while sending each player's secret word privately over the peer
channel. `client` phones read from the synced `Y.Doc` through the same `useStoreState` /
`useRoundState` hooks and forward player intents (join, photo, language, word seen, vote,
Mr. White guess) to the host. By default the transport uses Trystero (online) with
automatic fallback to Offline QR WebRTC when no relay answers; users can pick the protocol
explicitly under Advanced settings.

- `SessionProvider` keeps what the UI sees in one `SessionView`, written only through
  `update()`. Anything that ends a room or a join goes through `resetSession()`. After an
  `await`, compare `attemptRef` before touching the session: the user may have cancelled.
- The host never trusts a phone: `parseClientIntent` (`intent.ts`) validates messages, and
  `PlayerRoster` (`roster.ts`) maps each connection to the one player it can act for. A
  per-tab token lets a phone that reloaded take its seat back.
- A room has one player per phone: players are only added by joining, never from the host.
- Each step waits for every *connected* player (words seen, votes cast), see `splitMissing`
  and `getEjectable`. An offline phone must never block the game.
- Votes are secret until the host reveals them (`REVEAL_VOTES`): child phones get who has
  voted, with `HIDDEN_VOTE` instead of the target, and their own vote in `PlayerSecret`. A
  tie is voted again between the tied players (`START_REVOTE`, `voteCandidates`).
- Everything written to the `Y.Doc` can be read by every phone. Redact round state in
  `projectRoundStateForPublic`, and list host-only `State` keys in `PRIVATE_STATE_KEYS`
  (`playedPairs` would give the current pair away).
- The host saves its room in `sessionStorage` (`savedRoom.ts`) and reopens it after a
  reload. It comes back with a new peer ID and a new `Y.Doc`: phones recognize it by its
  `hostId`, and keep one document per host peer rather than merging them.
- Read secret words with `usePlayerSecret` (`components/round/`), never from the round
  state: roles and words are blanked out there on child phones.
- Trystero's `room.ready` does not mean that a relay is reachable. Trystero also throws
  when joining a room twice, so never open a second transport for the current room.
- To test, open the app in several browser windows. Isolated browser profiles may need
  `--disable-features=WebRtcHideLocalIpsWithMdns` to reach each other.

## Conventions and gotchas

- **Next.js 16** may differ from what you remember. Its docs for the installed version
  ship in `front/node_modules/next/dist/docs/` (`02-pages` for the Pages Router). Check
  them before relying on a Next.js API. `agentRules: false` in `next.config.js` stops
  `next dev` from writing its own `front/AGENTS.md`.
- **Imports** are absolute from `front/` (via the `"*"` entry of `paths` in
  `tsconfig.json`): `helpers/undercover`, `types/player`, `components/ui/Avatar`. Each
  helper folder re-exports from `index.ts`.
- **State changes** go through a typed action in `actions.ts` plus a `case` in the
  matching reducer. Do not mutate state or add another state library.
- **Persisted state:** the global store is saved to `localStorage` under
  `OPEN_UNDERCOVER_STATE` and restored for 24h (`playedPairs` never expires). `HYDRATE`
  merges the saved state over `initialState`, so **every new `State` field needs a default
  in `initialState`**, and renaming or retyping a field must still work with old saved
  data.
- **Player photos** are stored in `Player.photo` as data URLs, so they live in
  `localStorage` with the rest of the state (about 5 MB in total). Always go through
  `helpers/photo`, which shrinks them. `Avatar` looks the photo up by player name.
- **Keep game rules pure.** Put them in `helpers/undercover/` and test them there.
  Components should not re-implement win or setup checks.
- **Styling:** Tailwind 4 is configured in CSS. There is no `tailwind.config.js`. Theme
  tokens and `@keyframes` live in `@theme` blocks in `styles/globals.css`, and keyframes
  must stay inside `@theme` or the animations get dropped. Dark mode is class-based
  (`.dark`, `dark:` variant). Use the existing tokens (`bg-paper`, `text-fg`, `brand-*`)
  rather than hard-coded colors.
- **UI copy** is in English. The word pairs are translated into FR / EN / ES.
- **Service worker:** `public/sw.js` only registers in production (not on Vercel
  previews). Bump `CACHE_NAME` when you change what it caches.
- **SEO:** titles, descriptions, Open Graph / Twitter tags and JSON-LD come from
  `helpers/seo/seo.ts` and are rendered by `components/seo/Seo.tsx` in `_app.tsx`. The
  production URL (`SITE_URL`) is repeated in the static `public/robots.txt` and
  `public/sitemap.xml`; `seo.test.ts` fails if they drift apart. Vercel previews get
  `noindex`. `public/og-image.png` is the 1200×630 social preview: keep that size if you
  replace it.
- **Existing typos are part of the API:** `voteNuber`, `initalState`. Do not rename them
  as a side effect of another change.

## Word pairs

Before touching `helpers/words/words-i18n.json`, read
[`front/helpers/words/README.md`](front/helpers/words/README.md). It covers what makes a
good pair and the file format: one pair per line, all three languages, sorted by the
French word, no duplicates, no trailing comma after the last entry. Prettier ignores
the file on purpose, so keep its hand formatting. `helpers/words/words.test.ts` enforces
the structural rules.

## Code style

Prettier (`.prettierrc.js` at the repo root) is the source of truth: 4-space indent, no
semicolons, double quotes, 90-column width, trailing commas everywhere, `x => x` arrow
parens, LF line endings. Run `bun run format` rather than formatting by hand. JSON and
Markdown files are excluded (see `front/.prettierignore`).

## Tests

- `bun test` with `bun:test` (`describe` / `test` / `expect`). Test files sit next to
  the code as `*.test.ts`.
- Only pure modules are covered (`helpers/undercover`, `helpers/player`,
  `helpers/photo`, `helpers/seo`, `helpers/words`, `helpers/session`, the round reducer). There is no React
  or DOM test setup. Verify UI changes in the browser.

## Git

- Small, focused commits with imperative messages ("Add …", "Fix …"), matching the
  existing history.
- Do not commit `.next/`, `node_modules/` or `.claude/settings.local.json`.
