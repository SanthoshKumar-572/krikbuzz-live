# Krikbuzz Live 🏏

**Real-time cricket match centre with AI** — live ball-by-ball scores,
over predictions, a live leaderboard, fan chat, AI commentary and
"Ask the match".

Built by **Santhosh Kumar R** for **AccioJob India AI Open 2026,
Round 2 (Full Stack Developer · Build)**.

## 🔗 Live demo

**https://krikbuzz-live-santhosh.onrender.com**

> The demo match (`demo`) starts automatically and bowls a ball every
> 3 seconds, looping forever — no manual step needed. Render's free
> tier sleeps when idle, so the first request after a quiet period can
> take ~50 seconds to wake. Please keep the link up until 31 Jan 2027
> (AccioJob evaluation window).

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Fan | `demo@krikbuzz.live` | `demo1234` |
| Admin | `admin@krikbuzz.live` | `admin1234` |

Admin can call the simulate endpoint; fan tokens get `403`.
You can also sign up with your own email — signup always creates a
`fan` (roles are assigned on the server, never by the client).

## ✅ AccioJob Round 2 — submitted

- Project + live link submitted **27 Dec 2026, 9:00 AM IST**; links are
  locked on the AccioJob portal.
- AI walkthrough completed the same morning — Round 2 complete.
- Final results: **11 Jan 2027**; company interviews from 12 Jan 2027.
- This README update does not change the submitted links or app code.

## ✨ Features (M1–M7)

| # | Feature | How it works |
|---|---|---|
| M1 | **Auth + roles** | JWT Bearer auth, bcrypt-hashed passwords, fan/admin enforced on the server |
| M2 | **Live feed** | Every delivery stored with a monotonic `seq`; scoreboard (runs/wickets/overs/run rate) correct to the ball, legal balls only |
| M3 | **Realtime** | Native WebSocket fan-out to every fan within 1s; reconnecting client sends last `seq` and replays every missed ball in order before live ones |
| M4 | **Predictions** | Predict next over's runs bucket (`0-5` / `6-10` / `11+`) before it starts; locked when the over starts, one per fan per over, live leaderboard |
| M5 | **Fan chat** | Realtime chat per match, rate limit 5 messages / 10s (`429`), AI moderation blocks abuse (`422`) |
| M6 | **AI** | One-line commentary per ball that never blocks the feed; "Ask the match" answers only from stored data and refuses what the data cannot answer |
| M7 | **Product quality** | Responsive mobile-first UI, loading/empty/error states, keyboard + screen-reader basics |

### Extras

- **Bonus next-ball game** — exact pick = 10 points, boundary/wicket
  ball = 5, alongside the contract over-bucket game.
- **Green/black match-centre dashboard** — left sidebar, stadium hero
  ("KRIKBUZZ LIVE — Real-Time Cricket. Real Fan Experience."), live
  match cards, scorecard with partnerships + fall of wickets, right
  rail with Fan Chat + Ask the Match, Prediction Zone / Leaderboard /
  Latest Commentary, win-probability bar, recent-balls dots.
- **Socket.IO named events** (`join_match`, `ball_update`,
  `score_update`, `chat_message`, `leaderboard_update`,
  `presence_update`) alongside the contract native WebSocket.
- **AI innings summary** — 3 grounded highlights when an innings ends.
- **Wicket notifications** (opt-in browser alerts), **PWA** offline
  scorecard, **voice Ask-the-match** (Web Speech, where supported).

## 🛠 Tech stack

- **Frontend:** React 18 + Vite, mobile-first CSS, native WebSocket +
  Socket.IO client
- **Backend:** Node.js + Express, `ws` (native WebSocket hub),
  Socket.IO, JWT (`jsonwebtoken`), `bcryptjs`
- **Data:** in-memory store for the zero-setup live demo; Mongoose
  schemas in `server/src/models.js`, connects to MongoDB when
  `MONGODB_URI` is set (see honest limitation below)
