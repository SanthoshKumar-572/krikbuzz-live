// Self-built ball simulator. Weighted outcomes look like a T20 innings:
// dots and singles are common, boundaries regular, wickets occasional.
const OUTCOMES = [
  { runs: 0, w: 30 }, { runs: 1, w: 32 }, { runs: 2, w: 12 },
  { runs: 3, w: 2 }, { runs: 4, w: 13 }, { runs: 6, w: 6 },
  { runs: 0, w: 5, wicket: true },
];
export function randomOutcome(rand = Math.random) {
  const total = OUTCOMES.reduce((a, o) => a + o.w, 0);
  let r = rand() * total;
  for (const o of OUTCOMES) { r -= o.w; if (r <= 0) return o; }
  return OUTCOMES[0];
}
export const TEAMS = {
  India: ['Rohit Sharma','Shubman Gill','Virat Kohli','Shreyas Iyer','KL Rahul','Hardik Pandya','Ravindra Jadeja','Axar Patel','Kuldeep Yadav','Jasprit Bumrah','Mohammed Siraj'],
  Australia: ['Travis Head','David Warner','Steve Smith','Marnus Labuschagne','Glenn Maxwell','Marcus Stoinis','Alex Carey','Pat Cummins','Mitchell Starc','Adam Zampa','Josh Hazlewood'],
};
export function newInnings(number, battingTeam) {
  return { id: `inn-${Date.now()}-${number}`, number, batting_team: battingTeam, runs: 0, wickets: 0, balls: 0, extras: 0,
    batting: TEAMS[battingTeam].map(name => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: '' })),
    bowling: {}, fall_of_wickets: [] };
}
export function oversText(balls) { return `${Math.floor(balls / 6)}.${balls % 6}`; }
export function runRate(runs, balls) { return balls ? +(runs / (balls / 6)).toFixed(2) : 0; }

// Bowl one ball into `match`. Returns the ball, or null if innings/match ended
// and a fresh state was started (looping demo).
export function bowlBall(match, rand = Math.random) {
  const inn = match.innings[match.current_innings - 1];
  const bowlingTeam = inn.batting_team === match.team_a ? match.team_b : match.team_a;
  const strikerIdx = Math.min(inn.wickets + (inn.balls % 2), 10);
  const batsman = inn.batting[strikerIdx].out ? inn.batting.find(b => !b.out) : inn.batting[strikerIdx];
  const bowlerName = TEAMS[bowlingTeam][10 - (Math.floor(inn.balls / 6) % 5)];
  const o = randomOutcome(rand);
  inn.balls += 1;
  const over_number = Math.floor((inn.balls - 1) / 6);
  const ball_number = ((inn.balls - 1) % 6) + 1;
  inn.bowling[bowlerName] ||= { name: bowlerName, balls: 0, runs: 0, wickets: 0 };
  inn.bowling[bowlerName].balls += 1;
  batsman.balls += 1;
  let wicket_type = null;
  if (o.wicket) {
    inn.wickets += 1; batsman.out = true; wicket_type = 'bowled';
    batsman.dismissal = `b ${bowlerName}`;
    inn.bowling[bowlerName].wickets += 1;
    inn.fall_of_wickets.push({ score: inn.runs, wicket: inn.wickets, batsman: batsman.name, over: oversText(inn.balls) });
  } else {
    inn.runs += o.runs; batsman.runs += o.runs;
    if (o.runs === 4) batsman.fours += 1;
    if (o.runs === 6) batsman.sixes += 1;
    inn.bowling[bowlerName].runs += o.runs;
  }
  const seq = ++match.ballSeq; // monotonic across loops: reconnect replay key
  const ball = { id: seq, seq, match_id: match.id, matchId: match.id, innings_id: inn.id,
    innings: inn.number, innings_number: inn.number,
    over: over_number, over_number, ball: ball_number, ball_number, legal: true,
    batsman: batsman.name, batter: batsman.name, bowler: bowlerName,
    runs: o.wicket ? 0 : o.runs, is_wicket: !!o.wicket, wicket: !!o.wicket, wicket_type,
    loop: match.loop || 1, commentary: '',
    score_after: `${inn.runs}/${inn.wickets}`, created_at: new Date().toISOString() };
  match.balls.push(ball);
  if (match.balls.length > 600) match.balls = match.balls.slice(-600);

  const inningsDone = inn.wickets >= 10 || inn.balls >= 120 ||
    (match.current_innings === 2 && match.target && inn.runs >= match.target);
  if (inningsDone) {
    if (match.current_innings === 1) {
      match.target = inn.runs + 1;
      match.current_innings = 2;
      match.innings.push(newInnings(2, bowlingTeam));
    } else {
      // Match over -> reset for the next loop so `demo` is always live.
      match.result = inn.runs >= match.target ? `${inn.batting_team} won` : `${match.innings[0].batting_team} won by ${match.target - 1 - inn.runs} runs`;
      match.innings = [newInnings(1, match.team_a)];
      match.current_innings = 1; match.target = null; match.loop += 1;
    }
  }
  return ball;
}
export function createDemoMatch() {
  return { id: 'demo', team_a: 'India', team_b: 'Australia', status: 'live',
    venue: 'Wankhede Stadium, Mumbai', starts_at: new Date().toISOString(),
    current_innings: 1, target: null, innings: [newInnings(1, 'India')],
    balls: [], ballSeq: 0, loop: 1, result: null };
}
