import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createDemoMatch, bowlBall, oversText, runRate, newInnings, TEAMS } from './simulator.js';
import { BUCKETS, bucketForRuns, scoreBucketPrediction, scoreBallPrediction, outcomeOf } from './scoring.js';
import { aiCommentary, templateCommentary, moderate } from './ai.js';

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
export const store = {
  users: [], predictions: [], ballPredictions: [], chat: [], nextUser: 1, nextChat: 1,
  matches: [createDemoMatch(),
    { id: 'm2', team_a: 'Chennai Super Kings', team_b: 'Mumbai Indians', status: 'upcoming', venue: 'Chepauk, Chennai', starts_at: new Date(Date.now() + 864e5).toISOString(), current_innings: 1, target: null, innings: [newInnings(1, 'India')], balls: [], ballSeq: 0, loop: 1 },
    { id: 'm3', team_a: 'England', team_b: 'New Zealand', status: 'finished', venue: "Lord's, London", starts_at: new Date(Date.now() - 864e5).toISOString(), current_innings: 1, target: 181, innings: [newInnings(1, 'India')], balls: [], ballSeq: 0, loop: 1, result: 'England won by 6 wickets' }],
};
store.matches[1].innings[0].batting_team = 'Chennai Super Kings';
store.matches[1].innings[0].batting = ['Ruturaj Gaikwad','Devon Conway','Shivam Dube','MS Dhoni','Ravindra Jadeja','Moeen Ali','Deepak Chahar','Shardul Thakur','Tushar Deshpande','Matheesha Pathirana','Maheesh Theekshana']
  .map(name => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: '' }));
// Finished match with a real-looking completed scorecard (seed data).
{
  const inn = store.matches[2].innings[0];
  inn.batting_team = 'England'; inn.runs = 181; inn.wickets = 4; inn.balls = 112; inn.extras = 9;
  inn.batting = [
    ['Phil Salt', 42, 26, 6, 1, 'c Williamson b Southee'], ['Jos Buttler', 58, 35, 7, 2, 'b Ferguson'],
    ['Dawid Malan', 31, 24, 3, 1, 'c Phillips b Santner'], ['Harry Brook', 27, 18, 2, 1, 'not out'],
    ['Liam Livingstone', 14, 9, 1, 1, 'not out'], ['Moeen Ali', 0, 0, 0, 0, ''],
    ['Sam Curran', 0, 0, 0, 0, ''], ['Chris Woakes', 0, 0, 0, 0, ''],
    ['Adil Rashid', 0, 0, 0, 0, ''], ['Mark Wood', 0, 0, 0, 0, ''], ['Reece Topley', 0, 0, 0, 0, ''],
  ].map(([name, runs, balls, fours, sixes, dismissal]) =>
    ({ name, runs, balls, fours, sixes, out: !!dismissal && dismissal !== 'not out', dismissal: dismissal === 'not out' ? '' : dismissal }));
  inn.bowling = {
    'Tim Southee': { name: 'Tim Southee', balls: 24, runs: 38, wickets: 1 },
    'Lockie Ferguson': { name: 'Lockie Ferguson', balls: 24, runs: 41, wickets: 1 },
    'Mitchell Santner': { name: 'Mitchell Santner', balls: 24, runs: 33, wickets: 1 },
    'Trent Boult': { name: 'Trent Boult', balls: 22, runs: 36, wickets: 0 },
    'Glenn Phillips': { name: 'Glenn Phillips', balls: 18, runs: 33, wickets: 1 },
  };
  inn.fall_of_wickets = [
    { score: 68, wicket: 1, batsman: 'Phil Salt', over: '7.2' },
    { score: 104, wicket: 2, batsman: 'Dawid Malan', over: '11.4' },
    { score: 141, wicket: 3, batsman: 'Jos Buttler', over: '15.1' },
  ];
  store.matches[2].result = 'England won by 6 wickets (8 balls left)';
}

// Tiny event bus: native WebSocket hub (ws.js) and Socket.IO (index.js)
// both subscribe here, so every transport fans out the same events.
const listeners = new Set();
export function onEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emitEvent(type, data) {
  const msg = { type, ...data };
  for (const fn of listeners) { try { fn(msg); } catch { /* one bad client must not block fan-out */ } }
  return msg;
}

