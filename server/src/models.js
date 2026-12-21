import mongoose from 'mongoose';
// Mongoose schemas mirror the in-memory store. If MONGODB_URI is set we
// connect (see index.js); the demo runs on the in-memory store so the live
// link works with zero setup and never dies waiting on a database.
const s = (o) => new mongoose.Schema(o, { timestamps: true });
export const User = mongoose.models.User || mongoose.model('User', s({ name: String, email: { type: String, unique: true }, password_hash: String }));
export const Match = mongoose.models.Match || mongoose.model('Match', s({ _id: String, team_a: String, team_b: String, status: String, venue: String, starts_at: Date, current_innings: Number, target: Number }));
export const Innings = mongoose.models.Innings || mongoose.model('Innings', s({ match_id: String, number: Number, batting_team: String, runs: Number, wickets: Number, overs: Number, extras: Number }));
export const Ball = mongoose.models.Ball || mongoose.model('Ball', s({ match_id: String, innings_id: String, over_number: Number, ball_number: Number, batsman: String, bowler: String, runs: Number, is_wicket: Boolean, wicket_type: String, commentary: String }));
export const Prediction = mongoose.models.Prediction || mongoose.model('Prediction', s({ user_id: String, match_id: String, over_number: Number, ball_number: Number, pick: String, points: Number }));
export const ChatMessage = mongoose.models.ChatMessage || mongoose.model('ChatMessage', s({ match_id: String, user_id: String, body: String, flagged: Boolean, flag_reason: String }));
