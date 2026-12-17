// REST API. Sections map to the 12 subsystems (SS1..SS12).
const express = require('express'), cors = require('cors'), jwt = require('jsonwebtoken'), bcrypt = require('bcryptjs'), path = require('path');
const { db, seed, addDays, today } = require('./db');
const L = require('./logic');
seed();
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.error('Missing JWT_SECRET. Set a strong, private JWT_SECRET in the hosting provider.');
  process.exit(1);
}
const SECRET = process.env.JWT_SECRET || 'learnpath-dev-secret';
const app = express(); app.use(cors()); app.use(express.json());
const r = express.Router();
const wrap = f => (q, s) => { try { f(q, s); } catch (e) { s.status(400).json({ error: e.message }); } };
const sign = u => ({ token: jwt.sign({ uid: u.id }, SECRET, { expiresIn: '7d' }), user: { id: u.id, name: u.name, email: u.email } });

// ---- SS1 Identity (FR-1, FR-2)
r.post('/auth/register', wrap((q, s) => {
  const { email, password, name } = q.body;
  if (!email || !password || !name) throw new Error('Name, email and password are required');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw new Error('Email already registered');
  const id = db.prepare('INSERT INTO users(email,password,name) VALUES(?,?,?)').run(email, bcrypt.hashSync(password, 8), name).lastInsertRowid;
  s.json(sign(L.user(id)));
}));
r.post('/auth/login', wrap((q, s) => {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(q.body.email);
  if (!u || !bcrypt.compareSync(q.body.password || '', u.password)) throw new Error('Wrong email or password');
  s.json(sign(u));
}));
r.post('/auth/reset', wrap((q, s) => { // simulation: sets the new password directly
  const u = db.prepare('SELECT id FROM users WHERE email=?').get(q.body.email);
  if (!u) throw new Error('No account with this email');
  db.prepare('UPDATE users SET password=? WHERE id=?').run(bcrypt.hashSync(q.body.password, 8), u.id); s.json({ ok: true });
}));
r.post('/auth/logout', (q, s) => s.json({ ok: true }));
r.use((q, s, n) => { try { q.uid = jwt.verify((q.headers.authorization || '').slice(7), SECRET).uid; n(); } catch { s.status(401).json({ error: 'Please log in' }); } });
r.get('/profile', (q, s) => { const { password, ...u } = L.user(q.uid); s.json(u); });
r.put('/profile', wrap((q, s) => { const b = q.body; db.prepare('UPDATE users SET name=COALESCE(?,name),major=COALESCE(?,major),year=COALESCE(?,year),sleep=COALESCE(?,sleep),wake=COALESCE(?,wake) WHERE id=?').run(b.name ?? null, b.major ?? null, b.year ?? null, b.sleep ?? null, b.wake ?? null, q.uid); s.json({ ok: true }); }));

// ---- SS2 Availability (FR-3, FR-4)
r.get('/availability', (q, s) => s.json({ busy: db.prepare('SELECT day,hour FROM busy WHERE user_id=?').all(q.uid), freeHours: L.weeklyFreeHours(q.uid) }));
r.put('/availability', wrap((q, s) => {
  db.prepare('DELETE FROM busy WHERE user_id=?').run(q.uid);
  q.body.busy.forEach(b => db.prepare('INSERT OR IGNORE INTO busy VALUES(?,?,?)').run(q.uid, b.day, b.hour)); s.json({ freeHours: L.weeklyFreeHours(q.uid) });
}));
const conflicts = uid => db.prepare("SELECT s.*,e.title event FROM sessions s JOIN events e ON e.user_id=s.user_id AND e.date=s.date AND e.hour=s.hour WHERE s.user_id=? AND s.status='Planned'").all(uid);
r.get('/calendar', (q, s) => s.json({ events: db.prepare('SELECT * FROM events WHERE user_id=? ORDER BY date,hour').all(q.uid), conflicts: conflicts(q.uid) }));
r.post('/calendar/import', wrap((q, s) => { // simulated Google Calendar import
  const mock = [['Team meeting', 1, 16], ['Dentist', 2, 17], ['Family dinner', 3, 19], ['Gym', 4, 16], ['Project demo', 5, 15]];
  db.prepare('DELETE FROM events WHERE user_id=?').run(q.uid);
  mock.forEach(([t, d, h]) => db.prepare('INSERT INTO events(user_id,title,date,hour) VALUES(?,?,?,?)').run(q.uid, t, addDays(today(), d), h));
  s.json({ imported: mock.length, conflicts: conflicts(q.uid) });
}));
r.post('/calendar/resolve', wrap((q, s) => {
  const c = conflicts(q.uid); c.forEach(x => db.prepare("UPDATE sessions SET status='Rescheduled' WHERE id=?").run(x.id));
  c.forEach(x => { for (let i = 0; i < 14; i++) { const d = addDays(today(), i), h = L.freeSlots(q.uid, d)[0]; if (h !== undefined) { db.prepare('INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes) VALUES(?,?,?,?,?,?)').run(q.uid, x.topic_id, x.subject_id, d, h, x.minutes); break; } } });
  s.json({ resolved: c.length });
}));