export async function seedDemoUser() {
  if (store.users.find(u => u.email === 'demo@krikbuzz.live')) return;
  store.users.push({ id: store.nextUser++, name: 'Demo Fan', email: 'demo@krikbuzz.live', role: 'fan',
    password_hash: await bcrypt.hash('demo1234', 10), created_at: new Date().toISOString() });
  store.users.push({ id: store.nextUser++, name: 'Admin', email: 'admin@krikbuzz.live', role: 'admin',
    password_hash: await bcrypt.hash('admin1234', 10), created_at: new Date().toISOString() });
  // A few seeded fans so the leaderboard is alive for a first visitor.
  for (const [name, pts] of [['Priya', 120], ['Arun', 95], ['Meera', 80]]) {
    const u = { id: store.nextUser++, name, email: `${name.toLowerCase()}@example.com`, role: 'fan', password_hash: 'x', created_at: new Date().toISOString() };
    store.users.push(u);
    store.predictions.push({ id: `seed-${u.id}`, user_id: u.id, match_id: 'demo', innings: 1, over: 0,
      bucket: '6-10', points: pts, settled: true, loop: 1, created_at: new Date().toISOString() });
  }
  store.chat.push({ id: store.nextChat++, match_id: 'demo', user_id: 3, user_name: 'Priya',
    text: 'What a match this is!', body: 'What a match this is!', flagged: false, flag_reason: null, created_at: new Date().toISOString() });
}

export function nextPredictionTarget(m) {
  const inn = m.innings[m.current_innings - 1];
  const currentOver = Math.floor(inn.balls / 6);
  // An over locks the moment its first ball is bowled. Between overs the
  // upcoming over is still open; mid-over, fans predict the next over.
  const over = inn.balls % 6 === 0 ? currentOver : currentOver + 1;
  if (over > 19) return m.current_innings === 1 ? { innings: 2, over: 0 } : null;
  return { innings: m.current_innings, over };
}

// Partnerships derived from stored balls: runs/balls between wickets.
export function partnershipsFor(m, inn) {
  const balls = m.balls.filter(b => b.innings === inn.number && b.loop === (m.loop || 1));
  if (!balls.length) {
    // Seeded finished match: derive from fall-of-wickets scores.
    const fow = inn.fall_of_wickets || [];
    if (!fow.length) return [];
    const parts = []; let prev = 0;
    fow.forEach((f, idx) => { parts.push({ wicket: idx + 1, runs: f.score - prev, balls: null, batsmen: f.batsman }); prev = f.score; });
    parts.push({ wicket: fow.length + 1, runs: inn.runs - prev, balls: null, batsmen: 'unbroken' });
    return parts;
  }
  const parts = []; let runs = 0, count = 0, pair = new Set();
  for (const b of balls) {
    runs += b.runs; count += 1; pair.add(b.batsman);
    if (b.is_wicket) { parts.push({ wicket: parts.length + 1, runs, balls: count, batsmen: [...pair].join(' & ') }); runs = 0; count = 0; pair = new Set(); }
  }
  if (count) parts.push({ wicket: parts.length + 1, runs, balls: count, batsmen: [...pair].join(' & ') + ' *' });
  return parts;
}

