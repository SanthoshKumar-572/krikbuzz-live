# Krikbuzz Live — Walkthrough Prep (20 minutes)

Live: https://krikbuzz-live-santhosh.onrender.com
Repo: https://github.com/SanthoshKumar-572/krikbuzz-live
Demo login: demo@krikbuzz.live / demo1234 · Admin: admin@krikbuzz.live / admin1234

## 2-minute demo script
1. Open the live link signed out: stadium hero, score ticker, live score
   updating every 3 seconds, recent balls, win probability.
2. Tabs: Scorecard (batting/bowling/extras/partnerships/fall of wickets),
   Commentary (ball-by-ball), Predictions (pick a bucket, leaderboard),
   Chat (send a message), Ask AI ("What is the score?", "Top scorer?").
3. Login as demo fan, predict the next over, show it locks.
4. Sidebar: Matches (live/upcoming/past with details), Leaderboard,
   Profile (points/rank), Admin (restricted for fans).
5. Bonus: wicket alerts toggle, PWA install/offline scorecard, voice Ask.

## Likely questions
**How does a reconnecting fan get missed balls?**
Every ball gets a monotonic integer `seq` that never resets, even when
the demo loops. The client remembers its last seq and reconnects to
`/ws?matchId=demo&since=<seq>`; the server replays every stored ball with
`seq > since` in order, synchronously, before live balls can interleave.
The client dedupes by seq. Code: `server/src/ws.js`, `client/src/App.jsx`.

**How is the AI stopped from inventing stats?**
Ask-the-match answers are computed from stored data only (score, top
scorer, best bowler, recent balls, leaderboard, player stats, innings
summary) in `server/src/app.js`. Numbers never come from a model; if the
data cannot answer, it refuses. Commentary attaches a template line
instantly and only upgrades via Gemini (optional key, 2.5s timeout) in
the background, so the feed never blocks. Ask has a cache + rate limit
as the cost guard. No API key is ever in the frontend.

**What breaks first at 100,000 fans?**
Single Node process + in-memory store: fan-out CPU/memory on 100k
sockets, and state lost on restart. Next steps: Redis pub/sub across
instances (G1 — the `onEvent`/`emitEvent` bus is the seam), sticky
sessions or a dedicated WS tier, MongoDB/Postgres as the real store
(Mongoose models already in `server/src/models.js`), and ball storage
beyond the capped 600-ball replay window.

**Where are prediction points calculated?**
`server/src/scoring.js`: right bucket 10, adjacent 3, else 0. The server
locks a prediction when the over starts and rejects duplicates (409).

**Auth and roles?**
JWT Bearer auth; signup always creates a `fan` (server-assigned role,
client cannot self-promote). Admin-only simulate returns 403 for fans.
Passwords are bcrypt-hashed.

**Chat safety?**
Rate limit 5 messages/10s per fan (429); a local moderation classifier
blocks abuse/spam before broadcast with HTTP 422 and a reason shown to
the sender.

**Storage limitation (honest)?**
The live demo runs on an in-memory store so the link works with zero
setup; data resets on redeploy/restart. Mongoose schemas exist and the
server connects to MongoDB if `MONGODB_URI` is set, but persistence of
the store is the known next step, not claimed as done.

**AI usage disclosure**
AI tools (Muse, Claude) helped write/review code, as allowed. I can
explain every flow above and where it lives in the code.