- **AI:** Google Gemini (optional, server-side only) with template
  fallback — the feed never waits for the model
- **Deploy:** Render free web service (`render.yaml` blueprint)
- **Tests:** Node built-in test runner (`node --test`)

## 🏗 Architecture

```
┌─────────────┐  REST /api/*   ┌──────────────────────────────┐
│ React (Vite)│ ─────────────► │ Express API                  │
│ mobile-first│  WS /ws?since= │  auth+roles · matches        │
│             │ ◄───────────── │  predictions · chat · ask    │
└─────────────┘  ball/chat/    └──────┬───────────┬───────────┘
                  leaderboard         │           │
                              ┌───────▼─────┐ ┌───▼────────────┐
                              │ Simulator   │ │ Store          │
                              │ ball / 3s   │ │ in-memory +    │
                              │ demo loops  │ │ Mongoose models│
                              └──────┬──────┘ └────────────────┘
                                     │ commentary (async, non-blocking)
                              ┌──────▼──────────────────────┐
                              │ Gemini (optional) → template│
                              │ fallback, never blocks feed │
                              └─────────────────────────────┘
```

Full design notes, trade-offs and scaling path: **[ARCHITECTURE.md](ARCHITECTURE.md)**
Walkthrough prep: **[docs/WALKTHROUGH.md](docs/WALKTHROUGH.md)**

Key files:

| File | What it does |
|---|---|
| `server/src/simulator.js` | Ball simulator — weighted-random T20 deliveries, demo loops forever |
| `server/src/ws.js` | WebSocket hub — seq replay on reconnect, then live fan-out |
| `server/src/scoring.js` | Prediction points (10 / 3 / 0) |
| `server/src/app.js` | REST API, auth/roles, chat moderation, grounded Ask |
| `server/src/ai.js` | Commentary (Gemini optional, template fallback) |
| `server/src/models.js` | Mongoose schemas |
| `client/src/App.jsx` | React match-centre UI |

## ▶️ Run locally

```bash
npm install
cp .env.example .env   # optional: add GEMINI_API_KEY / MONGODB_URI
npm run dev            # server :4000, client :5173
```

Production (one link — Express serves the built React app, API and
WebSockets on one port):

```bash
npm run build && npm start
```

Tests:

```bash
npm test
# bucket scoring, simulator seq/looping, full API contract,
# WebSocket replay + 50-client fan-out within 1s
```

## 📡 API / WebSocket contract

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup {email,password,name}` and
  `POST /api/auth/login {email,password}` → `{ token, user }`
  (Bearer auth; signup always creates a `fan`)
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls: [...] }` —
  every ball after `seq`, ascending, each with increasing integer `seq`
- **WebSocket** `/ws?matchId=<id>&since=<seq>` — every ball is JSON
  `{ type: "ball", seq, ball, match }`; missed balls replay in order
  first, then live balls
