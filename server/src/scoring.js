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
