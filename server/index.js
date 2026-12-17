// REST API for LearnPath. The API is deployed separately from the Vite frontend.
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { db, initDatabase, addDays, today } = require('./db');
const L = require('./logic');

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('Missing JWT_SECRET. Configure it in the Vercel API project.');
}
const SECRET = process.env.JWT_SECRET || 'learnpath-dev-secret';
const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const router = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const sign = user => ({
  token: jwt.sign({ uid: user.id }, SECRET, { expiresIn: '7d' }),
  user: { id: user.id, name: user.name, email: user.email }
});
const conflicts = async uid => db.prepare(
  "SELECT s.*,e.title event FROM sessions s JOIN events e ON e.user_id=s.user_id AND e.date=s.date AND e.hour=s.hour WHERE s.user_id=? AND s.status='Planned'"
).all(uid);

// Public authentication routes
router.post('/auth/register', wrap(async (req, res) => {
  const { email, password, name } = req.body;
  if (!email || !password || !name) throw new Error('Name, email and password are required');
  const existing = await db.prepare('SELECT 1 FROM users WHERE email=?').get(email);
  if (existing) throw new Error('Email already registered');
  const inserted = await db.prepare('INSERT INTO users(email,password,name) VALUES(?,?,?)')
    .run(email, bcrypt.hashSync(password, 8), name);
  res.json(sign(await L.user(inserted.lastInsertRowid)));
}));

router.post('/auth/login', wrap(async (req, res) => {
  const user = await db.prepare('SELECT * FROM users WHERE email=?').get(req.body.email);
  if (!user || !bcrypt.compareSync(req.body.password || '', user.password)) throw new Error('Wrong email or password');
  res.json(sign(user));
}));

router.post('/auth/reset', wrap(async (req, res) => {
  const user = await db.prepare('SELECT id FROM users WHERE email=?').get(req.body.email);
  if (!user) throw new Error('No account with this email');
  await db.prepare('UPDATE users SET password=? WHERE id=?')
    .run(bcrypt.hashSync(req.body.password, 8), user.id);
  res.json({ ok: true });
}));

router.post('/auth/logout', (_req, res) => res.json({ ok: true }));

// All remaining routes require a valid JWT.
router.use((req, res, next) => {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    req.uid = jwt.verify(token, SECRET).uid;
    next();
  } catch {
    res.status(401).json({ error: 'Please log in' });
  }
});

// SS1 Identity
router.get('/profile', wrap(async (req, res) => {
  const { password, ...user } = await L.user(req.uid);
  if (!user.id) return res.status(404).json({ error: 'User not found' });
  res.json(user);
}));

router.put('/profile', wrap(async (req, res) => {
  const body = req.body;
  await db.prepare('UPDATE users SET name=COALESCE(?,name),major=COALESCE(?,major),year=COALESCE(?,year),sleep=COALESCE(?,sleep),wake=COALESCE(?,wake) WHERE id=?')
    .run(body.name ?? null, body.major ?? null, body.year ?? null, body.sleep ?? null, body.wake ?? null, req.uid);
  res.json({ ok: true });
}));

// SS2 Availability
router.get('/availability', wrap(async (req, res) => {
  const [busy, freeHours] = await Promise.all([
    db.prepare('SELECT day,hour FROM busy WHERE user_id=?').all(req.uid),
    L.weeklyFreeHours(req.uid)
  ]);
  res.json({ busy, freeHours });
}));

router.put('/availability', wrap(async (req, res) => {
  await db.prepare('DELETE FROM busy WHERE user_id=?').run(req.uid);
  for (const item of (Array.isArray(req.body.busy) ? req.body.busy : [])) {
    await db.prepare('INSERT OR IGNORE INTO busy VALUES(?,?,?)').run(req.uid, item.day, item.hour);
  }
  res.json({ freeHours: await L.weeklyFreeHours(req.uid) });
}));

router.get('/calendar', wrap(async (req, res) => {
  const [events, scheduledConflicts] = await Promise.all([
    db.prepare('SELECT * FROM events WHERE user_id=? ORDER BY date,hour').all(req.uid),
    conflicts(req.uid)
  ]);
  res.json({ events, conflicts: scheduledConflicts });
}));

router.post('/calendar/import', wrap(async (req, res) => {
  const mock = [['Team meeting', 1, 16], ['Dentist', 2, 17], ['Family dinner', 3, 19], ['Gym', 4, 16], ['Project demo', 5, 15]];
  await db.prepare('DELETE FROM events WHERE user_id=?').run(req.uid);
  for (const [title, day, hour] of mock) {
    await db.prepare('INSERT INTO events(user_id,title,date,hour) VALUES(?,?,?,?)')
      .run(req.uid, title, addDays(today(), day), hour);
  }
  res.json({ imported: mock.length, conflicts: await conflicts(req.uid) });
}));

