import { useCallback, useEffect, useRef, useState } from 'react';

const api = (path, opts = {}) => fetch(path, { headers: { 'Content-Type': 'application/json',
  ...(localStorage.token ? { Authorization: `Bearer ${localStorage.token}` } : {}) }, ...opts }).then(async r => {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
});
const BUCKETS = ['0-5', '6-10', '11+'];
const BALL_PICKS = ['0', '1', '2', '3', '4', '6', 'W'];
const TABS = ['Live', 'Scorecard', 'Commentary', 'Chat', 'Predictions'];

/* ---------- small reusable components ---------- */
const BallIndicator = ({ value }) => (
  <span className={`ball-dot ${value === 'W' ? 'w' : value === '4' ? 'four' : value === '6' ? 'six' : ''}`}>{value}</span>);
const LoadingSkeleton = () => (
  <div className="skeleton-wrap" aria-busy="true" aria-label="Loading live match">
    <div className="skeleton tall" /><div className="skeleton" /><div className="skeleton" /><div className="skeleton short" />
  </div>);
const EmptyState = ({ children }) => <div className="empty" role="status">{children}</div>;
const ErrorState = ({ message, onRetry }) => (
  <div className="empty error-box" role="alert"><p>{message}</p>
    {onRetry && <button onClick={onRetry}>Retry</button>}</div>);
const Toast = ({ toast }) => toast
  ? <div className={`toast ${toast.kind || ''}`} role="status" aria-live="polite">{toast.text}</div> : null;

function Navbar({ tab, setTab, user, setUser, presence }) {
  const go = (t) => { setTab(t); document.getElementById('match-room')?.scrollIntoView({ behavior: 'smooth' }); };
  return (
    <header className="navbar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">🏏</span>
        <div><strong>Krikbuzz Live</strong><small>Live cricket match centre</small></div></div>
      <nav className="nav-links" aria-label="Main">
        <button onClick={() => go('Live')}>Live Matches</button>
        <button onClick={() => go('Predictions')}>Predictions</button>
        <button onClick={() => go('Predictions')}>Leaderboard</button>
        <button onClick={() => go('Chat')}>AI Assistant</button>
      </nav>
      <div className="nav-right">
        <span className="presence" title="Fans in the demo room">● {presence} watching</span>
        <Auth user={user} setUser={setUser} />
      </div>
      <nav className="mobile-nav" aria-label="Mobile">
        {[['Live', 'Home'], ['Scorecard', 'Matches'], ['Predictions', 'Predict'], ['Chat', 'Chat']].map(([t, label]) => (
          <button key={label} className={tab === t ? 'active' : ''} onClick={() => go(t)}>{label}</button>))}
      </nav>
    </header>);
}

