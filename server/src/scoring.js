// Prediction scoring. Current contract: predict the runs bucket for an
// over ("0-5", "6-10", "11+"). Right bucket = 10, adjacent bucket = 3.
export const BUCKETS = ['0-5', '6-10', '11+'];
export function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}
export function scoreBucketPrediction(bucket, overRuns) {
  const picked = BUCKETS.indexOf(bucket);
  const actual = BUCKETS.indexOf(bucketForRuns(overRuns));
  if (picked < 0) return 0;
  if (picked === actual) return 10;
  if (Math.abs(picked - actual) === 1) return 3;
  return 0;
}
// Legacy per-ball scoring, kept for compatibility.
export function scorePrediction(pick, outcome) {
  const p = String(pick).toUpperCase();
  const o = String(outcome).toUpperCase();
  if (p === o) return 10;
  const boundaryOrWicket = ['4', '6', 'W'];
  if (boundaryOrWicket.includes(p) && boundaryOrWicket.includes(o)) return 5;
  return 0;
}
export function outcomeOf(ball) {
  return ball.is_wicket ? 'W' : String(ball.runs);
}

// Extra next-ball game (long-spec): exact = 10; wrong pick still earns 5
// when the actual ball is a boundary or wicket; otherwise 0.
export function scoreBallPrediction(pick, outcome) {
  const p = String(pick).toUpperCase(), o = String(outcome).toUpperCase();
  if (p === o) return 10;
  return ['4','6','W'].includes(o) ? 5 : 0;
}
