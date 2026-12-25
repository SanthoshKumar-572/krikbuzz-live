import { test } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import WebSocket from 'ws';
import { bucketForRuns, scoreBucketPrediction, scorePrediction } from '../server/src/scoring.js';
import { createDemoMatch, bowlBall, randomOutcome } from '../server/src/simulator.js';
import { createApp, seedDemoUser } from '../server/src/app.js';
import { attachWebSocket } from '../server/src/ws.js';

test('bucket scoring: right bucket 10, adjacent 3, far 0', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(scoreBucketPrediction('0-5', 4), 10);
  assert.equal(scoreBucketPrediction('0-5', 8), 3);
  assert.equal(scoreBucketPrediction('0-5', 14), 0);
  assert.equal(scoreBucketPrediction('11+', 9), 3);
  assert.equal(scorePrediction('4', '4'), 10); // legacy
});

test('simulator: valid legal balls, increasing seq, loops forever', () => {
  for (let i = 0; i < 200; i++) assert.ok([0, 1, 2, 3, 4, 6].includes(randomOutcome().runs));
  const m = createDemoMatch();
  let lastSeq = 0;
  for (let i = 0; i < 500; i++) {
    const ball = bowlBall(m);
    assert.ok(ball.ball_number >= 1 && ball.ball_number <= 6);
    assert.equal(ball.legal, true);
    assert.ok(ball.seq > lastSeq, 'seq must increase');
    lastSeq = ball.seq;
    assert.equal(m.status, 'live');
  }
  assert.ok(m.loop >= 2, 'demo match should have looped into a new match');
});

async function startServer() {
  await seedDemoUser();
  const server = http.createServer(createApp());
  attachWebSocket(server);
  await new Promise(r => server.listen(0, r));
  return { server, base: `http://127.0.0.1:${server.address().port}`, port: server.address().port };
}
const post = (base, path, body, token) => fetch(`${base}${path}`, { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body) });

test('contract: health, auth+roles, predictions, simulate, balls?since, chat, ask', async () => {
  const { server, base } = await startServer();
  try {
    assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { status: 'ok' });

    // Signup is always fan, even if the client asks for admin.
    const email = `fan${Date.now()}@example.com`;
    const signup = await (await post(base, '/api/auth/signup', { name: 'Test Fan', email, password: 'secret1', role: 'admin' })).json();
    assert.ok(signup.token);
    assert.equal(signup.user.role, 'fan');
    const login = await (await post(base, '/api/auth/login', { email, password: 'secret1' })).json();
    assert.ok(login.token); assert.equal(login.user.email, email);
    const admin = await (await post(base, '/api/auth/login', { email: 'admin@krikbuzz.live', password: 'admin1234' })).json();
    assert.equal(admin.user.role, 'admin');

    const matches = await (await fetch(`${base}/api/matches`)).json();
    assert.ok(Array.isArray(matches) && matches.some(m => m.id === 'demo' && m.status === 'live'));

    // Fan cannot simulate; admin can.
    assert.equal((await post(base, '/api/matches/demo/simulate', { balls: 1 }, signup.token)).status, 403);
    assert.equal((await post(base, '/api/matches/demo/simulate', { balls: 1 })).status, 401);

    // Predict over 0 (not started yet in this fresh server), duplicate blocked.
    const demo = await (await fetch(`${base}/api/matches/demo`)).json();
    const target = demo.next_prediction;
    assert.ok(target);
    const predRes = await post(base, '/api/matches/demo/predictions',
      { innings: target.innings, over: target.over, bucket: '6-10' }, signup.token);
    assert.equal(predRes.status, 201);
    const dup = await post(base, '/api/matches/demo/predictions',
      { innings: target.innings, over: target.over, bucket: '0-5' }, signup.token);
    assert.equal(dup.status, 409);
    assert.equal((await post(base, '/api/matches/demo/predictions',
      { innings: 1, over: 5, bucket: '7-9' }, signup.token)).status, 400);

    // Admin bowls the rest of that over (+ a bit); prediction settles.
    const sim = await (await post(base, '/api/matches/demo/simulate', { balls: 12 }, admin.token)).json();
    assert.equal(sim.simulated, 12);
    assert.ok(sim.balls.every((b, i, a) => i === 0 || b.seq > a[i - 1].seq));
    assert.ok(sim.balls.every(b => typeof b.commentary === 'string' && b.commentary.length > 3));
    const mine = await (await fetch(`${base}/api/my/predictions`,
      { headers: { Authorization: `Bearer ${signup.token}` } })).json();
    const settled = mine.find(p => p.innings === target.innings && p.over === target.over);
    assert.equal(settled.settled, true);
    assert.ok([0, 3, 10].includes(settled.points));

    // Locked: predicting an over that already started is rejected.
    const now = await (await fetch(`${base}/api/matches/demo`)).json();
    if (now.legal_balls % 6 !== 0) {
      const locked = await post(base, '/api/matches/demo/predictions',
        { innings: now.current_innings, over: now.current_over, bucket: '0-5' }, admin.token);
      assert.equal(locked.status, 409);
    }

    // balls?since returns only later balls, ascending seq.
    const since = sim.balls[2].seq;
    const { balls } = await (await fetch(`${base}/api/matches/demo/balls?since=${since}`)).json();
    assert.ok(balls.length > 0 && balls.every(b => b.seq > since));
    assert.ok(balls.every((b, i, a) => i === 0 || b.seq > a[i - 1].seq));

    const lb = await (await fetch(`${base}/api/matches/demo/leaderboard`)).json();
    assert.ok(Array.isArray(lb) && lb.length >= 1 && lb[0].points >= lb[lb.length - 1].points);

    // Chat: abuse blocked 422, then 5 ok, 6th rate-limited 429.
    const abuse = await post(base, '/api/matches/demo/chat', { text: 'you are a bitch' }, signup.token);
    assert.equal(abuse.status, 422);
    for (let i = 0; i < 5; i++)
      assert.equal((await post(base, '/api/matches/demo/chat', { text: `come on India ${i}` }, signup.token)).status, 201);
    assert.equal((await post(base, '/api/matches/demo/chat', { text: 'one more' }, signup.token)).status, 429);

    // Ask: grounded top scorer, refusal for unknown.
    const ask = await (await post(base, '/api/matches/demo/ask', { question: 'Who is the top scorer?' })).json();
    assert.match(ask.answer, /Top scorer is .+ with \d+ runs/);
    const unknown = await (await post(base, '/api/matches/demo/ask', { question: 'What is the weather in Mars?' })).json();
    assert.match(unknown.answer, /can't answer/);
    const score = await (await post(base, '/api/matches/demo/ask', { question: 'What is the score?' })).json();
    assert.match(score.answer, /\d+\/\d+ in [\d.]+ overs/);
  } finally { server.close(); }
});

