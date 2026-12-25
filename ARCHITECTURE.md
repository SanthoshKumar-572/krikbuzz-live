# Architecture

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

## Realtime and reconnect replay
Every delivery is stored with a monotonic integer `seq` (it never resets,
even when the demo match loops). The native WebSocket hub
(`server/src/ws.js`) serves `/ws?matchId=<id>&since=<seq>`: on connect it
replays every stored ball with `seq > since` in order, synchronously,
before any live ball can interleave, then fans out each new ball as
`{type:"ball", seq, ball, match}`. A fan who loses network reconnects
with their last seen seq and misses nothing. Fan-out is a simple loop
over the match's clients; a test proves 50 clients all receive a ball
within 1 second. Socket.IO rooms are kept as a legacy transport on the
same event bus.

## Simulator design
`server/src/simulator.js` bowls weighted-random legal deliveries (dots
and singles most common, boundaries regular, wickets ~5%) so innings
look like a T20. It tracks batting/bowling figures, fall of wickets,
target and required run rate from legal balls only. When innings 2
ends, state resets and a new match starts automatically, so match
`demo` is always live with no manual step. Admins can force balls with
`POST /api/matches/:id/simulate` (fan tokens get 403).

## Predictions
Before an over starts, a fan predicts its runs bucket (`0-5`, `6-10`,
`11+`). The server rejects predictions for an over whose first ball is
already bowled (locked), and allows one prediction per fan per over
(duplicate → 409). When the over completes, points settle immediately:
right bucket 10, adjacent bucket 3, otherwise 0, and the leaderboard
is pushed live over WebSocket. If an innings ends mid-over, the partial
over is scored; an over that never happens scores 0.

## Data model
users(id,name,email,password_hash,role,created_at) ·
matches(id,team_a,team_b,status,venue,starts_at,current_innings,target,ball_seq,loop) ·
innings(id,match_id,number,batting_team,runs,wickets,legal_balls,extras) ·
balls(seq,match_id,innings,over,ball,legal,batsman,bowler,runs,is_wicket,commentary,loop) ·
predictions(id,user_id,match_id,innings,over,bucket,points,settled,loop) ·
chat_messages(id,match_id,user_id,text,flagged,flag_reason,created_at)

Mongoose schemas for all of these live in `server/src/models.js`. If
`MONGODB_URI` is set the server connects to MongoDB; the live demo runs
on an in-memory store so the deployed link works with zero setup and no
visitor needs an API key.

## AI, grounded
- Commentary: one line per ball. A template line is attached instantly
  so the feed never waits; Gemini (when `GEMINI_API_KEY` is set, 2.5s
  timeout) upgrades it in the background and a `commentary` message
  updates clients. If the LLM is down, the template stays.
- Ask the match: answers are computed from stored data only (score,
  top scorer, best bowler, recent balls, leaderboard, named-player
  stats). Numbers never come from the model, and questions the data
  cannot answer get a plain refusal instead of an invented stat.
- Chat moderation: a local classifier blocks abuse/spam with HTTP 422
  before broadcast; rate limit is 5 messages per 10 seconds per fan
  (HTTP 429).

## Trade-offs / what breaks first at 100,000 fans
- Single Node process + in-memory store: perfect for one live link,
  but fan-out CPU and memory break first at 100k concurrent sockets.
  Next step: Redis pub/sub across instances (G1), sticky sessions or a
  dedicated WS tier, and MongoDB/Postgres as the real store.
- Balls are kept in a capped in-memory list (600) per match; replay
  beyond that needs the database.
- Commentary quality without a Gemini key is template-level, by design:
  reliability of the feed beats prose.

## Good-to-have status
- G2 innings summary: done. When an innings ends, `inningsSummary()` in
  `server/src/app.js` builds a summary + 3 highlights (top scorer, best
  bowler, biggest over/boundaries) from stored data only, stores it on the
  match, broadcasts `innings_summary` over WebSocket, and Ask-the-match
  can answer "innings summary?" from it.
- Bonus: opt-in wicket notifications (browser Notification API), PWA
  offline scorecard (service worker caches shell + last match API
  response), voice Ask-the-match (Web Speech API where supported).
- G1 Redis pub/sub: skipped on the free single-instance deploy (no Redis
  available). The event bus (`onEvent`/`emitEvent`) is the seam: a second
  instance would publish/subscribe ball/chat/leaderboard events through
  Redis and each instance fans out to its own sockets, with seq replay
  unchanged because seq is assigned by the simulator process.
- M6 cost guard: Ask answers are cached per (match, ball seq, question)
  and rate-limited per IP (30/min); commentary defaults to templates and
  only calls Gemini when a key is set, with a 2.5s timeout.