// ---- SS3/SS4/SS7 generic CRUD: subjects, topics, grades, exams (SS9), sessions (SS11)
function crud(base, table, cols, scope, parent) {
  const sel = `SELECT * FROM ${table} WHERE ${scope}`;
  r.post(base, wrap((q, s) => {
    if (parent && !db.prepare(`SELECT 1 FROM ${parent[1]} WHERE id=? AND ${parent[2]}`).get(q.body[parent[0]], q.uid)) throw new Error('Not allowed');
    const c = cols.filter(k => k !== 'user_id'), v = c.map(k => (typeof q.body[k] === 'object' && q.body[k] !== null ? JSON.stringify(q.body[k]) : q.body[k] ?? null));
    const all = table === 'subjects' || table === 'exams' || table === 'sessions' ? ['user_id', ...c] : c, vals = all[0] === 'user_id' ? [q.uid, ...v] : v;
    s.json({ id: db.prepare(`INSERT INTO ${table}(${all}) VALUES(${all.map(() => '?')})`).run(...vals).lastInsertRowid });
  }));
  r.put(base + '/:id', wrap((q, s) => {
    const k = cols.filter(c => c in q.body && c !== 'user_id');
    if (k.length) db.prepare(`UPDATE ${table} SET ${k.map(c => c + '=?')} WHERE id=? AND id IN (SELECT id FROM (${sel}))`).run(...k.map(c => (typeof q.body[c] === 'object' && q.body[c] !== null ? JSON.stringify(q.body[c]) : q.body[c])), q.params.id, q.uid);
    s.json({ ok: true });
  }));
  r.delete(base + '/:id', wrap((q, s) => { db.prepare(`DELETE FROM ${table} WHERE id=? AND id IN (SELECT id FROM (${sel}))`).run(q.params.id, q.uid); s.json({ ok: true }); }));
}
const OWN_TOPIC = 'subject_id IN (SELECT id FROM subjects WHERE user_id=?)';
crud('/subjects', 'subjects', ['name', 'doctor', 'credits', 'target'], 'user_id=?');
crud('/topics', 'topics', ['subject_id', 'name', 'ord', 'status', 'difficulty', 'est', 'prereq', 'reviewed'], OWN_TOPIC, ['subject_id', 'subjects', 'user_id=?']);
crud('/exams', 'exams', ['subject_id', 'title', 'date', 'topics'], 'user_id=?', ['subject_id', 'subjects', 'user_id=?']);
crud('/sessions', 'sessions', ['topic_id', 'subject_id', 'date', 'hour', 'minutes', 'kind'], 'user_id=?', ['subject_id', 'subjects', 'user_id=?']);
r.get('/subjects', (q, s) => s.json(L.subjectsRanked(q.uid).map(sub => {
  const T = L.allTopics(q.uid).filter(t => t.subject_id === sub.id), g = db.prepare('SELECT AVG(score) a FROM grades WHERE topic_id IN (SELECT id FROM topics WHERE subject_id=?)').get(sub.id).a;
  const done = T.filter(t => t.status === 'Done').length;
  return { ...sub, topicCount: T.length, doneCount: done, progress: T.length ? Math.round(done * 100 / T.length) : 0, avgGrade: g == null ? null : Math.round(g) };
})));
r.get('/subjects/:id', wrap((q, s) => {
  const sub = L.subjectsRanked(q.uid).find(x => x.id == q.params.id); if (!sub) throw new Error('Not found');
  const topics = L.allTopics(q.uid).filter(t => t.subject_id == sub.id).map(t => ({ ...t, grades: db.prepare('SELECT * FROM grades WHERE topic_id=?').all(t.id), remainingMin: 0 }));
  s.json({ ...sub, topics });
}));
// SS7 grades (FR-13): score < 60 auto-marks topic Hard (FR-8)
r.post('/grades', wrap((q, s) => {
  const { topic_id, title, score } = q.body;
  if (!db.prepare(`SELECT 1 FROM topics WHERE id=? AND ${OWN_TOPIC}`).get(topic_id, q.uid)) throw new Error('Not allowed');
  db.prepare('INSERT INTO grades(topic_id,title,score,date) VALUES(?,?,?,?)').run(topic_id, title || 'Quiz', score, today());
  db.prepare('UPDATE topics SET reviewed=?,difficulty=CASE WHEN ?<60 THEN \'Hard\' ELSE difficulty END WHERE id=?').run(today(), score, topic_id); s.json({ ok: true });
}));
r.delete('/grades/:id', (q, s) => { db.prepare(`DELETE FROM grades WHERE id=? AND topic_id IN (SELECT id FROM topics WHERE ${OWN_TOPIC})`).run(q.params.id, q.uid); s.json({ ok: true }); });

