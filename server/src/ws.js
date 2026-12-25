import { WebSocketServer } from 'ws';
import { store, matchView, onEvent } from './app.js';

// Native WebSocket hub at /ws?matchId=<id>&since=<seq>.
// Every ball is one JSON message: { type: "ball", seq, ball, match }.
// On (re)connect, missed balls (seq > since) are replayed in order,
// synchronously, before any live ball can interleave.
export function attachWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clients = new Set();

  const send = (client, msg) => {
    if (client.ws.readyState === 1) client.ws.send(JSON.stringify(msg));
  };
  const ballMessage = (ball, match) => ({ type: 'ball', ...ball, seq: ball.seq, matchId: ball.match_id, ball, match });
  const presence = (matchId) => [...clients].filter(c => c.matchId === matchId).length;
  const broadcastPresence = (matchId) => {
    const msg = { type: 'presence', matchId, count: presence(matchId) };
    for (const c of clients) if (c.matchId === matchId) send(c, msg);
  };

  const unsubscribe = onEvent((msg) => {
    for (const client of clients) {
      if (msg.type === 'ball' && msg.matchId === client.matchId) {
        if (msg.seq > client.lastSeq) { send(client, ballMessage(msg.ball, msg.match)); client.lastSeq = msg.seq; }
      } else if (msg.type === 'chat' && msg.matchId === client.matchId) {
        send(client, { type: 'chat', matchId: msg.matchId, message: msg.message });
      } else if (msg.type === 'leaderboard' && msg.matchId === client.matchId) {
        send(client, { type: 'leaderboard', matchId: msg.matchId, leaderboard: msg.leaderboard });
      } else if (msg.type === 'commentary' && msg.matchId === client.matchId) {
        send(client, { type: 'commentary', matchId: msg.matchId, seq: msg.seq, ball: msg.ball });
      } else if (msg.type === 'innings_summary' && msg.matchId === client.matchId) {
        send(client, { type: 'innings_summary', matchId: msg.matchId, summary: msg.summary });
      } else if (msg.type === 'matches') {
        send(client, { type: 'matches', matches: msg.matches });
      }
    }
  });
  wss.on('close', unsubscribe);

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const since = Number(url.searchParams.get('since')) || 0;
    const match = store.matches.find(m => m.id === matchId);
    if (!match) { ws.close(4404, 'Match not found'); return; }
    const client = { ws, matchId, lastSeq: since };
    clients.add(client);
    // Replay first, in seq order; live events queue behind this loop
    // because JavaScript runs it to completion before the next tick.
    for (const ball of match.balls.filter(b => b.seq > since)) {
      send(client, ballMessage(ball, matchView(match)));
      client.lastSeq = ball.seq;
    }
    broadcastPresence(matchId);
    ws.on('close', () => { clients.delete(client); broadcastPresence(matchId); });
    ws.on('error', () => { clients.delete(client); });
  });

  return wss;
}