- `POST /api/matches/:id/predictions {innings, over, bucket}` —
  bucket `"0-5"`, `"6-10"` or `"11+"` (over is 0-based)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat {text}` — rate limit 5/10s (`429`),
  abuse blocked (`422`)
- `POST /api/matches/:id/ask {question}` → `{ answer }` — grounded in
  stored data only
- `POST /api/matches/:id/simulate` — **admin only**, optional `{balls: n}`

Extras: `POST /api/matches/:id/ball-predictions {pick}` (next-ball
game), `GET /api/my/ball-predictions`, `GET /api/matches/:id`,
`GET /api/leaderboard`, `GET /api/matches/:id/chat`,
`GET /api/my/predictions`, `POST /api/ask`, Socket.IO rooms.

## 🎯 Prediction scoring

- Predict the **next over's total runs bucket** before the over starts:
  `0-5`, `6-10`, or `11+`.
- **Locked** when the over starts; **one prediction per fan per over**
  (duplicate → `409`).
- Scored when the over completes: **right bucket = 10 points,
  adjacent bucket = 3, otherwise 0**. Partial over (innings ends
  mid-over) is still scored.
- Leaderboard updates live over WebSocket.
- Bonus next-ball game: exact pick = 10, boundary/wicket ball = 5.

## 🤖 AI grounding (no invented stats)

- **Commentary:** a template line is attached instantly so the feed
  never waits; Gemini (only when `GEMINI_API_KEY` is set on the
  server, 2.5s timeout) upgrades it in the background. If the model
  is down, the template stays.
- **Ask the match:** answers are computed from stored data only
  (score, top scorer, best bowler, recent balls, leaderboard, player
  stats, innings summary) via tools `get_live_score`,
  `get_recent_balls`, `get_player_stats`, `get_leaderboard` (returned
  as `toolsCalled`). Numbers never come from the model, and questions
  the data cannot answer get a plain refusal instead of an invented
  stat.
- **Chat moderation:** local classifier blocks abuse/spam with `422`
  before broadcast.
- No API key is ever in the frontend or the repo.

## 🖼 Screenshots

![Krikbuzz Live dashboard](docs/screenshots/dashboard.png)

_Krikbuzz Live green/black dashboard — live match centre, Prediction
Zone, Leaderboard, Fan Chat and Ask the Match. Try it on the
[live demo](https://krikbuzz-live-santhosh.onrender.com)._

## 🎤 Walkthrough answers (short)

**How does a reconnecting fan get missed balls?**
Every ball gets a monotonic integer `seq` that never resets, even when
the demo loops. The client reconnects with its last seq
(`/ws?matchId=demo&since=<seq>`); the server replays every stored ball
with `seq > since` in order, synchronously, before live balls can
interleave. The client dedupes by seq. (`server/src/ws.js`)

**How is the AI stopped from inventing stats?**
Ask answers are computed from stored data only; numbers never come
from a model, and unanswerable questions are refused. Commentary is
template-first and only upgraded by Gemini in the background, so the
feed never blocks. (`server/src/app.js`, `server/src/ai.js`)

**What breaks first at 100,000 fans?**
Single Node process + in-memory store: fan-out CPU/memory on 100k
sockets. Next steps: Redis pub/sub across instances (the
`onEvent`/`emitEvent` bus is the seam), sticky sessions or a dedicated
WS tier, MongoDB/Postgres as the real store.

**Where are prediction points calculated?**
`server/src/scoring.js` — right bucket 10, adjacent 3, else 0; server
locks at over start and rejects duplicates (`409`).

**Auth, roles and chat safety?**
JWT Bearer auth; signup always creates a `fan`; admin-only simulate
returns `403` for fans; passwords bcrypt-hashed. Chat: 5 msgs/10s
(`429`), moderation blocks abuse with `422`.

## ⚠️ Honest limitations

- The live demo runs on an **in-memory store** so the link works with
  zero setup; users/predictions/chat reset on redeploy or restart.
  Mongoose schemas exist and the server connects to MongoDB when
  `MONGODB_URI` is set, but wiring the store to MongoDB persistence is
  the known next step — not claimed as done.
- **Redis pub/sub (G1)** is designed in ARCHITECTURE.md but skipped:
  the free tier runs one instance with no Redis available.
- Balls are kept in a capped in-memory list (600) per match; replay
  beyond that needs the database.
- Render free tier sleeps when idle (~50s first wake).

## 🙏 AI usage disclosure

AI tools (Muse, Claude) were used to help write and review code, as
allowed by the AccioJob brief. I reviewed the code and can explain
every part — reconnect replay, prediction scoring, AI grounding and
the 100k-fan scaling path are documented above and in
[docs/WALKTHROUGH.md](docs/WALKTHROUGH.md). Gemini is used at runtime
for commentary only when `GEMINI_API_KEY` is set on the server;
otherwise templates keep the feed running.
