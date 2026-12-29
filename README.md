# Open Undercover

Open-source web implementation of the party game **Undercover** — a social deduction game where players try to identify hidden undercover agents and the elusive Mr. White among them.

Live example: [https://undercover.tamtanguy.com/](https://undercover.tamtanguy.com/)

## How to Play

1. **Add players** (minimum 3) and configure the number of undercovers and whether Mr. White is enabled.
2. **Each round**, every player secretly receives a word:
   - **Civilians** all receive the same word.
   - **Undercovers** receive a similar but different word.
   - **Mr. White** receives no word at all.
3. Players take turns **describing their word** without saying it directly. The app picks who starts: the longer you haven't started, the better your chances. Mr. White never starts.
4. After discussion, players **vote** to eliminate who they think is undercover.
5. The game ends when:
   - **Civilians win** — all undercovers (and Mr. White) are eliminated.
   - **Undercovers win** — they outnumber the remaining civilians.
   - **Mr. White wins** — if eliminated, Mr. White gets one chance to guess the civilian word. A correct guess wins the game for Mr. White.
     With the optional **Keep playing after Mr. White's guess** setting, a correct guess earns Mr. White bonus points instead, and the round goes on. Everyone is told whether the guess was right, but the word stays secret until the results.

## Tech Stack

- [Next.js 16](https://nextjs.org/) — React framework
- [React 19](https://react.dev/) — UI library
- [TypeScript](https://www.typescriptlang.org/) — type safety
- [Tailwind CSS 4](https://tailwindcss.com/) — styling
- [Yjs](https://yjs.dev/) + [Trystero](https://oxism.com/trystero/) + WebRTC — serverless P2P multi-phone sync (online or offline via QR codes)
- [Bun](https://bun.sh/) — JavaScript runtime and package manager
- PWA support — installable and works offline

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) installed

### Install

```bash
cd front
bun install
```

### Development

```bash
cd front
bun run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Checks

```bash
cd front
bun run check   # typecheck + Prettier check + unit tests
bun run format  # auto-format with Prettier
```

### Production Build

```bash
cd front
bun run build
bun run start
```

## Project Structure

```
open-undercover/
├── front/                      # Next.js application
│   ├── components/             # React components
│   │   ├── dark-mode/          # Dark mode toggle
│   │   ├── game-init/          # Player setup & game configuration
│   │   ├── game-settings/      # In-game settings sheet
│   │   ├── header/             # App header
│   │   ├── player-photo/       # Camera dialog for player photos
│   │   ├── round/              # Round logic (distribution, voting, conclusion)
│   │   ├── session/            # Multi-phone room, join & QR pairing dialogs
│   │   ├── starter/            # Start screen
│   │   └── ui/                 # Shared UI primitives
│   ├── helpers/                # Utilities & state management
│   │   ├── redux/              # Global store (React Context + useReducer)
│   │   ├── session/            # Y.js sync bridge, Trystero & Offline QR WebRTC transports
│   │   ├── player/             # Player helpers
│   │   ├── photo/              # Photo cropping & resizing
│   │   ├── undercover/         # Game logic (win conditions, etc.)
│   │   └── words/              # Word pair database
│   ├── pages/                  # Next.js pages
│   ├── public/                 # Static assets & PWA manifest
│   ├── styles/                 # Global styles
│   └── types/                  # TypeScript type definitions
├── .claude/                    # Claude Code settings & hooks
├── AGENTS.md                   # Instructions for AI coding agents
├── .prettierrc.js              # Prettier configuration
└── README.md
```

## Features

- **Single-phone or multi-phone play** — pass one phone around, or host a room where every player gets their secret word and votes on their own phone (serverless P2P via Yjs + Trystero, with automatic fallback to 2-way Offline QR WebRTC)
- **Player photos** — tap a player's avatar to take a profile picture or choose one, during setup, while passing the phone around or from the settings
- **Dark mode** — toggle between light and dark themes
- **PWA** — installable as a standalone app on mobile and desktop
- **Persistent state** — game progress saved to localStorage (expires after 24h)
- **Configurable** — adjust number of undercovers, enable/disable Mr. White, choose whether Mr. White's correct guess ends the round
- **432 word pairs** — built-in multilingual word database (FR / EN / ES)
- **Score tracking** — tracks player scores across multiple rounds
- **SEO-ready** — meta description, Open Graph / Twitter cards, JSON-LD structured data, `robots.txt` and sitemap

## Contributing Word Pairs

The word pairs are the heart of the game. Want to add your own? Read
[**The Art of the Word Pair**](front/helpers/words/README.md) — a guide to what makes
a pair perfect for Undercover, the game-design theory behind it, and the format and
checklist for adding one.

## Working with AI coding agents

[`AGENTS.md`](AGENTS.md) documents the commands, architecture and conventions for AI
coding agents (Claude Code reads it through `CLAUDE.md`). Keep it up to date when you
change how the project works.

## License

Open source.