router.post('/calendar/resolve', wrap(async (req, res) => {
  const scheduledConflicts = await conflicts(req.uid);
  for (const item of scheduledConflicts) {
    await db.prepare("UPDATE sessions SET status='Rescheduled' WHERE id=?").run(item.id);
  }
  for (const item of scheduledConflicts) {
    for (let i = 0; i < 14; i++) {
      const date = addDays(today(), i);
      const free = await L.freeSlots(req.uid, date);
      if (free.length) {
        await db.prepare('INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes) VALUES(?,?,?,?,?,?)')
          .run(req.uid, item.topic_id, item.subject_id, date, free[0], item.minutes);
        break;
      }
    }
  }
  res.json({ resolved: scheduledConflicts.length });
}));

// SS3/SS4/SS7 generic CRUD
function crud(base, table, columns, scope, parent) {
  const scopedSelect = 'SELECT * FROM ' + table + ' WHERE ' + scope;

  router.post(base, wrap(async (req, res) => {
    if (parent) {
      const allowed = await db.prepare('SELECT 1 FROM ' + parent[1] + ' WHERE id=? AND ' + parent[2])
        .get(req.body[parent[0]], req.uid);
      if (!allowed) throw new Error('Not allowed');
    }

    const fields = columns.filter(key => key !== 'user_id');
    const values = fields.map(key => {
      const value = req.body[key];
      return typeof value === 'object' && value !== null ? JSON.stringify(value) : (value ?? null);
    });
    const allFields = ['subjects', 'exams', 'sessions'].includes(table) ? ['user_id', ...fields] : fields;
    const allValues = allFields[0] === 'user_id' ? [req.uid, ...values] : values;
    const inserted = await db.prepare(
      'INSERT INTO ' + table + '(' + allFields.join(',') + ') VALUES(' + allFields.map(() => '?').join(',') + ')'
    ).run(...allValues);
    res.json({ id: inserted.lastInsertRowid });
  }));

  router.put(base + '/:id', wrap(async (req, res) => {
    const fields = columns.filter(column => column in req.body && column !== 'user_id');
    if (fields.length) {
      const values = fields.map(column => {
        const value = req.body[column];
        return typeof value === 'object' && value !== null ? JSON.stringify(value) : value;
      });
      await db.prepare(
        'UPDATE ' + table + ' SET ' + fields.map(column => column + '=?').join(',') +
        ' WHERE id=? AND id IN (SELECT id FROM (' + scopedSelect + '))'
      ).run(...values, req.params.id, req.uid);
    }
    res.json({ ok: true });
  }));

  router.delete(base + '/:id', wrap(async (req, res) => {
    await db.prepare(
      'DELETE FROM ' + table + ' WHERE id=? AND id IN (SELECT id FROM (' + scopedSelect + '))'
    ).run(req.params.id, req.uid);
    res.json({ ok: true });
  }));
}

const OWN_TOPIC = 'subject_id IN (SELECT id FROM subjects WHERE user_id=?)';
crud('/subjects', 'subjects', ['name', 'doctor', 'credits', 'target'], 'user_id=?');
crud('/topics', 'topics', ['subject_id', 'name', 'ord', 'status', 'difficulty', 'est', 'prereq', 'reviewed'], OWN_TOPIC, ['subject_id', 'subjects', 'user_id=?']);
crud('/exams', 'exams', ['subject_id', 'title', 'date', 'topics'], 'user_id=?', ['subject_id', 'subjects', 'user_id=?']);
crud('/sessions', 'sessions', ['topic_id', 'subject_id', 'date', 'hour', 'minutes', 'kind'], 'user_id=?', ['subject_id', 'subjects', 'user_id=?']);

router.get('/subjects', wrap(async (req, res) => {
  const [subjects, topics] = await Promise.all([
    L.subjectsRanked(req.uid),
    L.allTopics(req.uid)
  ]);
  const result = [];
  for (const subject of subjects) {
    const subjectTopics = topics.filter(topic => topic.subject_id === subject.id);
    const grades = await db.prepare('SELECT AVG(score) a FROM grades WHERE topic_id IN (SELECT id FROM topics WHERE subject_id=?)').get(subject.id);
    const done = subjectTopics.filter(topic => topic.status === 'Done').length;
    result.push({
      ...subject,
      topicCount: subjectTopics.length,
      doneCount: done,
      progress: subjectTopics.length ? Math.round(done * 100 / subjectTopics.length) : 0,
      avgGrade: grades.a == null ? null : Math.round(grades.a)
    });
  }
  res.json(result);
}));