export function matchView(m) {
  const inn = m.innings[m.current_innings - 1];
  const ballsLeft = 120 - inn.balls;
  const scoreboard = { batting_team: inn.batting_team, runs: inn.runs, wickets: inn.wickets,
    legal_balls: inn.balls, overs: oversText(inn.balls), run_rate: runRate(inn.runs, inn.balls),
    target: m.target,
    required_run_rate: (m.current_innings === 2 && m.target && ballsLeft > 0) ? +(((m.target - inn.runs) / ballsLeft) * 6).toFixed(2) : null };
  const notOut = inn.batting.filter((b, i) => !b.out && (b.balls > 0 || i <= inn.wickets + 1)).slice(-2)
    .map(b => ({ ...b, strike_rate: b.balls ? +(b.runs / b.balls * 100).toFixed(1) : 0 }));
  const lastBall = m.balls[m.balls.length - 1];
  const bowlerStats = lastBall ? inn.bowling[lastBall.bowler] : null;
  const current_bowler = bowlerStats ? { ...bowlerStats, overs: oversText(bowlerStats.balls),
    economy: bowlerStats.balls ? +(bowlerStats.runs / (bowlerStats.balls / 6)).toFixed(2) : 0 } : null;
  let partnership_runs = 0, partnership_balls = 0;
  for (let i = m.balls.length - 1; i >= 0; i--) { const b = m.balls[i];
    if (b.loop !== (m.loop || 1) || b.innings !== m.current_innings) break;
    partnership_runs += b.runs; partnership_balls += 1; if (b.is_wicket) break; }
  // Simple transparent win-probability estimate (bonus feature).
  let win_probability = 50;
  if (m.current_innings === 2 && m.target) {
    const need = m.target - inn.runs, ballsLeft2 = Math.max(1, 120 - inn.balls);
    win_probability = need <= 0 ? 100 : Math.max(2, Math.min(98,
      Math.round(50 + (scoreboard.run_rate - (need / ballsLeft2 * 6)) * 12 + (10 - inn.wickets) * 2)));
  } else if (inn.balls > 0) {
    win_probability = Math.max(5, Math.min(95, Math.round(35 + scoreboard.run_rate * 4 - inn.wickets * 3)));
  }
  return { id: m.id, team_a: m.team_a, team_b: m.team_b, teams: [m.team_a, m.team_b], status: m.status,
    venue: m.venue, starts_at: m.starts_at, current_innings: m.current_innings, innings: m.current_innings,
    current_over: Math.floor(inn.balls / 6), target: m.target, result: m.result || null,
    score: `${inn.runs}/${inn.wickets}`, runs: inn.runs, wickets: inn.wickets,
    overs: oversText(inn.balls), legal_balls: inn.balls, run_rate: scoreboard.run_rate,
    batting_team: inn.batting_team, bowling_team: inn.batting_team === m.team_a ? m.team_b : m.team_a,
    current_batsmen: notOut, current_bowler, partnership: { runs: partnership_runs, balls: partnership_balls },
    win_probability, required_run_rate: scoreboard.required_run_rate, scoreboard,
    last_seq: m.ballSeq || 0, seq: m.ballSeq || 0, next_prediction: nextPredictionTarget(m),
    innings_summaries: m.innings_summaries || [],
    last12: m.balls.slice(-12).map(b => b.is_wicket ? 'W' : String(b.runs)),
    innings_detail: m.innings.map(i => ({ number: i.number, batting_team: i.batting_team, runs: i.runs, wickets: i.wickets,
      overs: oversText(i.balls), legal_balls: i.balls, extras: i.extras, batting: i.batting,
      bowling: Object.values(i.bowling).map(b => ({ ...b, overs: oversText(b.balls) })),
      fall_of_wickets: i.fall_of_wickets,
      partnerships: partnershipsFor(m, i) })) };
}
// Back-compat: older client read match.innings as the detail array.
const withInnings = (m) => { const v = matchView(m); return { ...v, innings: v.innings_detail, current_innings: v.current_innings }; };

