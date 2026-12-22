// AI commentary + Ask-the-AI tools. Gemini is used when GEMINI_API_KEY is set;
// a template fallback always keeps the feed running if the LLM is down/absent.
const TEMPLATES = {
  W: (b) => `WICKET! ${b.bowler} strikes, ${b.batsman} has to walk back. The crowd goes silent!`,
  6: (b) => `SIX! ${b.batsman} launches ${b.bowler} into the stands. Huge hit!`,
  4: (b) => `FOUR! ${b.batsman} finds the gap off ${b.bowler}, races to the boundary.`,
  0: (b) => `Dot ball. ${b.bowler} keeps it tight, ${b.batsman} can't get it away.`,
  1: (b) => `${b.batsman} nudges ${b.bowler} away for a single.`,
  2: (b) => `Two runs, good running between the wickets by ${b.batsman}.`,
  3: (b) => `Three runs! Brilliant chase in the deep saves the boundary.`,
};
export function templateCommentary(ball) {
  const key = ball.is_wicket ? 'W' : ball.runs;
  return (TEMPLATES[key] || TEMPLATES[1])(ball);
}
export async function aiCommentary(ball) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return templateCommentary(ball);
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`, {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: `One exciting line of cricket commentary: ${ball.bowler} to ${ball.batsman}, result ${ball.is_wicket ? 'WICKET' : ball.runs + ' runs'}, score ${ball.score_after}.` }] }] }),
    });
    clearTimeout(t);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || templateCommentary(ball);
  } catch { return templateCommentary(ball); }
}

// Local moderation classifier: deterministic and instant, so abusive chat
// is blocked (HTTP 422) without waiting on a remote LLM.
const BANNED_WORDS = ['abuseword', 'fuck', 'fucking', 'shit', 'bitch', 'bastard', 'asshole', 'dickhead', 'motherfucker'];
const BANNED_PHRASES = ['spamlink', 'free money', 'click here to win', 'earn money fast', 'bet now'];
export function moderate(body) {
  const low = ` ${String(body).toLowerCase()} `;
  const hit = BANNED_WORDS.some(w => new RegExp(`\\b${w}\\b`).test(low)) ||
    BANNED_PHRASES.some(w => low.includes(w)) || /https?:\/\//.test(low);
  if (hit) return { flagged: true, flag_reason: 'Blocked by AI moderation: abusive or spam content' };
  if (/(.)\1{9,}/.test(body)) return { flagged: true, flag_reason: 'Blocked by AI moderation: spam (repeated characters)' };
  return { flagged: false, flag_reason: null };
}