// ---- SS5 Cognitive profiling (FR-9, FR-10)
r.get('/cognitive', (q, s) => s.json(L.lastCog(q.uid) || null));
r.post('/cognitive', wrap((q, s) => {
  const { memCorrect, memTotal, concCorrect, concTotal, avgMs } = q.body, hour = new Date().getHours(), period = hour < 15 ? 'Morning' : 'Night';
  const memory = Math.round(100 * memCorrect / memTotal), speed = Math.max(0, Math.min(100, 100 - (avgMs - 400) / 12));
  const conc = Math.round(0.7 * 100 * concCorrect / concTotal + 0.3 * speed), avg = (memory + conc) / 2, rec = avg >= 80 ? 90 : avg >= 60 ? 60 : avg >= 40 ? 45 : 30;
  db.prepare('INSERT INTO cog(user_id,memory,conc,rec,peak,date,period) VALUES(?,?,?,?,?,?,?)').run(q.uid, memory, conc, rec, period, today(), period);
  const best = db.prepare('SELECT period FROM cog WHERE user_id=? ORDER BY conc DESC LIMIT 1').get(q.uid).period;
  db.prepare('UPDATE cog SET peak=? WHERE user_id=?').run(best, q.uid); s.json(L.lastCog(q.uid));
}));

// ---- SS9/SS10 exams read
r.get('/exams', (q, s) => s.json(L.exams(q.uid)));