// G2: AI-style innings summary, computed only from stored innings data
// (same grounding rule as Ask: numbers come from the store, never invented).
export function inningsSummary(m, inn, loop) {
  const balls = m.balls.filter(b => b.loop === loop && b.innings === inn.number);
  const top = [...inn.batting].filter(b => b.balls > 0).sort((a, b) => b.runs - a.runs)[0];
  const bestBowler = Object.values(inn.bowling).filter(b => b.balls > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const fours = balls.filter(b => b.runs === 4).length;
  const sixes = balls.filter(b => b.runs === 6).length;
  const byOver = {};
  for (const b of balls) byOver[b.over] = (byOver[b.over] || 0) + b.runs;
  const bigOver = Object.entries(byOver).sort((a, b) => b[1] - a[1])[0];
  const highlights = [
    top ? `${top.name} top-scored with ${top.runs} off ${top.balls} balls` : 'No batter faced a ball',
    bestBowler ? `${bestBowler.name} was the pick of the bowlers: ${bestBowler.wickets}/${bestBowler.runs}` : 'No bowling figures recorded',
    bigOver ? `Biggest over was over ${Number(bigOver[0]) + 1} with ${bigOver[1]} runs; ${fours} fours and ${sixes} sixes in the innings` : `${fours} fours and ${sixes} sixes in the innings`,
  ];
  return { innings: inn.number, loop, batting_team: inn.batting_team,
    score: `${inn.runs}/${inn.wickets}`, overs: oversText(inn.balls),
    summary: `${inn.batting_team} finished on ${inn.runs}/${inn.wickets} in ${oversText(inn.balls)} overs. ${highlights.join('. ')}.`,
    highlights, created_at: new Date().toISOString() };
}

export function leaderboard(matchId = null, limit = 20) {
  const totals = new Map(), stats = new Map();
  for (const p of store.predictions) {
    if (!p.settled || (matchId && p.match_id !== matchId)) continue;
    totals.set(p.user_id, (totals.get(p.user_id) || 0) + (p.points || 0));
    const st = stats.get(p.user_id) || { correct: 0, total: 0 };
    st.total += 1; if (p.points === 10) st.correct += 1; stats.set(p.user_id, st);
  }
  return store.users.map(u => { const st = stats.get(u.id) || { correct: 0, total: 0 };
    return { user_id: u.id, id: u.id, name: u.name, username: u.name, points: totals.get(u.id) || 0,
      correct_predictions: st.correct, total_predictions: st.total,
      accuracy: st.total ? +(st.correct / st.total * 100).toFixed(1) : 0 }; })
    .sort((a, b) => b.points - a.points).slice(0, limit)
    .map((u, i) => ({ ...u, rank: i + 1 }));
}

// ---- Ask-the-match tools: answers are computed only from stored data ----
export const tools = {
  get_live_score(matchId) { const m = store.matches.find(x => x.id === matchId) || store.matches[0]; const v = matchView(m);
    return { matchId: m.id, batting_team: v.batting_team, score: v.score, overs: v.overs, run_rate: v.run_rate, target: v.target, required_run_rate: v.required_run_rate, innings: v.current_innings }; },
  get_recent_balls(matchId, count = 6) { const m = store.matches.find(x => x.id === matchId) || store.matches[0];
    return m.balls.slice(-count).map(b => ({ seq: b.seq, over: `${b.over_number}.${b.ball_number}`, batsman: b.batsman, bowler: b.bowler, outcome: outcomeOf(b), commentary: b.commentary })); },
  get_player_stats(matchId, playerName) { const m = store.matches.find(x => x.id === matchId) || store.matches[0];
    for (const inn of m.innings) { const bat = inn.batting.find(b => b.name.toLowerCase().includes(String(playerName).toLowerCase()));
      const bowl = Object.values(inn.bowling).find(b => b.name.toLowerCase().includes(String(playerName).toLowerCase()));
      if (bat || bowl) return { player: (bat || bowl).name, runs: bat?.runs ?? 0, balls: bat?.balls ?? 0, wickets: bowl?.wickets ?? 0 }; }
    return null; },
  get_leaderboard(limit = 5, matchId = 'demo') { return leaderboard(matchId, limit); },
  get_top_scorer(matchId) { const m = store.matches.find(x => x.id === matchId) || store.matches[0];
    const all = m.innings.flatMap(i => i.batting).filter(b => b.balls > 0);
    if (!all.length) return null;
    const top = [...all].sort((a, b) => b.runs - a.runs)[0];
    return { player: top.name, runs: top.runs, balls: top.balls }; },
  get_top_bowler(matchId) { const m = store.matches.find(x => x.id === matchId) || store.matches[0];
    const all = m.innings.flatMap(i => Object.values(i.bowling)).filter(b => b.balls > 0);
    if (!all.length) return null;
    const top = [...all].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    return { player: top.name, wickets: top.wickets, runs: top.runs, overs: oversText(top.balls) }; },
};

const REFUSAL = "I can't answer that from the stored match data I have.";
function answerQuestion(matchId, question) {
  const m = store.matches.find(x => x.id === matchId);
  if (!m) return { answer: REFUSAL, toolsCalled: [] };
  const q = String(question || '').toLowerCase();
  const toolsCalled = [];
  const call = (name, args) => { toolsCalled.push({ name, args }); return tools[name](...Object.values(args)); };
  if (!q.trim()) return { answer: REFUSAL, toolsCalled };
  if (/top scorer|highest scorer|most runs|scored the most/.test(q)) {
    const t = call('get_top_scorer', { matchId });
    return { answer: t ? `Top scorer is ${t.player} with ${t.runs} runs off ${t.balls} balls.` : 'No batter has faced a ball yet, so there is no top scorer in the stored data.', toolsCalled };
  }
  if (/top bowler|best bowler|most wickets|wicket.?taker/.test(q)) {
    const t = call('get_top_bowler', { matchId });
    return { answer: t ? `Best bowler so far is ${t.player} with ${t.wickets} wickets for ${t.runs} runs in ${t.overs} overs.` : 'No bowler has bowled yet in the stored data.', toolsCalled };
  }
  if (/summary|summarise|summarize|highlights/.test(q)) {
    const sum = (m.innings_summaries || []).slice(-1)[0];
    return { answer: sum ? sum.summary : 'No innings has finished yet, so there is no innings summary in the stored data.', toolsCalled };
  }
  if (/leaderboard|top predictor|points table|who.*leading.*predict/.test(q)) {
    const lb = call('get_leaderboard', { limit: 5, matchId });
    return { answer: `Top predictors: ${lb.map((u, i) => `${i + 1}. ${u.name} (${u.points} pts)`).join(', ')}.`, toolsCalled };
  }
  if (/recent|last (ball|over)|previous ball/.test(q)) {
    const balls = call('get_recent_balls', { matchId, count: 6 });
    return { answer: balls.length ? `Last balls: ${balls.map(b => `${b.over} ${b.outcome}`).join(', ')}.` : 'No balls have been bowled yet.', toolsCalled };
  }
  // Named player: only if the name exists in this match's stored data.
  const roster = [...(TEAMS[m.team_a] || []), ...(TEAMS[m.team_b] || [])];
  const named = roster.find(n => q.includes(n.toLowerCase()) || q.includes(n.split(' ').pop().toLowerCase()));
  if (named && /runs|wickets|stats|score|how many|performance/.test(q)) {
    const st = call('get_player_stats', { matchId, playerName: named });
    return { answer: st ? `${st.player}: ${st.runs} runs off ${st.balls} balls, ${st.wickets} wickets in this match.` : REFUSAL, toolsCalled };
  }
  if (/score|winning|who is ahead|run rate|required|target|chase|overs|wickets left|result/.test(q)) {
    const s = call('get_live_score', { matchId });
    if (m.status === 'finished' && m.result) return { answer: m.result, toolsCalled };
    if (m.status === 'upcoming') return { answer: `${m.team_a} vs ${m.team_b} has not started yet.`, toolsCalled };
    let answer = `${s.batting_team} are ${s.score} in ${s.overs} overs (run rate ${s.run_rate}) in innings ${s.innings}.`;
    if (s.target) answer += ` Target is ${s.target}, required run rate ${s.required_run_rate}.`;
    else answer += ' No target yet, so the stored data cannot say who is winning.';
    return { answer, toolsCalled };
  }
  return { answer: REFUSAL, toolsCalled };
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = (/^Bearer\s+/i.test(header) ? header.replace(/^Bearer\s+/i, '') : '') ||
    (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('token='))?.slice(6);
  try {
    const payload = jwt.verify(token, SECRET);
    const user = store.users.find(u => u.id === payload.id);
    if (!user) return res.status(401).json({ error: 'Login required' });
    req.user = publicUser(user); // role always from server store, never the token alone
    next();
  } catch { res.status(401).json({ error: 'Login required' }); }
}
function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
}
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role || 'fan' });
const findMatch = (req, res) => {
  const m = store.matches.find(x => x.id === req.params.id);
  if (!m) res.status(404).json({ error: 'Match not found' });
  return m;
};

