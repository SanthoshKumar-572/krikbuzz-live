import { useCallback, useEffect, useRef, useState } from 'react';

const api = (path, opts = {}) => fetch(path, {
  headers: { 'Content-Type': 'application/json',
    ...(localStorage.token ? { Authorization: `Bearer ${localStorage.token}` } : {}) },
  ...opts,
}).then(async (r) => {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
});

const BUCKETS = ['0-5', '6-10', '11+'];
const BALL_PICKS = ['0', '1', '2', '3', '4', '6', 'W'];
const TABS = [
  ['Live', 'live'], ['Scorecard', 'card'], ['Commentary', 'commentary'],
  ['Predictions', 'target'], ['Chat', 'chat'], ['Ask AI', 'spark'],
];

/* ---------- original inline SVG icons (drawn for Krikbuzz, no stock/emoji) ---------- */
const PATHS = {
  live: <><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" /><path d="M6.2 6.2a8.2 8.2 0 0 0 0 11.6M17.8 6.2a8.2 8.2 0 0 1 0 11.6" /></>,
  card: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9h16M4 14h16M9 9v11" /></>,
  commentary: <><path d="M5 5h14M5 10h14M5 15h8" /><circle cx="18" cy="17" r="2.4" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.8" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /></>,
  chat: <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-5 4.5z" />,
  spark: <><path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z" /><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" /></>,
  trophy: <><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 5H4a3 3 0 0 0 3.2 4M17 5h3a3 3 0 0 1-3.2 4M12 14v3M8.5 20h7M10 17h4l.7 3H9.3z" /></>,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5M16 5.6a3.2 3.2 0 0 1 0 5.9M17.8 15.2c1.5.6 2.4 1.9 2.7 4" /></>,
  pin: <><path d="M12 21s-6.5-5.4-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.6 12 21 12 21z" /><circle cx="12" cy="10.5" r="2.3" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  bat: <><path d="M14.5 3.5l6 6-8.2 8.2a2.4 2.4 0 0 1-3.4 0l-2.4-2.4a2.4 2.4 0 0 1 0-3.4z" /><path d="M6.5 15.5L3 19M14.5 3.5l2.2 2.2" /></>,
  send: <><path d="M21 3L10.5 13.5M21 3l-6.8 18-3.7-7.5L3 9.8z" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5" /><circle cx="12" cy="8" r="1.1" fill="currentColor" stroke="none" /></>,
  bell: <><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15z" /><path d="M10 21a2.2 2.2 0 0 0 4 0" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" /></>,
  home: <path d="M4 11l8-7 8 7v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20z" />,
  calendar: <><rect x="4" y="5.5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
  user: <><circle cx="12" cy="8.5" r="3.6" /><path d="M4.5 20.5c.8-3.6 3.8-5.4 7.5-5.4s6.7 1.8 7.5 5.4" /></>,
  shield: <><path d="M12 3l7 2.6v5.6c0 4.6-3 7.8-7 9.8-4-2-7-5.2-7-9.8V5.6z" /><path d="M9 12l2.2 2.2L15.5 10" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-8M21 20H3" />,
};
const Icon = ({ name, size = 18 }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {PATHS[name]}
  </svg>
);
const Logo = () => (
  <svg className="logo-mark" viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="17" fill="#fff" />
    <path d="M11 6.5c4.5 4 4.5 23 0 27M29 6.5c-4.5 4-4.5 23 0 27" fill="none" stroke="#0b6e4f" strokeWidth="2.4" strokeDasharray="3.2 2.6" strokeLinecap="round" />
  </svg>
);

/* ---------- small shared pieces ---------- */
const BallDot = ({ value }) => (
  <span className={`ball-dot ${value === 'W' ? 'w' : value === '4' ? 'four' : value === '6' ? 'six' : value === '0' ? 'dot' : ''}`}
    aria-label={value === 'W' ? 'wicket' : `${value} runs`}>{value}</span>
);
const Empty = ({ children }) => <div className="empty" role="status">{children}</div>;
const ErrorBox = ({ message, onRetry }) => (
  <div className="empty error-box" role="alert"><p>{message}</p>
    {onRetry && <button className="btn" onClick={onRetry}>Retry</button>}</div>
);
const Skeleton = () => (
  <div className="skeleton-wrap" aria-busy="true" aria-label="Loading live match">
    <div className="skeleton tall" /><div className="skeleton" /><div className="skeleton" /><div className="skeleton short" />
  </div>
);
const short = (name = '') => name.split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase();
const initials = (name = '') => name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

/* ---------- header + score ticker ---------- */
function Header({ user, setUser, presence, connected, goTab }) {
  return (
    <header className="topbar">
      <div className="topbar-in">
        <a className="brand" href="#" onClick={(e) => { e.preventDefault(); goTab('Live'); }} aria-label="Krikbuzz Live home">
          <Logo />
          <span className="brand-text"><strong>Krikbuzz<em>Live</em></strong><small>Match centre</small></span>
        </a>
        <form className="top-search" role="search" onSubmit={(e)=>{e.preventDefault();goTab('Matches');}}>
          <span aria-hidden="true">⌕</span>
          <input aria-label="Search matches, teams" placeholder="Search matches, teams..." />
        </form>
        <nav className="main-nav" aria-label="Main">
          <button onClick={() => goTab('Live')}>Live</button>
          <button onClick={() => goTab('Scorecard')}>Scorecard</button>
          <button onClick={() => goTab('Predictions')}>Predictions</button>
          <button onClick={() => goTab('Ask AI')}>Ask AI</button>
        </nav>
        <div className="topbar-right">
          <span className={`conn ${connected ? 'on' : 'off'}`} title={connected ? 'Live feed connected' : 'Reconnecting to live feed'}>
            <span className="conn-dot" />{connected ? 'Live feed' : 'Reconnecting'}
          </span>
          <span className="watching"><Icon name="users" size={16} /> {presence}</span>
          <Auth user={user} setUser={setUser} />
        </div>
      </div>
    </header>
  );
}