// ---- SS11/SS12 sessions + schedule
r.get('/sessions', (q, s) => {
  L.markMissed(q.uid);
  s.json(db.prepare('SELECT s.*,t.name topic,sub.name subject FROM sessions s LEFT JOIN topics t ON t.id=s.topic_id LEFT JOIN subjects sub ON sub.id=s.subject_id WHERE s.user_id=? AND s.status!=\'Rescheduled\' ORDER BY date,hour').all(q.uid));
});
r.patch('/sessions/:id', wrap((q, s) => {
  const { status, doneMinutes } = q.body, ses = db.prepare('SELECT * FROM sessions WHERE id=? AND user_id=?').get(q.params.id, q.uid); if (!ses) throw new Error('Not found');
  const rem = status === 'Partial' ? Math.max(0, ses.minutes - (doneMinutes || 0)) : 0;
  db.prepare('UPDATE sessions SET status=?,remaining=? WHERE id=?').run(status, rem, ses.id);
  if (status === 'Done' || status === 'Partial') L.recalibrate(ses.topic_id, ses.minutes, status === 'Done' ? (doneMinutes || ses.minutes) : doneMinutes);
  s.json({ remaining: rem });
}));
r.post('/schedule/generate', (q, s) => s.json(L.generate(q.uid)));
r.post('/schedule/reschedule', (q, s) => s.json(L.reschedule(q.uid)));
r.post('/schedule/remedial', (q, s) => s.json(L.remedial(q.uid)));
r.post('/schedule/emergency', wrap((q, s) => { // SS12 FR-24
  const { from, to } = q.body, span = L.daysBetween(from, to) + 1, blocked = Array.from({ length: span }, (_, i) => addDays(from, i));
  s.json(L.generate(q.uid, from < today() ? today() : from, span + 7, blocked));
}));

// ---- Dashboard + Analytics (SS7/SS8/SS11)
r.get('/dashboard', (q, s) => {
  L.markMissed(q.uid);
  const t = today(), ses = db.prepare('SELECT s.*,t.name topic,sub.name subject FROM sessions s LEFT JOIN topics t ON t.id=s.topic_id LEFT JOIN subjects sub ON sub.id=s.subject_id WHERE s.user_id=? AND date=? ORDER BY hour').all(q.uid, t);
  const doneMin = ses.reduce((a, x) => a + (x.status === 'Done' ? x.minutes : x.status === 'Partial' ? x.minutes - x.remaining : 0), 0), planned = ses.reduce((a, x) => a + (x.status === 'Skipped' ? 0 : x.minutes), 0);
  const ex = L.exams(q.uid), weekPlanned = db.prepare("SELECT COALESCE(SUM(minutes),0) m FROM sessions WHERE user_id=? AND status='Planned' AND date>=? AND date<?").get(q.uid, t, addDays(t, 7)).m / 60, free = L.weeklyFreeHours(q.uid);
  s.json({ user: L.user(q.uid).name, hoursDone: +(doneMin / 60).toFixed(1), hoursPlanned: +(planned / 60).toFixed(1), tasksDone: ses.filter(x => x.status === 'Done').length, tasksTotal: ses.length, subjects: L.subjectsRanked(q.uid).length, exams: ex.length, plan: ses, deadlines: ex.slice(0, 5), weak: L.allTopics(q.uid).filter(x => x.cls === 'Weak'), overload: weekPlanned > free, weekPlanned, free });
});
r.get('/analytics', (q, s) => {
  const T = L.allTopics(q.uid), subs = L.subjectsRanked(q.uid).map(x => { const t = T.filter(y => y.subject_id === x.id); return { id: x.id, name: x.name, progress: t.length ? Math.round(100 * t.filter(y => y.status === 'Done').length / t.length) : 0, avg: (() => { const g = t.filter(y => y.mastery != null); return g.length ? Math.round(g.reduce((a, y) => a + y.mastery, 0) / g.length) : null; })() }; });
  const weak = T.filter(t => t.cls === 'Weak').map(t => { const pre = T.find(x => x.id === t.prereq); return { ...t, prereqWeak: pre && pre.cls === 'Weak' ? pre.name : null, planned: !!db.prepare("SELECT 1 FROM sessions WHERE topic_id=? AND kind='remedial' AND status='Planned'").get(t.id) }; });
  s.json({ overall: T.length ? Math.round(100 * T.filter(t => t.status === 'Done').length / T.length) : 0, subjects: subs, topics: T, remedial: weak });
});

app.get('/health', (_q, s) => s.status(200).json({ ok: true, service: 'learnpath-api' }));
app.use('/api', r);
const dist = path.join(__dirname, '../client/dist');
app.use(express.static(dist)); app.get('*', (q, s) => s.sendFile(path.join(dist, 'index.html'), e => e && s.status(404).send('Run the client with npm run dev')));
app.listen(process.env.PORT || 4000, () => console.log('LearnPath API on :' + (process.env.PORT || 4000)));