router.get('/subjects/:id', wrap(async (req, res) => {
  const [subjects, allTopics] = await Promise.all([
    L.subjectsRanked(req.uid),
    L.allTopics(req.uid)
  ]);
  const subject = subjects.find(item => item.id == req.params.id);
  if (!subject) throw new Error('Not found');
  const topics = [];
  for (const topic of allTopics.filter(item => item.subject_id == subject.id)) {
    const grades = await db.prepare('SELECT * FROM grades WHERE topic_id=?').all(topic.id);
    topics.push({ ...topic, grades, remainingMin: 0 });
  }
  res.json({ ...subject, topics });
}));

// SS7 grades
router.post('/grades', wrap(async (req, res) => {
  const { topic_id, title, score } = req.body;
  const allowed = await db.prepare('SELECT 1 FROM topics WHERE id=? AND ' + OWN_TOPIC).get(topic_id, req.uid);
  if (!allowed) throw new Error('Not allowed');
  await db.prepare('INSERT INTO grades(topic_id,title,score,date) VALUES(?,?,?,?)')
    .run(topic_id, title || 'Quiz', score, today());
  await db.prepare("UPDATE topics SET reviewed=?,difficulty=CASE WHEN ?<60 THEN 'Hard' ELSE difficulty END WHERE id=?")
    .run(today(), score, topic_id);
  res.json({ ok: true });
}));

router.delete('/grades/:id', wrap(async (req, res) => {
  await db.prepare('DELETE FROM grades WHERE id=? AND topic_id IN (SELECT id FROM topics WHERE ' + OWN_TOPIC + ')')
    .run(req.params.id, req.uid);
  res.json({ ok: true });
}));

// SS5 Cognitive profiling
router.get('/cognitive', wrap(async (req, res) => {
  res.json((await L.lastCog(req.uid)) || null);
}));

router.post('/cognitive', wrap(async (req, res) => {
  const { memCorrect, memTotal, concCorrect, concTotal, avgMs } = req.body;
  const hour = new Date().getHours(), period = hour < 15 ? 'Morning' : 'Night';
  const memory = Math.round(100 * memCorrect / memTotal);
  const speed = Math.max(0, Math.min(100, 100 - (avgMs - 400) / 12));
  const concentration = Math.round(0.7 * 100 * concCorrect / concTotal + 0.3 * speed);
  const average = (memory + concentration) / 2;
  const recommended = average >= 80 ? 90 : average >= 60 ? 60 : average >= 40 ? 45 : 30;
  await db.prepare('INSERT INTO cog(user_id,memory,conc,rec,peak,date,period) VALUES(?,?,?,?,?,?,?)')
    .run(req.uid, memory, concentration, recommended, period, today(), period);
  const best = await db.prepare('SELECT period FROM cog WHERE user_id=? ORDER BY conc DESC LIMIT 1').get(req.uid);
  await db.prepare('UPDATE cog SET peak=? WHERE user_id=?').run(best.period, req.uid);
  res.json(await L.lastCog(req.uid));
}));

// SS9/SS10 exams
router.get('/exams', wrap(async (req, res) => res.json(await L.exams(req.uid))));

// SS11/SS12 sessions + schedule
router.get('/sessions', wrap(async (req, res) => {
  await L.markMissed(req.uid);
  const sessions = await db.prepare("SELECT s.*,t.name topic,sub.name subject FROM sessions s LEFT JOIN topics t ON t.id=s.topic_id LEFT JOIN subjects sub ON sub.id=s.subject_id WHERE s.user_id=? AND s.status!='Rescheduled' ORDER BY date,hour").all(req.uid);
  res.json(sessions);
}));

router.patch('/sessions/:id', wrap(async (req, res) => {
  const { status, doneMinutes } = req.body;
  const session = await db.prepare('SELECT * FROM sessions WHERE id=? AND user_id=?').get(req.params.id, req.uid);
  if (!session) throw new Error('Not found');
  const remaining = status === 'Partial' ? Math.max(0, session.minutes - (doneMinutes || 0)) : 0;
  await db.prepare('UPDATE sessions SET status=?,remaining=? WHERE id=?').run(status, remaining, session.id);
  if (status === 'Done' || status === 'Partial') {
    await L.recalibrate(session.topic_id, session.minutes, status === 'Done' ? (doneMinutes || session.minutes) : doneMinutes);
  }
  res.json({ remaining });
}));