test('websocket: replay missed balls in order, then live fan-out to 50 clients', async () => {
  const { server, base, port } = await startServer();
  const sockets = [];
  try {
    const admin = await (await post(base, '/api/auth/login', { email: 'admin@krikbuzz.live', password: 'admin1234' })).json();
    await post(base, '/api/matches/demo/simulate', { balls: 3 }, admin.token);
    const { balls } = await (await fetch(`${base}/api/matches/demo/balls?since=0`)).json();
    const lastSeq = balls[balls.length - 1].seq;

    // Reconnect with since = lastSeq-2: exactly the 2 missed balls, in order.
    const replayed = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${lastSeq - 2}`);
      sockets.push(ws);
      const got = [];
      const timer = setTimeout(() => reject(new Error('replay timeout')), 3000);
      ws.on('message', (data) => {
        const msg = JSON.parse(data);
        if (msg.type !== 'ball') return;
        got.push(msg);
        if (got.length === 2) { clearTimeout(timer); resolve(got); }
      });
      ws.on('error', reject);
    });
    assert.deepEqual(replayed.map(m => m.seq), [lastSeq - 1, lastSeq]);
    assert.ok(replayed.every(m => m.type === 'ball' && m.ball.seq === m.seq));

    // 50 clients all receive the next simulated ball within 1 second.
    const clients = await Promise.all(Array.from({ length: 50 }, () => new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${lastSeq}`);
      sockets.push(ws);
      ws.on('open', () => resolve(ws));
      ws.on('error', reject);
    })));
    const started = Date.now();
    const received = clients.map(ws => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('fan-out timeout')), 1000);
      ws.on('message', (data) => {
        const msg = JSON.parse(data);
        if (msg.type === 'ball' && msg.seq === lastSeq + 1) { clearTimeout(timer); resolve(Date.now() - started); }
      });
    }));
    await post(base, '/api/matches/demo/simulate', { balls: 1 }, admin.token);
    const times = await Promise.all(received);
    assert.ok(Math.max(...times) < 1000, `slowest client ${Math.max(...times)}ms`);
  } finally {
    for (const ws of sockets) try { ws.close(); } catch { /* already closed */ }
    server.close();
  }
});

test('extras: next-ball prediction, latest-30, enriched leaderboard/match view', async () => {
  const { scoreBallPrediction } = await import('../server/src/scoring.js');
  assert.equal(scoreBallPrediction('4', '4'), 10);
  assert.equal(scoreBallPrediction('1', '4'), 5);
  assert.equal(scoreBallPrediction('6', 'W'), 5);
  assert.equal(scoreBallPrediction('2', '1'), 0);
  const { server, base } = await startServer();
  try {
    const login = await (await post(base, '/api/auth/login', { email: 'demo@krikbuzz.live', password: 'demo1234' })).json();
    const admin = await (await post(base, '/api/auth/login', { email: 'admin@krikbuzz.live', password: 'admin1234' })).json();
    const pred = await post(base, '/api/matches/demo/ball-predictions', { pick: '4' }, login.token);
    assert.equal(pred.status, 201);
    const dup = await post(base, '/api/matches/demo/ball-predictions', { pick: '6' }, login.token);
    assert.equal(dup.status, 409);
    await post(base, '/api/matches/demo/simulate', { balls: 40 }, admin.token);
    const mine = await (await fetch(`${base}/api/my/ball-predictions`,
      { headers: { Authorization: `Bearer ${login.token}` } })).json();
    assert.equal(mine[0].settled, true);
    assert.ok([0, 5, 10].includes(mine[0].points));
    const { balls } = await (await fetch(`${base}/api/matches/demo/balls`)).json();
    assert.equal(balls.length, 30); // latest 30 by default
    const lb = await (await fetch(`${base}/api/matches/demo/leaderboard`)).json();
    assert.ok('accuracy' in lb[0] && 'correct_predictions' in lb[0]);
    const view = await (await fetch(`${base}/api/matches/demo`)).json();
    assert.ok(Array.isArray(view.current_batsmen) && 'win_probability' in view && 'partnership' in view);
    const ask = await (await post(base, '/api/matches/demo/ask', { question: 'What is the score?' })).json();
    assert.ok(ask.toolsCalled.some(t => t.name === 'get_live_score'));
  } finally { server.close(); }
});