function MatchCard({ m }) {
  return (
    <article className="match-card">
      <div className="match-card-top">
        <span className={`badge ${m.status}`}>{m.status === 'live' && <span className="live-dot" />}{m.status.toUpperCase()}</span>
        <small>{m.venue}</small>
      </div>
      <strong className="teams">{m.team_a} <span className="vs">vs</span> {m.team_b}</strong>
      {m.status === 'upcoming'
        ? <span className="muted">Starts {new Date(m.starts_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
        : <span className="match-score">{m.batting_team} {m.score} <small>({m.overs} ov · RR {m.run_rate})</small></span>}
      {m.result && <small className="gold">{m.result}</small>}
    </article>);
}

function LiveScoreboard({ match, presence, flash, user }) {
  const chasing = match.current_innings === 2 && match.target;
  return (
    <section className="scoreboard" aria-live="polite" aria-label="Live scoreboard">
      {flash && <div className="flash" aria-hidden="true">{flash}</div>}
      <div className="sb-head">
        <span className="badge live"><span className="live-dot" />LIVE · Innings {match.current_innings}</span>
        <small>{match.venue} · 👥 {presence} fans</small>
      </div>
      <h2>{match.batting_team} <span className="sb-score">{match.score}</span></h2>
      <p className="sb-sub">{match.overs} overs · Run rate <b>{match.run_rate}</b>
        {chasing && <> · Target <b>{match.target}</b> · Req RR <b>{match.required_run_rate}</b></>}</p>
      <div className="sb-grid">
        <div><small>Batting</small>
          {match.current_batsmen?.length
            ? match.current_batsmen.map(b => <div key={b.name}>{b.name} <b>{b.runs}</b> ({b.balls}) · SR {b.strike_rate}</div>)
            : <div className="muted">—</div>}
          {match.partnership && <small className="muted">Partnership {match.partnership.runs} ({match.partnership.balls})</small>}
        </div>
        <div><small>Bowling</small>
          {match.current_bowler
            ? <div>{match.current_bowler.name}<br /><b>{match.current_bowler.wickets}/{match.current_bowler.runs}</b> ({match.current_bowler.overs} ov · Econ {match.current_bowler.economy})</div>
            : <div className="muted">—</div>}
        </div>
        <div><small>Last 12 balls</small>
          <div className="last12" aria-label="Last 12 balls">{match.last12.map((b, i) => <BallIndicator key={i} value={b} />)}</div>
        </div>
      </div>
      {typeof match.win_probability === 'number' && (
        <div className="winprob" aria-label={`Win probability ${match.batting_team} ${match.win_probability} percent`}>
          <div className="winprob-labels"><span>{match.batting_team} {match.win_probability}%</span>
            <span>{match.bowling_team} {100 - match.win_probability}%</span></div>
          <div className="winprob-bar"><div style={{ width: `${match.win_probability}%` }} /></div>
        </div>)}
      {user?.role === 'admin' && <SimulateButton />}
    </section>);
}

export default function App() {
  const [matches, setMatches] = useState([]);
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [tab, setTab] = useState('Live');
  const [user, setUser] = useState(() => JSON.parse(localStorage.user || 'null'));
  const [chat, setChat] = useState([]);
  const [board, setBoard] = useState([]);
  const [presence, setPresence] = useState(0);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [toast, setToast] = useState(null);
  const lastSeq = useRef(0);
  const showToast = useCallback((text, kind) => {
    setToast({ text, kind }); setTimeout(() => setToast(null), 3200);
  }, []);

  const load = useCallback(() => {
    setError('');
    api('/api/matches').then(setMatches).catch(e => setError(e.message));
    api('/api/matches/demo').then(setMatch).catch(e => setError(e.message));
    api('/api/matches/demo/chat').then(setChat).catch(() => {});
    api('/api/matches/demo/leaderboard').then(setBoard).catch(() => {});
  }, []);

  useEffect(() => {
    let closed = false, ws, retry;
    load();
    // Latest 30 balls first, then live over /ws with seq replay on reconnect.
    api('/api/matches/demo/balls').then(({ balls: latest }) => {
      lastSeq.current = latest.length ? latest[latest.length - 1].seq : 0;
      setBalls([...latest].reverse());
    }).catch(() => {}).finally(connect);

    function connect() {
      if (closed) return;
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${location.host}/ws?matchId=demo&since=${lastSeq.current}`);
      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ball') {
          const ball = msg.ball;
          if (ball.seq <= lastSeq.current) return; // dedupe replay vs live
          lastSeq.current = ball.seq;
          if (msg.match) setMatch(msg.match);
          setBalls(prev => [ball, ...prev.filter(b => b.seq !== ball.seq)].slice(0, 60));
          if (ball.is_wicket || ball.runs >= 4) {
            setFlash(ball.is_wicket ? 'WICKET!' : ball.runs === 6 ? 'SIX!' : 'FOUR!');
            setTimeout(() => setFlash(''), 1800);
          }
        } else if (msg.type === 'commentary') {
          setBalls(prev => prev.map(b => b.seq === msg.seq ? msg.ball : b));
        } else if (msg.type === 'chat') {
          setChat(prev => prev.some(c => c.id === msg.message.id) ? prev : [...prev.slice(-49), msg.message]);
        } else if (msg.type === 'leaderboard') setBoard(msg.leaderboard);
        else if (msg.type === 'presence') setPresence(msg.count);
        else if (msg.type === 'matches') setMatches(msg.matches);
      };
      ws.onclose = () => { if (!closed) retry = setTimeout(connect, 1000); };
    }
    return () => { closed = true; clearTimeout(retry); ws?.close(); };
  }, [load]);

  if (!match) return (
    <main className="wrap"><Navbar tab={tab} setTab={setTab} user={user} setUser={setUser} presence={presence} />
      {error ? <ErrorState message={`${error}. Is the server running?`} onRetry={load} /> : <LoadingSkeleton />}</main>);

  const groups = [['live', '🔴 Live'], ['upcoming', '📅 Upcoming'], ['finished', '✅ Finished']];
  return (
    <main className="wrap">
      <Navbar tab={tab} setTab={setTab} user={user} setUser={setUser} presence={presence} />
      <div className="layout">
        <div className="main-col" id="match-room">
          <LiveScoreboard match={match} presence={presence} flash={flash} user={user} />
          <nav className="tabs" role="tablist" aria-label="Match sections">
            {TABS.map(t => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''}
                onClick={() => setTab(t)}>{t}</button>))}
          </nav>
          <div className="panel" role="tabpanel">
            {tab === 'Live' && <BallFeed balls={balls} setBalls={setBalls} />}
            {tab === 'Commentary' && <BallFeed balls={balls} setBalls={setBalls} />}
            {tab === 'Scorecard' && <Scorecard match={match} />}
            {tab === 'Chat' && <><ChatPanel chat={chat} setChat={setChat} user={user} presence={presence} /><AIChatPanel /></>}
            {tab === 'Predictions' && <Predictions user={user} board={board} match={match} showToast={showToast} />}
          </div>
        </div>
        <aside className="side-col" aria-label="All matches">
          {groups.map(([status, label]) => {
            const list = matches.filter(m => m.status === status);
            return (
              <section key={status} className="match-group">
                <h3>{label}</h3>
                {list.length ? list.map(m => <MatchCard key={m.id} m={m} />)
                  : <EmptyState>No {status} matches right now.</EmptyState>}
              </section>);
          })}
          <section className="match-group">
            <h3>🏆 Top predictors</h3>
            <LeaderboardTable board={board.slice(0, 5)} compact />
          </section>
        </aside>
      </div>
      <footer className="footer">Demo match is simulated ball-by-ball on the server and loops forever.
        Predictions are free points only — no money, no betting.</footer>
      <Toast toast={toast} />
    </main>);
}

function SimulateButton() {
  const [msg, setMsg] = useState('');
  async function go() {
    try { const d = await api('/api/matches/demo/simulate', { method: 'POST', body: JSON.stringify({ balls: 6 }) });
      setMsg(`Simulated ${d.simulated} balls`); } catch (e) { setMsg(e.message); }
  }
  return <div className="row"><button className="ghost" onClick={go}>Admin: simulate an over</button>{msg && <span>{msg}</span>}</div>;
}

function CommentaryCard({ b }) {
  return (
    <article className="ball">
      <span className="ball-over">{b.over_number}.{b.ball_number}</span>
      <BallIndicator value={b.is_wicket ? 'W' : String(b.runs)} />
      <div><div className="ball-head">{b.bowler} to {b.batsman} · <b>{b.score_after}</b></div>
        <p>{b.commentary || '…'}</p></div>
    </article>);
}

function BallFeed({ balls, setBalls }) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  async function older() {
    setLoading(true);
    const before = balls[balls.length - 1]?.seq;
    const more = await api(`/api/matches/demo/balls?limit=30&before=${before}`).catch(() => []);
    if (!more.length) setDone(true);
    setBalls(prev => [...prev, ...more.filter(x => !prev.some(p => p.seq === x.seq))]);
    setLoading(false);
  }
  if (!balls.length) return <EmptyState>Waiting for the first ball… the demo bowls every 3 seconds.</EmptyState>;
  return (
    <section aria-label="Ball by ball feed" aria-live="polite">
      {balls.map(b => <CommentaryCard key={b.seq} b={b} />)}
      {!done && <button className="ghost wide" onClick={older} disabled={loading}>
        {loading ? 'Loading…' : 'Load older balls'}</button>}
    </section>);
}

function Scorecard({ match }) {
  const innings = match.innings_detail || match.innings || [];
  if (!innings.length) return <EmptyState>No scorecard yet.</EmptyState>;
  return (
    <section aria-label="Scorecard">{innings.map(inn => (
      <div key={inn.number} className="innings">
        <h3>{inn.batting_team} — {inn.runs}/{inn.wickets} <small>({inn.overs} ov)</small></h3>
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead>
          <tbody>{inn.batting.map(b => (
            <tr key={b.name} className={b.out ? 'out' : ''}>
              <td>{b.name}{b.out ? ` (${b.dismissal})` : b.balls ? ' *' : ''}</td>
              <td>{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td>
              <td>{b.balls ? (b.runs / b.balls * 100).toFixed(1) : '—'}</td></tr>))}</tbody>
        </table></div>
        <p className="muted">Extras: {inn.extras}</p>
        <div className="table-scroll"><table>
          <thead><tr><th scope="col">Bowler</th><th scope="col">Ov</th><th scope="col">R</th><th scope="col">W</th><th scope="col">Econ</th></tr></thead>
          <tbody>{inn.bowling.map(b => (
            <tr key={b.name}><td>{b.name}</td><td>{b.overs}</td><td>{b.runs}</td><td>{b.wickets}</td>
              <td>{b.balls ? (b.runs / (b.balls / 6)).toFixed(2) : '—'}</td></tr>))}</tbody>
        </table></div>
        {inn.fall_of_wickets.length > 0 &&
          <p className="muted">Fall of wickets: {inn.fall_of_wickets.map(f => `${f.score}-${f.wicket} (${f.batsman}, ${f.over})`).join(', ')}</p>}
      </div>))}
    </section>);
}

function Auth({ user, setUser }) {
  const [form, setForm] = useState({ name: '', email: 'demo@krikbuzz.live', password: 'demo1234' });
  const [msg, setMsg] = useState('');
  if (user) return (
    <span className="user-chip">Hi, {user.name} <small>({user.role})</small>
      <button className="ghost" onClick={() => { localStorage.clear(); setUser(null); }}>Logout</button></span>);
  async function go(path) {
    try { const d = await api(path, { method: 'POST', body: JSON.stringify(form) });
      localStorage.token = d.token; localStorage.user = JSON.stringify(d.user); setUser(d.user);
    } catch (e) { setMsg(e.message); }
  }
  return (
    <form className="auth" onSubmit={e => e.preventDefault()}>
      <input aria-label="Name" placeholder="Name" autoComplete="name" value={form.name}
        onChange={e => setForm({ ...form, name: e.target.value })} />
      <input aria-label="Email" placeholder="Email" autoComplete="email" value={form.email}
        onChange={e => setForm({ ...form, email: e.target.value })} />
      <input aria-label="Password" type="password" placeholder="Password" autoComplete="current-password"
        value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
      <button type="submit" onClick={() => go('/api/auth/login')}>Login</button>
      <button type="button" className="ghost" onClick={() => go('/api/auth/signup')}>Sign up</button>
      {msg && <span className="err" role="alert">{msg}</span>}
    </form>);
}

function ChatPanel({ chat, setChat, user, presence }) {
  const [text, setText] = useState(''); const [msg, setMsg] = useState('');
  async function send() {
    if (!text.trim()) return;
    try { const m = await api('/api/matches/demo/chat', { method: 'POST', body: JSON.stringify({ text }) });
      setChat(prev => prev.some(c => c.id === m.id) ? prev : [...prev.slice(-49), m]);
      setMsg(''); setText('');
    } catch (e) { setMsg(e.message); }
  }
  return (
    <section aria-label="Fan chat"><h3>Fan Chat <small className="muted">· {presence} online</small></h3>
      <div className="chatbox" aria-live="polite">
        {chat.length ? chat.map(c => (
          <p key={c.id}><strong>{c.user_name}:</strong> {c.text || c.body}
            {c.created_at && <small className="muted"> {new Date(c.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>}</p>))
          : <EmptyState>No messages yet. Say hello!</EmptyState>}
      </div>
      {user
        ? <div className="row"><input aria-label="Chat message" value={text} maxLength={280}
            onChange={e => setText(e.target.value)} placeholder="Cheer for your team…"
            onKeyDown={e => e.key === 'Enter' && send()} />
            <button onClick={send}>Send</button></div>
        : <p className="muted">Login to chat. Abuse is auto-blocked; limit 5 messages per 10 seconds.</p>}
      {msg && <p className="err" role="alert">{msg}</p>}
    </section>);
}

function AIChatPanel() {
  const [q, setQ] = useState('Who is the top scorer?');
  const [res, setRes] = useState(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function ask(question = q) {
    setBusy(true);
    try { setRes(await api('/api/matches/demo/ask', { method: 'POST', body: JSON.stringify({ question }) })); setMsg(''); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  return (
    <section aria-label="Ask the match" className="ask-box"><h3>🤖 Ask the match</h3>
      <div className="chips">
        {['What is the score?', 'Who is the top scorer?', 'Best bowler?', 'Last over?'].map(s => (
          <button key={s} className="chip" onClick={() => { setQ(s); ask(s); }}>{s}</button>))}
      </div>
      <div className="row"><input aria-label="Question for the AI" value={q}
        onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && ask()} />
        <button onClick={() => ask()} disabled={busy}>{busy ? 'Thinking…' : 'Ask'}</button></div>
      {res && <div className="card" aria-live="polite"><p>{res.answer}</p>
        {res.toolsCalled?.length > 0 &&
          <small className="muted">Tools called: {res.toolsCalled.map(t => `${t.name}(${JSON.stringify(t.args)})`).join(', ')}</small>}</div>}
      {msg && <p className="err" role="alert">{msg}</p>}
    </section>);
}

function LeaderboardTable({ board, compact }) {
  if (!board.length) return <EmptyState>No points yet — predict an over to get on the board.</EmptyState>;
  return (
    <div className="table-scroll"><table className="board">
      <thead><tr><th scope="col">#</th><th scope="col">Fan</th><th scope="col">Points</th>
        {!compact && <><th scope="col">Correct</th><th scope="col">Accuracy</th></>}</tr></thead>
      <tbody>{board.map(u => (
        <tr key={u.user_id}><td>{u.rank}</td><td>{u.name}</td><td><b>{u.points}</b></td>
          {!compact && <><td>{u.correct_predictions ?? 0}/{u.total_predictions ?? 0}</td><td>{u.accuracy ?? 0}%</td></>}</tr>))}</tbody>
    </table></div>);
}

function Predictions({ user, board, match, showToast }) {
  const [msg, setMsg] = useState(''); const [mine, setMine] = useState([]);
  const [ballMine, setBallMine] = useState([]); const [ballMsg, setBallMsg] = useState('');
  const target = match.next_prediction;
  const refresh = useCallback(() => {
    if (!user) return;
    api('/api/my/predictions').then(setMine).catch(() => {});
    api('/api/my/ball-predictions').then(setBallMine).catch(() => {});
  }, [user]);
  useEffect(refresh, [refresh, board, match.last_seq]);
  async function pick(bucket) {
    if (!target) return;
    try { await api('/api/matches/demo/predictions', { method: 'POST',
        body: JSON.stringify({ innings: target.innings, over: target.over, bucket }) });
      setMsg(`Locked in: ${bucket} runs in over ${target.over + 1}. Right bucket = 10 pts, adjacent = 3 pts.`);
      showToast(`Prediction locked: ${bucket} runs`);
      refresh();
    } catch (e) { setMsg(e.message); }
  }
  async function pickBall(pickValue) {
    try { await api('/api/matches/demo/ball-predictions', { method: 'POST', body: JSON.stringify({ pick: pickValue }) });
      setBallMsg(`Next ball: ${pickValue}. Exact = 10 pts, boundary/wicket ball = 5 pts.`);
      refresh();
    } catch (e) { setBallMsg(e.message); }
  }
  return (
    <section aria-label="Predictions">
      <h3>Predict the next over</h3>
      {target ? <p>Innings {target.innings}, over {target.over + 1}: how many runs?</p>
        : <EmptyState>No prediction open right now.</EmptyState>}
      {user && target
        ? <div className="picks">{BUCKETS.map(b => (
            <button key={b} onClick={() => pick(b)} aria-label={`Predict ${b} runs`}>{b}</button>))}</div>
        : !user && <p className="muted">Login to predict.</p>}
      {msg && <p aria-live="polite">{msg}</p>}

      <h3>Bonus: predict the next ball</h3>
      {user
        ? <div className="picks small">{BALL_PICKS.map(p => (
            <button key={p} onClick={() => pickBall(p)} aria-label={`Predict next ball ${p}`}>{p}</button>))}</div>
        : <p className="muted">Login to play the next-ball game.</p>}
      {ballMsg && <p aria-live="polite">{ballMsg}</p>}
      {ballMine.length > 0 && <ul className="history">{ballMine.slice(0, 5).map(p => (
        <li key={p.id}>Ball #{p.for_seq}: picked {p.pick} — {p.settled ? `actual ${p.actual}, ${p.points} pts` : 'waiting…'}</li>))}</ul>}

      <h3>🏆 Leaderboard</h3>
      <LeaderboardTable board={board} />
      {mine.length > 0 && <><h3>My over predictions</h3><ul className="history">{mine.slice(0, 10).map(p => (
        <li key={p.id}>Innings {p.innings} over {p.over + 1}: {p.bucket} — {p.settled ? `${p.points} pts` : 'waiting for the over…'}</li>))}</ul></>}
    </section>);
}