router.post('/schedule/generate', wrap(async (req, res) => res.json(await L.generate(req.uid))));
router.post('/schedule/reschedule', wrap(async (req, res) => res.json(await L.reschedule(req.uid))));
router.post('/schedule/remedial', wrap(async (req, res) => res.json(await L.remedial(req.uid))));

router.post('/schedule/emergency', wrap(async (req, res) => {
  const { from, to } = req.body;
  const span = L.daysBetween(from, to) + 1;
  const blocked = Array.from({ length: span }, (_, i) => addDays(from, i));
  res.json(await L.generate(req.uid, from < today() ? today() : from, span + 7, blocked));
}));

// Dashboard + Analytics
router.get('/dashboard', wrap(async (req, res) => {
  await L.markMissed(req.uid);
  const date = today();
  const [sessions, exams, free] = await Promise.all([
    db.prepare('SELECT s.*,t.name topic,sub.name subject FROM sessions s LEFT JOIN topics t ON t.id=s.topic_id LEFT JOIN subjects sub ON sub.id=s.subject_id WHERE s.user_id=? AND date=? ORDER BY hour').all(req.uid, date),
    L.exams(req.uid),
    L.weeklyFreeHours(req.uid)
  ]);
  const doneMinutes = sessions.reduce((sum, session) =>
    sum + (session.status === 'Done' ? session.minutes : session.status === 'Partial' ? session.minutes - session.remaining : 0), 0);
  const plannedMinutes = sessions.reduce((sum, session) => sum + (session.status === 'Skipped' ? 0 : session.minutes), 0);
  const week = await db.prepare("SELECT COALESCE(SUM(minutes),0) m FROM sessions WHERE user_id=? AND status='Planned' AND date>=? AND date<?")
    .get(req.uid, date, addDays(date, 7));
  const [user, subjects, topics] = await Promise.all([
    L.user(req.uid),
    L.subjectsRanked(req.uid),
    L.allTopics(req.uid)
  ]);
  const weekPlanned = week.m / 60;
  res.json({
    user: user.name,
    hoursDone: +(doneMinutes / 60).toFixed(1),
    hoursPlanned: +(plannedMinutes / 60).toFixed(1),
    tasksDone: sessions.filter(item => item.status === 'Done').length,
    tasksTotal: sessions.length,
    subjects: subjects.length,
    exams: exams.length,
    plan: sessions,
    deadlines: exams.slice(0, 5),
    weak: topics.filter(item => item.cls === 'Weak'),
    overload: weekPlanned > free,
    weekPlanned,
    free
  });
}));

router.get('/analytics', wrap(async (req, res) => {
  const [topics, subjects] = await Promise.all([
    L.allTopics(req.uid),
    L.subjectsRanked(req.uid)
  ]);
  const subjectStats = subjects.map(subject => {
    const ownTopics = topics.filter(topic => topic.subject_id === subject.id);
    const rated = ownTopics.filter(topic => topic.mastery != null);
    return {
      id: subject.id,
      name: subject.name,
      progress: ownTopics.length ? Math.round(100 * ownTopics.filter(topic => topic.status === 'Done').length / ownTopics.length) : 0,
      avg: rated.length ? Math.round(rated.reduce((sum, topic) => sum + topic.mastery, 0) / rated.length) : null
    };
  });
  const remedial = [];
  for (const topic of topics.filter(item => item.cls === 'Weak')) {
    const prerequisite = topics.find(item => item.id === topic.prereq);
    const planned = await db.prepare("SELECT 1 FROM sessions WHERE topic_id=? AND kind='remedial' AND status='Planned'").get(topic.id);
    remedial.push({
      ...topic,
      prereqWeak: prerequisite && prerequisite.cls === 'Weak' ? prerequisite.name : null,
      planned: !!planned
    });
  }
  res.json({
    overall: topics.length ? Math.round(100 * topics.filter(item => item.status === 'Done').length / topics.length) : 0,
    subjects: subjectStats,
    topics,
    remedial
  });
}));

// Database readiness endpoint used for production verification.
const health = wrap(async (_req, res) => {
  await initDatabase();
  const check = await db.prepare('SELECT 1 AS ok').get();
  res.status(200).json({ ok: check.ok === 1, service: 'learnpath-api', database: 'connected' });
});
app.get('/health', health);
app.get('/api/health', health);

// Initialize schema + demo data before every API request (cached per warm instance).
app.use('/api', wrap(async (_req, _res, next) => {
  await initDatabase();
  next();
}), router);

// On local development, continue to support npm start. Vercel imports the Express app.
if (!process.env.VERCEL) {
  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log('LearnPath API on :' + port));
}

module.exports = app;