function Ticker({ matches, onOpen }) {
  if (!matches.length) return null;
  return (
    <div className="ticker" aria-label="All matches">
      <div className="ticker-in">
        {matches.map((m) => (
          <button key={m.id} className={`tick ${m.status}`} onClick={onOpen}
            aria-label={`${m.team_a} versus ${m.team_b}, ${m.status}`}>
            <span className={`status-tag ${m.status}`}>{m.status === 'live' && <span className="live-dot" />}{m.status}</span>
            <span className="tick-teams">{short(m.team_a)} v {short(m.team_b)}</span>
            <span className="tick-score">
              {m.status === 'upcoming'
                ? new Date(m.starts_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                : `${m.batting_team} ${m.score} (${m.overs} ov)`}
            </span>
            {m.result && <span className="tick-result">{m.result}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- score header ---------- */
function ScoreHeader({ match, presence, flash, user, showToast }) {
  const [notify, setNotify] = useState(() => localStorage.wicketAlerts === 'on');
  async function toggleNotify() {
    if (!('Notification' in window)) { showToast('Notifications are not supported in this browser'); return; }
    if (notify) { localStorage.wicketAlerts = 'off'; setNotify(false); showToast('Wicket alerts off'); return; }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') { localStorage.wicketAlerts = 'on'; setNotify(true); showToast('Wicket alerts on'); }
    else showToast('Notification permission was not granted');
  }
  const chasing = match.current_innings === 2 && match.target;
  const need = chasing ? match.target - match.runs : null;
  const ballsLeft = 120 - (match.legal_balls || 0);
  const other = match.bowling_team;
  const firstInn = match.innings_detail?.[0];
  return (
    <section className="score-card" aria-label="Live score">
      {flash && <div className="flash" aria-hidden="true">{flash}</div>}
      <div className="match-meta">
        <span className="live-badge"><span className="live-dot" /> LIVE</span>
        <span className="meta-item">Demo T20 · Innings {match.current_innings}</span>
        <span className="meta-item"><Icon name="pin" size={14} /> {match.venue}</span>
        <span className="meta-item push"><Icon name="users" size={14} /> {presence} watching</span>
        <button className={`alert-toggle ${notify ? 'on' : ''}`} onClick={toggleNotify} aria-pressed={notify}>
          <Icon name="bell" size={14} /> Wicket alerts {notify ? 'on' : 'off'}</button>
      </div>

      <p className="centre-kicker"><span className="live-dot" /> Live Match Centre</p>
      <h1 className="match-title">{match.team_a} <span>vs</span> {match.team_b}</h1>

      <div className="team-rows" aria-live="polite">
        <div className="team-row batting">
          <span className="team-badge">{short(match.batting_team)}</span>
          <span className="team-name">{match.batting_team} <span className="bat-mark" title="Batting"><Icon name="bat" size={15} /></span></span>
          <span className="team-score">{match.score} <small>({match.overs} ov)</small></span>
        </div>
        <div className="team-row">
          <span className="team-badge alt">{short(other)}</span>
          <span className="team-name">{other}</span>
          <span className="team-score muted-score">
            {match.current_innings === 2 && firstInn ? `${firstInn.runs}/${firstInn.wickets} (${firstInn.overs} ov)` : 'Yet to bat'}
          </span>
        </div>
      </div>

      <p className="match-status">
        {chasing
          ? <>{match.batting_team} need <b>{need}</b> runs from <b>{ballsLeft}</b> balls</>
          : <>{match.batting_team} are batting · innings {match.current_innings} in progress</>}
      </p>

      <dl className="stat-strip">
        <div><dt>CRR</dt><dd>{match.run_rate}</dd></div>
        {chasing && <div><dt>Target</dt><dd>{match.target}</dd></div>}
        {chasing && <div><dt>Req RR</dt><dd>{match.required_run_rate}</dd></div>}
        <div><dt>Partnership</dt><dd>{match.partnership ? `${match.partnership.runs} (${match.partnership.balls})` : '—'}</dd></div>
        <div className="recent-cell"><dt>Recent</dt>
          <dd className="recent">{(match.last12 || []).slice(-12).map((b, i) => <BallDot key={i} value={b} />)}
            {!match.last12?.length && <span className="muted">—</span>}</dd></div>
      </dl>

      <div className="crease-grid">
        <div className="table-scroll">
          <table className="mini-table" aria-label="Batters at the crease">
            <thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">SR</th></tr></thead>
            <tbody>
              {match.current_batsmen?.length
                ? match.current_batsmen.map((b, i) => (
                  <tr key={b.name}><td>{b.name}{i === 0 ? ' *' : ''}</td><td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.strike_rate}</td></tr>))
                : <tr><td colSpan="4" className="muted">Waiting for the first ball…</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="table-scroll">
          <table className="mini-table" aria-label="Current bowler">
            <thead><tr><th scope="col">Bowler</th><th scope="col">Ov</th><th scope="col">R</th><th scope="col">W</th><th scope="col">Econ</th></tr></thead>
            <tbody>
              {match.current_bowler
                ? <tr><td>{match.current_bowler.name}</td><td>{match.current_bowler.overs}</td>
                    <td>{match.current_bowler.runs}</td><td><b>{match.current_bowler.wickets}</b></td><td>{match.current_bowler.economy}</td></tr>
                : <tr><td colSpan="5" className="muted">—</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {typeof match.win_probability === 'number' && (
        <div className="winprob">
          <div className="winprob-head"><span>Win probability</span>
            <span className="muted">live estimate</span></div>
          <div className="winprob-labels">
            <span><b>{short(match.batting_team)}</b> {match.win_probability}%</span>
            <span>{100 - match.win_probability}% <b>{short(other)}</b></span>
          </div>
          <div className="winprob-bar" role="img"
            aria-label={`Win probability: ${match.batting_team} ${match.win_probability} percent, ${other} ${100 - match.win_probability} percent`}>
            <div style={{ width: `${match.win_probability}%` }} />
          </div>
        </div>
      )}
      {user?.role === 'admin' && <SimulateButton />}
    </section>
  );
}

function SimulateButton() {
  const [msg, setMsg] = useState('');
  async function go() {
    try {
      const d = await api('/api/matches/demo/simulate', { method: 'POST', body: JSON.stringify({ balls: 6 }) });
      setMsg(`Simulated ${d.simulated} balls`);
    } catch (e) { setMsg(e.message); }
  }
  return <div className="row admin-row"><button className="btn ghost" onClick={go}>Admin: simulate an over</button>{msg && <span>{msg}</span>}</div>;
}

const SIDE = [
  ['Live', 'home', 'Home'], ['Matches', 'live', 'Live Matches'],
  ['Scorecard', 'calendar', 'Scorecard'], ['Commentary', 'commentary', 'Recent Matches'],
  ['Leaderboard', 'trophy', 'Leaderboard'], ['Predictions', 'target', 'Predictions'],
  ['Chat', 'chat', 'Fan Chat'], ['Ask AI', 'spark', 'Ask AI'],
  ['Profile', 'user', 'Profile / Login'], ['Admin', 'shield', 'Admin'],
];
function Sidebar({ view, goTab, user }) {
  return (
    <aside className="sidebar" aria-label="Primary">
      <nav>
        {SIDE.map(([v, icon, label]) => (
          <button key={v} className={view === v ? 'active' : ''} onClick={() => goTab(v)}
            aria-current={view === v || undefined}>
            <Icon name={icon} size={19} /><span>{label}</span>
            {v === 'Admin' && user?.role !== 'admin' && <small className="side-lock">admin</small>}
          </button>
        ))}
      </nav>
      <p className="side-heading">Fan Zone</p>
      <div className="side-promo">
        <b>Cricket<br/>Lives Here!</b>
        <span>Stay Updated. Be a Part of the Action!</span>
      </div>
    </aside>
  );
}

function Hero({ match, goTab }) {
  return (
    <section className="hero" aria-label="Krikbuzz Live">
      <svg className="hero-stadium" viewBox="0 0 800 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#04140b" /><stop offset=".55" stopColor="#0a2e4a" /><stop offset="1" stopColor="#06351c" />
          </linearGradient>
          <radialGradient id="glow" cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#fff7cc" stopOpacity=".95" /><stop offset="1" stopColor="#fff7cc" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="800" height="190" fill="url(#sky)" />
        <circle cx="120" cy="42" r="55" fill="url(#glow)" /><circle cx="680" cy="42" r="55" fill="url(#glow)" />
        <g fill="#fff">
          {Array.from({ length: 5 }).map((_, r) => Array.from({ length: 6 }).map((_, c) => (
            <circle key={`${r}-${c}`} cx={96 + c * 10} cy={30 + r * 9} r="2.6" opacity=".95" />)))}
          {Array.from({ length: 5 }).map((_, r) => Array.from({ length: 6 }).map((_, c) => (
            <circle key={`b${r}-${c}`} cx={656 + c * 10} cy={30 + r * 9} r="2.6" opacity=".95" />)))}
        </g>
        <path d="M105 78 L118 150 M695 78 L682 150" stroke="#8fb7ff" strokeWidth="5" strokeLinecap="round" />
        <path d="M0 150 Q400 96 800 150 L800 190 L0 190 Z" fill="#0a5c3a" />
        <path d="M0 158 Q400 108 800 158" fill="none" stroke="#12a150" strokeWidth="3" opacity=".7" />
        <ellipse cx="400" cy="172" rx="150" ry="15" fill="#c9b18a" opacity=".9" />
        <path d="M392 158v14M400 158v14M408 158v14" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        <g fill="#0d1530" opacity=".85">
          {Array.from({ length: 40 }).map((_, i) => (
            <circle key={i} cx={20 + i * 20} cy={140 + (i % 3) * 5} r="5" />))}
        </g>
      </svg>
      <div className="hero-copy">
        <h2 className="hero-title">KRIKBUZZ <em>LIVE</em></h2>
        <p className="hero-tag">Real-Time Cricket. Real Fan Experience.</p>
        <p>{match.team_a} vs {match.team_b} · {match.batting_team} {match.score} ({match.overs} ov) · {match.venue}</p>
        <div className="hero-cta">
          <button className="btn hero-btn" onClick={() => goTab('Predictions')}><Icon name="target" size={16} /> Predict &amp; win points</button>
          <button className="btn ghost hero-ghost" onClick={() => goTab('Ask AI')}><Icon name="spark" size={16} /> Ask the match</button>
        </div>
      </div>
    </section>
  );
}

function MatchesView({ matches, goTab }) {
  const [openId, setOpenId] = useState('demo');
  const groups = [['live', 'Live now'], ['upcoming', 'Upcoming'], ['finished', 'Past matches']];
  return (
    <section aria-label="All matches">
      {groups.map(([status, label]) => (
        <div key={status}>
          <h2 className="section-title">{label}</h2>
          {matches.filter((m) => m.status === status).length
            ? matches.filter((m) => m.status === status).map((m) => (
              <article key={m.id} className="match-detail-card">
                <MatchCard m={m} onOpen={() => goTab('Live')} />
                <button className="btn ghost small" aria-expanded={openId === m.id}
                  onClick={() => setOpenId(openId === m.id ? '' : m.id)}>
                  {openId === m.id ? 'Hide details' : 'Match details'}</button>
                {openId === m.id && (
                  <div className="match-detail">
                    <p className="muted"><Icon name="pin" size={14} /> {m.venue}
                      {m.starts_at && <> · <Icon name="clock" size={14} /> {new Date(m.starts_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</>}
                    </p>
                    {m.result && <p className="result-text">{m.result}</p>}
                    {m.status === 'upcoming'
                      ? <p className="muted">Squads are ready. Predictions open when the match goes live.</p>
                      : <Scorecard match={m} />}
                  </div>
                )}
              </article>
            ))
            : <Empty>No {status} matches right now.</Empty>}
        </div>
      ))}
    </section>
  );
}

function ProfileView({ user, setUser, board, goTab }) {
  const [mine, setMine] = useState([]);
  useEffect(() => { if (user) api('/api/my/predictions').then(setMine).catch(() => {}); }, [user]);
  if (!user) return (
    <section aria-label="Profile">
      <h2 className="section-title"><Icon name="user" /> Profile</h2>
      <Empty>You are not logged in. Tap Login at the top — the demo login is filled in for you.</Empty>
    </section>
  );
  const me = board.find((u) => u.user_id === user.id);
  const settled = mine.filter((p) => p.settled);
  return (
    <section aria-label="Profile">
      <div className="profile-head">
        <span className="avatar big" aria-hidden="true">{initials(user.name)}</span>
        <div><h2>{user.name}</h2><p className="muted">{user.email} · {user.role}</p></div>
        <button className="btn ghost" onClick={() => { localStorage.clear(); setUser(null); }}>Logout</button>
      </div>
      <dl className="stat-strip profile-stats">
        <div><dt>Points</dt><dd>{me?.points ?? 0}</dd></div>
        <div><dt>Rank</dt><dd>{me ? `#${me.rank}` : '—'}</dd></div>
        <div><dt>Predictions</dt><dd>{mine.length}</dd></div>
        <div><dt>Accuracy</dt><dd>{me?.accuracy ?? 0}%</dd></div>
      </dl>
      <h2 className="section-title">My predictions</h2>
      {mine.length
        ? <ul className="history">{mine.slice(0, 12).map((p) => (
            <li key={p.id}>Innings {p.innings} over {p.over + 1}: {p.bucket} — {p.settled ? `${p.points} pts` : 'waiting…'}</li>))}</ul>
        : <Empty>No predictions yet. <button className="link-btn" onClick={() => goTab('Predictions')}>Predict the next over</button></Empty>}
      {settled.length > 0 && <p className="muted">{settled.filter((p) => p.points === 10).length} exact buckets so far. Keep going!</p>}
    </section>
  );
}

function AdminView({ user, match, matches, board, chat, presence }) {
  const [msg, setMsg] = useState('');
  async function simulate(balls) {
    try {
      const d = await api('/api/matches/demo/simulate', { method: 'POST', body: JSON.stringify({ balls }) });
      setMsg(`Simulated ${d.simulated} balls (last seq ${d.last_seq}).`);
    } catch (e) { setMsg(e.message); }
  }
  if (user?.role !== 'admin') return (
    <section aria-label="Admin">
      <h2 className="section-title"><Icon name="shield" /> Admin</h2>
      <Empty>Admin only. The server enforces this role — fan tokens get HTTP 403 on simulate.
        Demo admin login is in the README for evaluators.</Empty>
    </section>
  );
  return (
    <section aria-label="Admin">
      <h2 className="section-title"><Icon name="shield" /> Admin control</h2>
      <dl className="stat-strip profile-stats">
        <div><dt>Match</dt><dd>{match.batting_team} {match.score}</dd></div>
        <div><dt>Ball seq</dt><dd>{match.last_seq}</dd></div>
        <div><dt>Watching</dt><dd>{presence}</dd></div>
        <div><dt>Matches</dt><dd>{matches.length}</dd></div>
        <div><dt>Fans on board</dt><dd>{board.length}</dd></div>
        <div><dt>Chat msgs</dt><dd>{chat.length}</dd></div>
      </dl>
      <h2 className="section-title">Simulate balls</h2>
      <div className="quick-links">
        {[1, 6, 30].map((n) => (
          <button key={n} className="btn ghost" onClick={() => simulate(n)}>Simulate {n} ball{n > 1 ? 's' : ''}</button>
        ))}
      </div>
      {msg && <p className="status-msg" aria-live="polite">{msg}</p>}
      <p className="muted note">Demo match also bowls automatically every 3 seconds and loops forever.</p>
    </section>
  );
}

/* ---------- app ---------- */
export default function App() {
  const [matches, setMatches] = useState([]);
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [tab, setTab] = useState('Live');
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.user || 'null'); } catch { return null; } });
  const [chat, setChat] = useState([]);
  const [board, setBoard] = useState([]);
  const [presence, setPresence] = useState(0);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [toast, setToast] = useState(null);
  const lastSeq = useRef(0);
  const showToast = useCallback((text, kind) => {
    setToast({ text, kind }); setTimeout(() => setToast(null), 3200);
  }, []);
  const goTab = useCallback((t) => {
    setTab(t);
    document.getElementById('match-room')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const load = useCallback(() => {
    setError('');
    api('/api/matches').then(setMatches).catch((e) => setError(e.message));
    api('/api/matches/demo').then((m) => { setMatch(m); try { localStorage.lastMatch = JSON.stringify(m); } catch {} })
      .catch((e) => { try { const cached = JSON.parse(localStorage.lastMatch || 'null'); if (cached) setMatch(cached); else setError(e.message); } catch { setError(e.message); } });
    api('/api/matches/demo/chat').then(setChat).catch(() => {});
    api('/api/matches/demo/leaderboard').then(setBoard).catch(() => {});
  }, []);

  useEffect(() => {
    let closed = false, ws, retry;
    load();
    api('/api/matches/demo/balls').then(({ balls: latest }) => {
      lastSeq.current = latest.length ? latest[latest.length - 1].seq : 0;
      setBalls([...latest].reverse());
    }).catch(() => {}).finally(connect);

    function connect() {
      if (closed) return;
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${location.host}/ws?matchId=demo&since=${lastSeq.current}`);
      ws.onopen = () => setConnected(true);
      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ball') {
          const ball = msg.ball;
          if (ball.seq <= lastSeq.current) return;
          lastSeq.current = ball.seq;
          if (msg.match) setMatch(msg.match);
          setBalls((prev) => [ball, ...prev.filter((b) => b.seq !== ball.seq)].slice(0, 60));
          if (ball.is_wicket || ball.runs >= 4) {
            setFlash(ball.is_wicket ? 'WICKET!' : ball.runs === 6 ? 'SIX!' : 'FOUR!');
            if (ball.is_wicket && localStorage.wicketAlerts === 'on'
                && 'Notification' in window && Notification.permission === 'granted') {
              try { new Notification('Wicket!', { body: `${ball.bowler} gets ${ball.batsman}. Score ${ball.score_after}.` }); } catch { /* ignore */ }
            }
            setTimeout(() => setFlash(''), 1800);
          }
        } else if (msg.type === 'commentary') {
          setBalls((prev) => prev.map((b) => (b.seq === msg.seq ? msg.ball : b)));
        } else if (msg.type === 'chat') {
          setChat((prev) => (prev.some((c) => c.id === msg.message.id) ? prev : [...prev.slice(-49), msg.message]));
        } else if (msg.type === 'innings_summary') {
          setMatch((prev) => prev ? { ...prev, innings_summaries: [...(prev.innings_summaries || []), msg.summary].slice(-4) } : prev);
          showToast(`Innings ${msg.summary.innings} done: ${msg.summary.batting_team} ${msg.summary.score}`);
        } else if (msg.type === 'leaderboard') setBoard(msg.leaderboard);
        else if (msg.type === 'presence') setPresence(msg.count);
        else if (msg.type === 'matches') setMatches(msg.matches);
      };
      ws.onclose = () => { setConnected(false); if (!closed) retry = setTimeout(connect, 1000); };
      ws.onerror = () => ws.close();
    }
    return () => { closed = true; clearTimeout(retry); ws?.close(); };
  }, [load, showToast]);

  const shell = (body) => (
    <div className="page">
      <Header user={user} setUser={setUser} presence={presence} connected={connected} goTab={goTab} />
      <Ticker matches={matches} onOpen={() => goTab('Live')} />
      <main className="wrap">{body}</main>
      <footer className="footer">
        <Logo /> Krikbuzz Live — demo match is simulated ball-by-ball on the server and loops forever.
        Predictions are free points only — no money, no betting.
      </footer>
      <nav className="mobile-nav" aria-label="Mobile">
        {TABS.slice(0, 5).map(([t, icon]) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => goTab(t)} aria-current={tab === t || undefined}>
            <Icon name={icon} size={20} /><span>{t === 'Predictions' ? 'Predict' : t}</span>
          </button>
        ))}
      </nav>
      {toast && <div className={`toast ${toast.kind || ''}`} role="status" aria-live="polite">{toast.text}</div>}
    </div>
  );

  if (!match) return shell(error
    ? <ErrorBox message={`${error}. The live server may be waking up — give it a few seconds.`} onRetry={load} />
    : <Skeleton />);

  return shell(
    <>
      <p className="crumb">Matches <span aria-hidden="true">›</span> Demo T20 <span aria-hidden="true">›</span> <b>{match.team_a} vs {match.team_b}</b></p>
      <div className="layout" id="match-room">
        <Sidebar view={tab} goTab={goTab} user={user} />
        <div className="main-col">
          <Hero match={match} goTab={goTab} />
          <LiveMatchesRow matches={matches} goTab={goTab} />
          <ScoreHeader match={match} presence={presence} flash={flash} user={user} showToast={showToast} />
          <nav className="tabs" role="tablist" aria-label="Match sections"
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              const i = TABS.findIndex(([t]) => t === tab);
              const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0];
              setTab(next);
              requestAnimationFrame(() => document.querySelector(`[role="tab"][aria-selected="true"]`)?.focus());
            }}>
            {TABS.map(([t, icon]) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''}
                onClick={() => setTab(t)}><Icon name={icon} size={16} /> {t}</button>
            ))}
          </nav>
          <section className="panel" role="tabpanel" aria-label={tab}>
            {tab === 'Live' && <LiveTab match={match} balls={balls} setBalls={setBalls} goTab={goTab} />}
            {tab === 'Matches' && <MatchesView matches={matches} goTab={goTab} />}
            {tab === 'Commentary' && <BallFeed balls={balls} setBalls={setBalls} />}
            {tab === 'Scorecard' && <Scorecard match={match} />}
            {tab === 'Predictions' && <Predictions user={user} board={board} match={match} showToast={showToast} />}
            {tab === 'Leaderboard' && (<>
              <h2 className="section-title"><Icon name="trophy" /> Leaderboard</h2>
              <LeaderboardTable board={board} />
              <p className="muted note">Right bucket = 10 pts, adjacent bucket = 3 pts. Updates live over WebSocket.</p>
            </>)}
            {tab === 'Chat' && <ChatPanel chat={chat} setChat={setChat} user={user} presence={presence} />}
            {tab === 'Ask AI' && <AIChatPanel />}
            {tab === 'Profile' && <ProfileView user={user} setUser={setUser} board={board} goTab={goTab} />}
            {tab === 'Admin' && <AdminView user={user} match={match} matches={matches} board={board} chat={chat} presence={presence} />}
          </section>
          <BottomRow match={match} balls={balls} board={board} goTab={goTab} />
        </div>
        <aside className="side-col" aria-label="Fan chat and ask the match">
          <section className="rail-card rail-chat">
            <ChatPanel chat={chat} setChat={setChat} user={user} presence={presence} />
          </section>
          <section className="rail-card rail-ask">
            <AIChatPanel />
          </section>
          <section className="rail-card">
            <h2 className="rail-title"><Icon name="live" size={16} /> Matches</h2>
            {matches.length
              ? matches.map((m) => <MatchCard key={m.id} m={m} onOpen={() => goTab('Live')} />)
              : <Empty>No matches right now.</Empty>}
          </section>
          <section className="rail-card">
            <h2 className="rail-title"><Icon name="trophy" size={16} /> Top predictors</h2>
            <LeaderboardTable board={board.slice(0, 5)} compact />
            <button className="btn ghost wide" onClick={() => goTab('Predictions')}>Play predictions</button>
          </section>
          <section className="rail-card">
            <h2 className="rail-title"><Icon name="info" size={16} /> Match info</h2>
            <dl className="info-list">
              <div><dt>Format</dt><dd>Demo T20 (simulated, loops)</dd></div>
              <div><dt>Venue</dt><dd>{match.venue}</dd></div>
              <div><dt>Status</dt><dd>{match.status} · innings {match.current_innings}</dd></div>
              <div><dt>Ball speed</dt><dd>1 ball every 3 seconds</dd></div>
              <div><dt>Points</dt><dd>Right bucket 10 · adjacent 3</dd></div>
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}


/* ---------- SportBuzz-style player hero + squads (black/orange) ---------- */
function PlayerHero({ match }) {
  const inn = match.innings_detail?.[match.current_innings - 1] || match.innings_detail?.[0];
  const cur = match.current_batsmen?.[0];
  const detail = inn?.batting?.find((b) => b.name === cur?.name) || inn?.batting?.[0];
  if (!detail && !cur) return null;
  const name = (detail?.name || cur.name || '').split(' ');
  const runs = detail?.runs ?? cur.runs, balls = detail?.balls ?? cur.balls;
  const sr = balls ? (runs / balls * 100).toFixed(2) : '0.00';
  return (
    <section className="player-hero" aria-label="Top player">
      <div className="player-photo" aria-hidden="true"><span>{initials(detail?.name || cur.name)}</span></div>
      <div className="player-info">
        <small className="player-kicker">{match.batting_team} · at the crease</small>
        <h2>{name.slice(0,-1).join(' ') || name[0]}<strong>{name[name.length-1]}</strong></h2>
        <div className="player-stats">
          <div><small>STRIKE RATE</small><b>{sr}</b></div>
          <div><small>BALLS</small><b>{balls}</b></div>
        </div>
        <div className="player-tiles">
          <div><b>{runs}</b><small>RUNS</small></div>
          <div><b>{detail?.fours ?? 0}</b><small>FOURS</small></div>
          <div><b>{detail?.sixes ?? 0}</b><small>SIXES</small></div>
        </div>
      </div>
    </section>
  );
}
function Squads({ match }) {
  const [side, setSide] = useState(0);
  const innings = match.innings_detail || [];
  const squads = innings.map((inn) => ({ team: inn.batting_team, players: inn.batting }));
  if (!squads.length) return null;
  const active = squads[Math.min(side, squads.length - 1)];
  return (
    <section className="squads" aria-label="Squads">
      <h2 className="section-title">Squads</h2>
      <div className="squad-toggle" role="tablist" aria-label="Choose team">
        {squads.map((sq, i) => (
          <button key={sq.team} role="tab" aria-selected={side === i}
            className={side === i ? 'active' : ''} onClick={() => setSide(i)}>{sq.team}</button>
        ))}
      </div>
      <div className="squad-grid">
        {active.players.map((pl) => (
          <div key={pl.name} className="squad-card">
            <span className="squad-avatar" aria-hidden="true">{initials(pl.name)}</span>
            <b>{pl.name}</b>
            <small>{pl.out ? 'Out' : pl.balls ? 'Batting' : 'Yet to bat'} · {pl.runs} ({pl.balls})</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function LiveMatchesRow({ matches, goTab }) {
  return (
    <section className="live-row" aria-label="Live matches">
      <div className="live-row-head">
        <h2><span className="live-dot" /> Live Matches</h2>
        <button className="view-all" onClick={() => goTab('Matches')}>View All →</button>
      </div>
      <div className="live-cards">
        {matches.slice(0,3).map((m) => (
          <article key={m.id} className={`live-card ${m.status}`}>
            <div className="live-card-top">
              <span className={`status-tag ${m.status}`}>{m.status === 'live' && <span className="live-dot" />}{m.status}</span>
              <small>Demo T20</small>
            </div>
            <div className="live-vs">
              <div><span className="flag-badge">{short(m.team_a)}</span><b>{short(m.team_a)}</b>
                <strong>{m.batting_team === m.team_a ? m.score : '—'}</strong>
                <small>{m.batting_team === m.team_a ? `${m.overs} Overs` : 'Yet to bat'}</small></div>
              <span className="vs-ring">VS</span>
              <div><span className="flag-badge alt">{short(m.team_b)}</span><b>{short(m.team_b)}</b>
                <strong>{m.batting_team === m.team_b ? m.score : (m.result ? '' : '—')}</strong>
                <small>{m.batting_team === m.team_b ? `${m.overs} Overs` : ''}</small></div>
            </div>
            <p className="live-card-foot">{m.result || (m.status === 'upcoming'
              ? `Starts ${new Date(m.starts_at).toLocaleString([], {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}`
              : `${m.batting_team} batting · RR ${m.run_rate}`)}</p>
            <button className="btn ghost small" onClick={() => goTab('Live')}>Open match centre</button>
          </article>
        ))}
        {!matches.length && <Empty>No matches right now.</Empty>}
      </div>
    </section>
  );
}

function BottomRow({ match, balls, board, goTab }) {
  const target = match.next_prediction;
  return (
    <div className="bottom-row">
      <section className="rail-card bottom-card" aria-label="Prediction zone">
        <h2 className="rail-title"><Icon name="target" size={16} /> Prediction Zone</h2>
        <p className="muted">{target ? `Predict next over runs (${target.over + 1})` : 'Predict next over runs'}</p>
        <div className="picks bottom-picks">
          {BUCKETS.map((b) => (
            <button key={b} onClick={() => goTab('Predictions')} aria-label={`Predict ${b} runs`}><b>{b}</b></button>
          ))}
        </div>
        <button className="btn wide" onClick={() => goTab('Predictions')}>Submit Prediction</button>
      </section>
      <section className="rail-card bottom-card" aria-label="Leaderboard">
        <div className="live-row-head"><h2 className="rail-title"><Icon name="trophy" size={16} /> Leaderboard</h2>
          <button className="view-all" onClick={() => goTab('Leaderboard')}>View All →</button></div>
        <LeaderboardTable board={board.slice(0,3)} compact />
      </section>
      <section className="rail-card bottom-card" aria-label="Latest commentary">
        <div className="live-row-head"><h2 className="rail-title"><Icon name="commentary" size={16} /> Latest Commentary</h2>
          <button className="view-all" onClick={() => goTab('Commentary')}>View All →</button></div>
        {balls.slice(0,3).map((b) => (
          <p key={b.seq} className="mini-ball">
            <BallDot value={b.is_wicket ? 'W' : String(b.runs)} />
            <b>{b.over_number}.{b.ball_number}</b>
            <span>{b.commentary || `${b.bowler} to ${b.batsman}`}</span>
          </p>
        ))}
        {!balls.length && <p className="muted">Waiting for the first ball…</p>}
      </section>
    </div>
  );
}

function MatchCard({ m, onOpen }) {
  return (
    <article className="match-card">
      <div className="match-card-top">
        <span className={`status-tag ${m.status}`}>{m.status === 'live' && <span className="live-dot" />}{m.status}</span>
        <small>{m.venue}</small>
      </div>
      <strong className="teams">{m.team_a} <span className="vs">vs</span> {m.team_b}</strong>
      {m.status === 'upcoming'
        ? <span className="muted"><Icon name="clock" size={14} /> Starts {new Date(m.starts_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
        : <span className="match-score">{m.batting_team} {m.score} <small>({m.overs} ov · RR {m.run_rate})</small></span>}
      {m.result && <small className="result-text">{m.result}</small>}
      {m.status === 'live' && <button className="btn ghost small" onClick={onOpen}>Open match centre</button>}
    </article>
  );
}

function SummaryCard({ match }) {
  const sum = (match.innings_summaries || []).slice(-1)[0];
  if (!sum) return null;
  return (
    <section className="summary-card" aria-label="Innings summary">
      <h2 className="section-title"><Icon name="spark" /> Innings {sum.innings} summary
        <span className="summary-score">{sum.batting_team} {sum.score} ({sum.overs} ov)</span></h2>
      <p>{sum.summary}</p>
      <ul className="highlights">{sum.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>
    </section>
  );
}

function LiveTab({ match, balls, setBalls, goTab }) {
  const latest = balls[0];
  return (
    <div>
      {latest && (
        <div className="latest-ball" aria-live="polite">
          <BallDot value={latest.is_wicket ? 'W' : String(latest.runs)} />
          <div>
            <b>{latest.over_number}.{latest.ball_number} — {latest.bowler} to {latest.batsman}</b>
            <p>{latest.commentary || '…'}</p>
          </div>
          <span className="latest-score">{latest.score_after}</span>
        </div>
      )}
      <div className="quick-links">
        <button className="btn ghost" onClick={() => goTab('Predictions')}><Icon name="target" size={16} /> Predict next over</button>
        <button className="btn ghost" onClick={() => goTab('Ask AI')}><Icon name="spark" size={16} /> Ask the match</button>
        <button className="btn ghost" onClick={() => goTab('Chat')}><Icon name="chat" size={16} /> Fan chat</button>
      </div>
      <SummaryCard match={match} />
      <h2 className="section-title">Ball by ball</h2>
      <BallFeed balls={balls} setBalls={setBalls} limit={12} />
      {balls.length > 12 && <button className="btn ghost wide" onClick={() => goTab('Commentary')}>Full commentary</button>}
    </div>
  );
}

function BallFeed({ balls, setBalls, limit }) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  async function older() {
    setLoading(true);
    const before = balls[balls.length - 1]?.seq;
    const more = await api(`/api/matches/demo/balls?limit=30&before=${before}`).catch(() => []);
    if (!more.length) setDone(true);
    setBalls((prev) => [...prev, ...more.filter((x) => !prev.some((p) => p.seq === x.seq))]);
    setLoading(false);
  }
  if (!balls.length) return <Empty>Waiting for the first ball… the demo bowls every 3 seconds.</Empty>;
  const shown = limit ? balls.slice(0, limit) : balls;
  return (
    <section aria-label="Ball by ball commentary">
      <ol className="feed">
        {shown.map((b) => (
          <li key={b.seq} className={`ball-row ${b.is_wicket ? 'is-wicket' : b.runs >= 4 ? 'is-boundary' : ''}`}>
            <span className="ball-over">{b.over_number}.{b.ball_number}</span>
            <BallDot value={b.is_wicket ? 'W' : String(b.runs)} />
            <div className="ball-body">
              <div className="ball-head">{b.bowler} to {b.batsman}
                <span className="ball-score">{b.score_after}</span></div>
              <p>{b.commentary || '…'}</p>
            </div>
          </li>
        ))}
      </ol>
      {!limit && !done && (
        <button className="btn ghost wide" onClick={older} disabled={loading}>
          {loading ? 'Loading…' : 'Load older balls'}</button>
      )}
    </section>
  );
}

function Scorecard({ match }) {
  const innings = match.innings_detail || [];
  if (!innings.length) return <Empty>No scorecard yet.</Empty>;
  return (
    <section aria-label="Scorecard">
      <Squads match={match} />
      <SummaryCard match={match} />
      {innings.map((inn) => (
        <div key={inn.number} className="innings">
          <h2 className="innings-title">
            <span>{inn.batting_team} <small>innings {inn.number}</small></span>
            <b>{inn.runs}/{inn.wickets} <small>({inn.overs} ov)</small></b>
          </h2>
          <div className="table-scroll"><table className="data-table">
            <thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead>
            <tbody>{inn.batting.map((b) => (
              <tr key={b.name} className={b.out ? 'out' : b.balls ? 'notout' : ''}>
                <td>{b.name}{b.out ? <small className="dismissal"> {b.dismissal}</small> : b.balls ? ' *' : ''}</td>
                <td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td>
                <td>{b.balls ? (b.runs / b.balls * 100).toFixed(1) : '—'}</td></tr>))}
            </tbody>
          </table></div>
          <p className="extras">Extras <b>{inn.extras}</b> · Total <b>{inn.runs}/{inn.wickets}</b> ({inn.overs} ov)</p>
          <div className="table-scroll"><table className="data-table">
            <thead><tr><th scope="col">Bowler</th><th scope="col">Ov</th><th scope="col">R</th><th scope="col">W</th><th scope="col">Econ</th></tr></thead>
            <tbody>{inn.bowling.length ? inn.bowling.map((b) => (
              <tr key={b.name}><td>{b.name}</td><td>{b.overs}</td><td>{b.runs}</td><td><b>{b.wickets}</b></td>
                <td>{b.balls ? (b.runs / (b.balls / 6)).toFixed(2) : '—'}</td></tr>))
              : <tr><td colSpan="5" className="muted">No bowling yet.</td></tr>}
            </tbody>
          </table></div>
          {inn.partnerships?.length > 0 && (
            <>
              <h3 className="sub-title">Partnerships</h3>
              <div className="table-scroll"><table className="data-table">
                <thead><tr><th scope="col">Wicket</th><th scope="col">Batters</th><th scope="col">Runs</th><th scope="col">Balls</th></tr></thead>
                <tbody>{inn.partnerships.map((pt) => (
                  <tr key={pt.wicket}><td>{pt.wicket}</td><td>{pt.batsmen}</td><td><b>{pt.runs}</b></td><td>{pt.balls ?? '—'}</td></tr>))}
                </tbody>
              </table></div>
            </>
          )}
          {inn.fall_of_wickets.length > 0 && (
            <p className="fow"><b>Fall of wickets:</b> {inn.fall_of_wickets.map((f) => `${f.score}-${f.wicket} (${f.batsman}, ${f.over} ov)`).join(' · ')}</p>
          )}
        </div>
      ))}
    </section>
  );
}

function Auth({ user, setUser }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: 'demo@krikbuzz.live', password: 'demo1234' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return (
    <span className="user-chip">
      <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
      <span className="user-name">{user.name}<small>{user.role}</small></span>
      <button className="btn ghost small" onClick={() => { localStorage.clear(); setUser(null); }}>Logout</button>
    </span>
  );
  async function go(path) {
    setBusy(true);
    try {
      const d = await api(path, { method: 'POST', body: JSON.stringify(form) });
      localStorage.token = d.token; localStorage.user = JSON.stringify(d.user);
      setUser(d.user); setOpen(false); setMsg('');
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="auth-wrap">
      <button className="btn light" onClick={() => setOpen(!open)} aria-expanded={open}>Login</button>
      {open && (
        <form className="auth-pop" onSubmit={(e) => e.preventDefault()} aria-label="Login or sign up">
          <label>Name<input placeholder="Name (for sign up)" autoComplete="name" value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Email<input placeholder="Email" autoComplete="email" value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label>Password<input type="password" placeholder="Password" autoComplete="current-password"
            value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          <div className="row">
            <button className="btn grow" type="submit" disabled={busy} onClick={() => go('/api/auth/login')}>
              {busy ? 'Please wait…' : 'Login'}</button>
            <button className="btn ghost grow" type="button" disabled={busy} onClick={() => go('/api/auth/signup')}>Sign up</button>
          </div>
          <small className="muted">Demo login is filled in — just tap Login.</small>
          {msg && <span className="err" role="alert">{msg}</span>}
        </form>
      )}
    </div>
  );
}

function ChatPanel({ chat, setChat, user, presence }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const boxRef = useRef(null);
  useEffect(() => { boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight }); }, [chat.length]);
  async function send() {
    if (!text.trim()) return;
    try {
      const m = await api('/api/matches/demo/chat', { method: 'POST', body: JSON.stringify({ text }) });
      setChat((prev) => (prev.some((c) => c.id === m.id) ? prev : [...prev.slice(-49), m]));
      setMsg(''); setText('');
    } catch (e) { setMsg(e.message); }
  }
  return (
    <section aria-label="Fan chat">
      <h2 className="section-title"><Icon name="chat" /> Fan chat <small className="muted">· {presence} online</small></h2>
      <div className="chatbox" ref={boxRef} aria-live="polite">
        {chat.length ? chat.map((c) => (
          <div key={c.id} className={`chat-msg ${user && c.user_name === user.name ? 'mine' : ''}`}>
            <span className="avatar small" aria-hidden="true">{initials(c.user_name)}</span>
            <div className="chat-bubble">
              <b>{c.user_name}</b>
              {c.created_at && <small className="muted"> {new Date(c.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>}
              <p>{c.text || c.body}</p>
            </div>
          </div>
        )) : <Empty>No messages yet. Say hello!</Empty>}
      </div>
      {user
        ? <div className="row composer">
            <input aria-label="Chat message" value={text} maxLength={280}
              onChange={(e) => setText(e.target.value)} placeholder="Cheer for your team…"
              onKeyDown={(e) => e.key === 'Enter' && send()} />
            <button className="btn" onClick={send} aria-label="Send message"><Icon name="send" size={16} /> Send</button>
          </div>
        : <p className="muted note">Login to chat. Abuse is auto-blocked; limit 5 messages per 10 seconds.</p>}
      {msg && <p className="err" role="alert">{msg}</p>}
    </section>
  );
}

function AIChatPanel() {
  const [q, setQ] = useState('Who is the top scorer?');
  const [history, setHistory] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function ask(question = q) {
    if (!question.trim() || busy) return;
    setBusy(true);
    try {
      const res = await api('/api/matches/demo/ask', { method: 'POST', body: JSON.stringify({ question }) });
      setHistory((h) => [...h, { question, ...res }]); setMsg('');
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  return (
    <section aria-label="Ask the match">
      <h2 className="section-title"><Icon name="spark" /> Ask the match</h2>
      <p className="muted note">Answers come only from stored match data. If the data does not have it, the AI says so.</p>
      <div className="chips">
        {['What is the score?', 'Who is the top scorer?', 'Best bowler?', 'Last over?', 'Innings summary?'].map((s) => (
          <button key={s} className="chip" onClick={() => { setQ(s); ask(s); }}>{s}</button>
        ))}
      </div>
      <div className="ask-history" aria-live="polite">
        {history.length ? history.map((h, i) => (
          <div key={i} className="ask-turn">
            <p className="ask-q">{h.question}</p>
            <div className="ask-a"><p>{h.answer}</p>
              {h.toolsCalled?.length > 0 && (
                <small className="muted">Data used: {h.toolsCalled.map((t) => `${t.name}(${JSON.stringify(t.args)})`).join(', ')}</small>)}
            </div>
          </div>
        )) : <Empty>Ask about the score, top scorer, best bowler or last over.</Empty>}
      </div>
      <div className="row composer">
        <input aria-label="Question for the AI" value={q} placeholder="Ask about this match…"
          onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} />
        {(window.SpeechRecognition || window.webkitSpeechRecognition) && (
          <button className="btn ghost" aria-label="Ask by voice" onClick={() => {
            const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
            const rec = new Rec(); rec.lang = 'en-IN';
            rec.onresult = (ev) => { const text = ev.results[0][0].transcript; setQ(text); ask(text); };
            rec.onerror = () => setMsg('Voice input did not work, please type your question.');
            rec.start();
          }}><Icon name="mic" size={16} /></button>
        )}
        <button className="btn" onClick={() => ask()} disabled={busy}>{busy ? 'Thinking…' : 'Ask'}</button>
      </div>
      {msg && <p className="err" role="alert">{msg}</p>}
    </section>
  );
}

function LeaderboardTable({ board, compact }) {
  if (!board.length) return <Empty>No points yet — predict an over to get on the board.</Empty>;
  return (
    <div className="table-scroll"><table className="data-table board">
      <thead><tr><th scope="col">#</th><th scope="col">Fan</th><th scope="col">Pts</th>
        {!compact && <><th scope="col">Correct</th><th scope="col">Accuracy</th></>}</tr></thead>
      <tbody>{board.map((u) => (
        <tr key={u.user_id}>
          <td><span className={`rank r${u.rank}`}>{u.rank}</span></td>
          <td><span className="avatar tiny" aria-hidden="true">{initials(u.name)}</span> {u.name}</td>
          <td><b>{u.points}</b></td>
          {!compact && <><td>{u.correct_predictions ?? 0}/{u.total_predictions ?? 0}</td><td>{u.accuracy ?? 0}%</td></>}
        </tr>))}
      </tbody>
    </table></div>
  );
}

function Predictions({ user, board, match, showToast }) {
  const [msg, setMsg] = useState('');
  const [mine, setMine] = useState([]);
  const [ballMine, setBallMine] = useState([]);
  const [ballMsg, setBallMsg] = useState('');
  const [picked, setPicked] = useState('');
  const target = match.next_prediction;
  const refresh = useCallback(() => {
    if (!user) return;
    api('/api/my/predictions').then(setMine).catch(() => {});
    api('/api/my/ball-predictions').then(setBallMine).catch(() => {});
  }, [user]);
  useEffect(refresh, [refresh, board, match.last_seq]);

  async function pick(bucket) {
    if (!target) return;
    try {
      await api('/api/matches/demo/predictions', {
        method: 'POST',
        body: JSON.stringify({ innings: target.innings, over: target.over, bucket }),
      });
      setPicked(bucket);
      setMsg(`Locked in: ${bucket} runs in over ${target.over + 1}. Right bucket = 10 pts, adjacent = 3 pts.`);
      showToast(`Prediction locked: ${bucket} runs`);
      refresh();
    } catch (e) { setMsg(e.message); }
  }
  async function pickBall(pickValue) {
    try {
      await api('/api/matches/demo/ball-predictions', { method: 'POST', body: JSON.stringify({ pick: pickValue }) });
      setBallMsg(`Next ball: ${pickValue}. Exact = 10 pts, boundary/wicket ball = 5 pts.`);
      refresh();
    } catch (e) { setBallMsg(e.message); }
  }

  return (
    <section aria-label="Predictions">
      <div className="predict-card">
        <h2 className="section-title"><Icon name="target" /> Predict the next over</h2>
        {target
          ? <p className="predict-q">Innings {target.innings}, over {target.over + 1} — how many runs will {match.batting_team} score?</p>
          : <Empty>No prediction open right now.</Empty>}
        {user && target
          ? <div className="picks">{BUCKETS.map((b) => (
              <button key={b} className={picked === b ? 'selected' : ''} onClick={() => pick(b)}
                aria-label={`Predict ${b} runs`} aria-pressed={picked === b}>
                <b>{b}</b><small>runs</small></button>))}</div>
          : !user && <p className="muted note">Login to predict. Free points only — no money.</p>}
        {msg && <p className="status-msg" aria-live="polite">{msg}</p>}
      </div>

      <div className="predict-card">
        <h2 className="section-title"><Icon name="live" /> Bonus: predict the next ball</h2>
        {user
          ? <div className="picks small">{BALL_PICKS.map((p) => (
              <button key={p} onClick={() => pickBall(p)} aria-label={`Predict next ball ${p}`}>{p}</button>))}</div>
          : <p className="muted note">Login to play the next-ball game.</p>}
        {ballMsg && <p className="status-msg" aria-live="polite">{ballMsg}</p>}
        {ballMine.length > 0 && (
          <ul className="history">{ballMine.slice(0, 5).map((p) => (
            <li key={p.id}>Ball #{p.for_seq}: picked {p.pick} — {p.settled ? `actual ${p.actual}, ${p.points} pts` : 'waiting…'}</li>))}
          </ul>
        )}
      </div>

      <h2 className="section-title"><Icon name="trophy" /> Leaderboard</h2>
      <LeaderboardTable board={board} />
      {mine.length > 0 && (
        <>
          <h2 className="section-title">My over predictions</h2>
          <ul className="history">{mine.slice(0, 10).map((p) => (
            <li key={p.id}>Innings {p.innings} over {p.over + 1}: {p.bucket} — {p.settled ? `${p.points} pts` : 'waiting for the over…'}</li>))}
          </ul>
        </>
      )}
    </section>
  );
}