export function createApp() {
  const app = express();
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json());

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/api/matches', (req, res) => res.json(store.matches.map(withInnings)));
  app.get('/api/matches/:id', (req, res) => { const m = findMatch(req, res); if (m) res.json(withInnings(m)); });
  app.get('/api/matches/:id/balls', (req, res) => {
    const m = findMatch(req, res); if (!m) return;
    if (req.query.since !== undefined) {
      const since = Number(req.query.since) || 0;
      return res.json({ balls: m.balls.filter(b => b.seq > since) }); // ascending seq
    }
    if (req.query.limit !== undefined || req.query.before !== undefined) {
      const limit = Math.min(+req.query.limit || 30, 100);
      let balls = [...m.balls].reverse();
      if (req.query.before) balls = balls.filter(b => b.seq < +req.query.before);
      return res.json(balls.slice(0, limit)); // legacy shape
    }
    res.json({ balls: m.balls.slice(-30) }); // latest 30; older via ?limit=&before=<seq>
  });

  async function handleAuth(req, res, isSignup) {
    const { name, email, password } = req.body || {};
    if (!email || !password || (isSignup && !name))
      return res.status(400).json({ error: isSignup ? 'Name, email and password required' : 'Email and password required' });
    let user = store.users.find(u => u.email === String(email).toLowerCase());
    if (isSignup) {
      if (user) return res.status(409).json({ error: 'Email already registered' });
      // Role is server-assigned: signup can never create an admin.
      user = { id: store.nextUser++, name, email: String(email).toLowerCase(), role: 'fan',
        password_hash: await bcrypt.hash(String(password), 10), created_at: new Date().toISOString() };
      store.users.push(user);
    } else if (!user || !(await bcrypt.compare(String(password), user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const token = jwt.sign(publicUser(user), SECRET, { expiresIn: '7d' });
    res.cookie('token', token, { httpOnly: true, sameSite: 'lax' });
    res.json({ token, user: publicUser(user) });
  }
  app.post('/api/auth/signup', (req, res) => handleAuth(req, res, true));
  app.post('/api/auth/login', (req, res) => handleAuth(req, res, false));

  app.post('/api/matches/:id/predictions', auth, (req, res) => {
    const m = findMatch(req, res); if (!m) return;
    const { innings, over, bucket } = req.body || {};
    if (!BUCKETS.includes(bucket))
      return res.status(400).json({ error: 'bucket must be "0-5", "6-10" or "11+"' });
    if (!Number.isInteger(innings) || ![1, 2].includes(innings) ||
        !Number.isInteger(over) || over < 0 || over > 19)
      return res.status(400).json({ error: 'innings must be 1 or 2 and over must be 0-19' });
    if (m.status !== 'live') return res.status(409).json({ error: 'Match is not live' });
    const inn = m.innings[m.current_innings - 1];
    const currentOver = Math.floor(inn.balls / 6);
    const locked = innings < m.current_innings ||
      (innings === m.current_innings && (over < currentOver || (over === currentOver && inn.balls % 6 !== 0)));
    if (locked) return res.status(409).json({ error: 'Prediction locked: that over has already started' });
    const duplicate = store.predictions.some(p => p.user_id === req.user.id && p.match_id === m.id &&
      p.loop === (m.loop || 1) && p.innings === innings && p.over === over);
    if (duplicate) return res.status(409).json({ error: 'One prediction per fan per over' });
    const pred = { id: `p${Date.now()}-${req.user.id}`, user_id: req.user.id, match_id: m.id,
      innings, over, bucket, points: null, settled: false, loop: m.loop || 1,
      created_at: new Date().toISOString() };
    store.predictions.push(pred);
    res.status(201).json(pred);
  });
  app.get('/api/my/predictions', auth, (req, res) =>
    res.json(store.predictions.filter(p => p.user_id === req.user.id).slice(-50).reverse()));
  // Extra next-ball game; the contract bucket prediction above is unchanged.
  app.post('/api/matches/:id/ball-predictions', auth, (req, res) => {
    const m = findMatch(req, res); if (!m) return;
    const pick = String(req.body?.pick ?? '').toUpperCase();
    if (!['0','1','2','3','4','6','W'].includes(pick))
      return res.status(400).json({ error: 'pick must be 0, 1, 2, 3, 4, 6 or W' });
    if (m.status !== 'live') return res.status(409).json({ error: 'Match is not live' });
    const forSeq = (m.ballSeq || 0) + 1;
    if (store.ballPredictions.some(p => p.user_id === req.user.id && p.match_id === m.id && p.for_seq === forSeq))
      return res.status(409).json({ error: 'One prediction per fan per delivery' });
    const pred = { id: `bp${Date.now()}-${req.user.id}`, user_id: req.user.id, match_id: m.id,
      for_seq: forSeq, pick, actual: null, points: null, settled: false, created_at: new Date().toISOString() };
    store.ballPredictions.push(pred);
    res.status(201).json(pred);
  });
  app.get('/api/my/ball-predictions', auth, (req, res) =>
    res.json(store.ballPredictions.filter(p => p.user_id === req.user.id).slice(-50).reverse()));
  app.get('/api/matches/:id/leaderboard', (req, res) => {
    const m = findMatch(req, res); if (m) res.json(leaderboard(m.id));
  });
  app.get('/api/leaderboard', (req, res) => res.json(leaderboard()));

  const chatTimes = new Map(); // userId -> timestamps of accepted messages
  app.post('/api/matches/:id/chat', auth, (req, res) => {
    const m = findMatch(req, res); if (!m) return;
    const text = String(req.body?.text ?? req.body?.body ?? '').trim();
    if (!text) return res.status(400).json({ error: 'Message required' });
    const now = Date.now();
    const recent = (chatTimes.get(req.user.id) || []).filter(t => now - t < 10000);
    if (recent.length >= 5)
      return res.status(429).json({ error: 'Rate limit: 5 messages per 10 seconds' });
    const mod = moderate(text);
    if (mod.flagged) {
      store.chat.push({ id: store.nextChat++, match_id: m.id, user_id: req.user.id, user_name: req.user.name,
        text: '[blocked]', body: '[blocked]', flagged: true, flag_reason: mod.flag_reason, created_at: new Date().toISOString() });
      return res.status(422).json({ error: mod.flag_reason, reason: mod.flag_reason });
    }
    recent.push(now); chatTimes.set(req.user.id, recent);
    const msg = { id: store.nextChat++, match_id: m.id, user_id: req.user.id, user_name: req.user.name,
      text, body: text, flagged: false, flag_reason: null, created_at: new Date().toISOString() };
    store.chat.push(msg);
    emitEvent('chat', { matchId: m.id, message: msg });
    res.status(201).json(msg);
  });
  app.get('/api/matches/:id/chat', (req, res) => {
    const m = findMatch(req, res); if (!m) return;
    res.json(store.chat.filter(c => c.match_id === m.id && !c.flagged).slice(-50));
  });

  // M6 cost guard: per-IP rate limit + answer cache keyed by ball seq, so
  // repeated questions about the same state never re-run the AI path.
  const askCache = new Map(); const askTimes = new Map();
  const ask = (matchId, req, res) => {
    const question = req.body?.question ?? '';
    if (!String(question).trim()) return res.status(400).json({ error: 'question required' });
    const ip = req.ip || 'unknown'; const now = Date.now();
    const recent = (askTimes.get(ip) || []).filter(t => now - t < 60000);
    if (recent.length >= 30) return res.status(429).json({ error: 'Rate limit: 30 questions per minute' });
    recent.push(now); askTimes.set(ip, recent);
    const m = store.matches.find(x => x.id === matchId);
    const key = `${matchId}:${m ? m.ballSeq : 0}:${String(question).trim().toLowerCase()}`;
    if (askCache.has(key)) return res.json(askCache.get(key));
    const answer = answerQuestion(matchId, question);
    if (askCache.size > 200) askCache.clear();
    askCache.set(key, answer);
    res.json(answer);
  };
  app.post('/api/matches/:id/ask', (req, res) => { const m = findMatch(req, res); if (m) ask(m.id, req, res); });
  app.post('/api/ask', (req, res) => ask(req.body?.matchId || 'demo', req, res)); // legacy

  app.post('/api/matches/:id/simulate', auth, requireAdmin, (req, res) => {
    const m = findMatch(req, res); if (!m) return;
    if (m.id !== 'demo' || m.status !== 'live')
      return res.status(409).json({ error: 'Only the live demo match can be simulated' });
    const count = req.body?.balls ?? req.body?.count ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 300)
      return res.status(400).json({ error: 'balls must be an integer 1-300' });
    const balls = [];
    for (let i = 0; i < count; i++) balls.push(bowlAndBroadcast(m));
    res.json({ ok: true, simulated: balls.length, last_seq: m.ballSeq, balls });
  });

  return app;
}

function settlePrediction(p, overRuns, note) {
  p.points = scoreBucketPrediction(p.bucket, overRuns);
  p.actual_bucket = bucketForRuns(overRuns);
  p.over_runs = overRuns;
  p.settled = true;
  if (note) p.note = note;
}
function overRuns(m, loop, innings, over) {
  return m.balls.filter(b => b.loop === loop && b.innings === innings && b.over === over)
    .reduce((sum, b) => sum + b.runs, 0);
}

// Bowl one ball, fan it out immediately, settle predictions, and generate
// AI commentary without ever blocking the live feed.
export function bowlAndBroadcast(m) {
  const loopBefore = m.loop || 1;
  const inningsBefore = m.current_innings;
  const innBefore = m.innings[m.current_innings - 1];
  const ball = bowlBall(m);
  ball.commentary = templateCommentary(ball); // instant one-liner on the feed
  const loopAfter = m.loop || 1;
  const inningsEnded = loopAfter !== loopBefore || m.current_innings !== inningsBefore;

  let settledAny = false;
  for (const p of store.predictions) {
    if (p.settled || p.match_id !== m.id) continue;
    if (p.loop === ball.loop && p.innings === ball.innings && p.over === ball.over && ball.ball_number === 6) {
      settlePrediction(p, overRuns(m, p.loop, p.innings, p.over)); settledAny = true;
    } else if (inningsEnded && p.loop === loopBefore &&
        (loopAfter !== loopBefore || p.innings === inningsBefore) &&
        !(p.loop === ball.loop && p.innings === ball.innings && p.over === ball.over && ball.ball_number === 6)) {
      // Innings/match ended before the predicted over completed: score the
      // partial over if it started, otherwise the over never happened (0).
      const started = m.balls.some(b => b.loop === p.loop && b.innings === p.innings && b.over === p.over);
      if (started) settlePrediction(p, overRuns(m, p.loop, p.innings, p.over), 'Innings ended during this over');
      else { p.points = 0; p.settled = true; p.note = 'Over never happened'; }
      settledAny = true;
    }
  }

  const ballResults = [];
  for (const p of store.ballPredictions) {
    if (!p.settled && p.match_id === m.id && p.for_seq === ball.seq) {
      p.actual = outcomeOf(ball); p.points = scoreBallPrediction(p.pick, p.actual); p.settled = true;
      ballResults.push(p);
    }
  }
  if (inningsEnded) {
    const summary = inningsSummary(m, innBefore, loopBefore);
    m.innings_summaries = [...(m.innings_summaries || []), summary].slice(-4);
    emitEvent('innings_summary', { matchId: m.id, summary });
  }
  emitEvent('ball', { matchId: m.id, seq: ball.seq, ball, match: withInnings(m) });
  if (ballResults.length) emitEvent('prediction_result', { matchId: m.id, seq: ball.seq, results: ballResults });
  emitEvent('matches', { matches: store.matches.map(withInnings) });
  if (settledAny) emitEvent('leaderboard', { matchId: m.id, leaderboard: leaderboard(m.id) });

  // Upgrade commentary with the LLM in the background; feed already sent.
  aiCommentary(ball).then(text => {
    if (text && text !== ball.commentary) {
      ball.commentary = text;
      emitEvent('commentary', { matchId: m.id, seq: ball.seq, ball });
    }
  }).catch(() => { /* template already on the feed */ });
  return ball;
}

// One simulator tick for the always-live demo match.
export function tick() {
  return bowlAndBroadcast(store.matches[0]);
}
