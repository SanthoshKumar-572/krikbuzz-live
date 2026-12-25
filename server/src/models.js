import mongoose from 'mongoose';
// Mongoose schemas mirror the in-memory store. If MONGODB_URI is set we
// connect (see index.js); the demo runs on the in-memory store so the live
// link works with zero setup and never dies waiting on a database.
const s = (o) => new mongoose.Schema(o, { timestamps: true });
export const User = mongoose.models.User || mongoose.model('User', s({ name: String, email: { type: String, unique: true }, password_hash: String, role: { type: String, enum: ['fan', 'admin'], default: 'fan' } }));
export const Match = mongoose.models.Match || mongoose.model('Match', s({ _id: String, team_a: String, team_b: String, status: String, venue: String, starts_at: Date, current_innings: Number, target: Number, ball_seq: Number, loop: Number }));
export const Innings = mongoose.models.Innings || mongoose.model('Innings', s({ match_id: String, number: Number, batting_team: String, runs: Number, wickets: Number, legal_balls: Number, extras: Number }));
export const Ball = mongoose.models.Ball || mongoose.model('Ball', s({ seq: { type: Number, index: true }, match_id: String, innings_id: String, innings: Number, over: Number, ball: Number, legal: Boolean, batsman: String, bowler: String, runs: Number, is_wicket: Boolean, wicket_type: String, commentary: String, loop: Number }));
export const Prediction = mongoose.models.Prediction || mongoose.model('Prediction', s({ user_id: String, match_id: String, innings: Number, over: Number, bucket: String, points: Number, settled: Boolean, loop: Number }));
export const ChatMessage = mongoose.models.ChatMessage || mongoose.model('ChatMessage', s({ match_id: String, user_id: String, text: String, flagged: Boolean, flag_reason: String }));
