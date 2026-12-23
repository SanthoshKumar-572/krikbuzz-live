import 'dotenv/config';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import { createApp, seedDemoUser, tick, store, matchView, onEvent, leaderboard, emitEvent } from './app.js';
import { moderate } from './ai.js';
import jwt from 'jsonwebtoken';
import { attachWebSocket } from './ws.js';

const PORT = process.env.PORT || 4000;
if (process.env.MONGODB_URI) {
  mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('MongoDB connected'))
    .catch(e => console.warn('MongoDB unavailable, using in-memory store:', e.message));
}
await seedDemoUser();

const app = createApp();
const server = http.createServer(app);

// Contract transport: native WebSocket at /ws?matchId=<id>&since=<seq>
attachWebSocket(server);

// Legacy transport kept working: Socket.IO rooms.
const io = new Server(server, { cors: { origin: true, credentials: true } });
onEvent((msg) => {
  const room = `match:${msg.matchId}`;
  if (msg.type === 'ball') {
    io.to(room).emit('ball', { ball: msg.ball, match: msg.match });
    io.to(room).emit('ball_update', { type: 'ball', seq: msg.seq, ball: msg.ball, match: msg.match });
    io.to(room).emit('score_update', msg.match);
  }
  else if (msg.type === 'chat') { io.to(room).emit('chat', msg.message); io.to(room).emit('chat_message', msg.message); }
  else if (msg.type === 'leaderboard') { io.to(room).emit('leaderboard', msg.leaderboard); io.to(room).emit('leaderboard_update', msg.leaderboard); }
  else if (msg.type === 'prediction_result') io.to(room).emit('prediction_result', msg);
  else if (msg.type === 'commentary') io.to(room).emit('commentary', msg.ball);
  else if (msg.type === 'matches') io.emit('matches', msg.matches);
});
const presence = new Map();
const socketChatTimes = new Map();
function socketUser(socket) {
  try {
    const payload = jwt.verify(socket.handshake.auth?.token || '', process.env.JWT_SECRET || 'dev-secret-change-me');
    return store.users.find(u => u.id === payload.id) || null;
  } catch { return null; }
}
io.on('connection', (socket) => {
  const joinMatch = ({ matchId = 'demo', lastBallId = 0, since = 0 } = {}) => {
    socket.join(`match:${matchId}`);
    socket.data.matchId = matchId;
    presence.set(matchId, (presence.get(matchId) || 0) + 1);
    io.to(`match:${matchId}`).emit('presence', presence.get(matchId));
    io.to(`match:${matchId}`).emit('presence_update', { matchId, count: presence.get(matchId) });
    const m = store.matches.find(x => x.id === matchId);
    if (m && lastBallId) socket.emit('catchup', m.balls.filter(b => b.seq > lastBallId));
    if (m) socket.emit('match', matchView(m));
    socket.emit('leaderboard', leaderboard(matchId));
    socket.emit('leaderboard_update', leaderboard(matchId));
    const missed = m ? m.balls.filter(b => b.seq > (since || lastBallId || 0)) : [];
    if (since || lastBallId) for (const b of missed)
      socket.emit('ball_update', { type: 'ball', seq: b.seq, ball: b, match: matchView(m) });
  };
  socket.on('join', joinMatch);
  socket.on('join_match', joinMatch);
  socket.on('leave_match', ({ matchId = 'demo' } = {}) => socket.leave(`match:${matchId}`));
  socket.on('send_chat', ({ matchId = 'demo', text = '' } = {}) => {
    const user = socketUser(socket);
    if (!user) return socket.emit('chat_error', { status: 401, error: 'Login required' });
    const body = String(text).trim();
    if (!body) return socket.emit('chat_error', { status: 400, error: 'Message required' });
    const now = Date.now();
    const recent = (socketChatTimes.get(user.id) || []).filter(t => now - t < 10000);
    if (recent.length >= 5) return socket.emit('chat_error', { status: 429, error: 'Rate limit: 5 messages per 10 seconds' });
    const mod = moderate(body);
    if (mod.flagged) return socket.emit('chat_error', { status: 422, error: mod.flag_reason });
    recent.push(now); socketChatTimes.set(user.id, recent);
    const msg = { id: store.nextChat++, match_id: matchId, user_id: user.id, user_name: user.name,
      text: body, body, flagged: false, flag_reason: null, created_at: new Date().toISOString() };
    store.chat.push(msg);
    emitEvent('chat', { matchId, message: msg });
  });
  socket.on('submit_prediction', () =>
    socket.emit('prediction_error', { status: 400, error: 'Use POST /api/matches/:id/predictions {innings, over, bucket}' }));
  socket.on('disconnect', () => {
    const id = socket.data.matchId;
    if (id) { presence.set(id, Math.max(0, (presence.get(id) || 1) - 1)); io.to(`match:${id}`).emit('presence', presence.get(id));
      io.to(`match:${id}`).emit('presence_update', { matchId: id, count: presence.get(id) }); }
  });
});

// Serve built client in production (single live link).
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
app.use(express.static(dist));
app.get('*', (req, res, next) => req.path.startsWith('/api') || req.path.startsWith('/ws')
  ? next() : res.sendFile(path.join(dist, 'index.html'), (e) => e && next()));

server.listen(PORT, () => console.log(`Krikbuzz Live on http://localhost:${PORT}`));
// Demo match: a ball at least every 3 seconds, looping forever.
setInterval(() => { try { tick(); } catch (e) { console.error(e); } }, 3000);
try { tick(); } catch (e) { console.error(e); }
