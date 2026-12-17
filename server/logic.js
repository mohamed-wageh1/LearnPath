// Business logic for SS2-SS12 (scheduling, effort, mastery, exams, revision, rebalancing)
const { db, addDays, today } = require('./db');
const dow = s => new Date(s + 'T12:00:00').getDay();
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const user = id => db.prepare('SELECT * FROM users WHERE id=?').get(id);
const isSleep = u => { const s = +u.sleep.slice(0, 2), w = +u.wake.slice(0, 2); return h => (s > w ? h >= s || h < w : h >= s && h < w); };
const lastCog = uid => db.prepare('SELECT * FROM cog WHERE user_id=? ORDER BY id DESC').get(uid);

// SS7 mastery + 14-day decay
function mastery(t) {
  const g = db.prepare('SELECT AVG(score) a,COUNT(*) n FROM grades WHERE topic_id=?').get(t.id);
  const idle = t.reviewed ? daysBetween(t.reviewed, today()) : null;
  if (!g.n) return { mastery: null, cls: 'Unrated', decay: 0, idle };
  const decay = idle > 14 ? 10 * Math.floor(idle / 14) : 0;
  const m = Math.max(0, Math.round(g.a - decay));
  return { mastery: m, cls: m >= 75 ? 'Mastered' : m >= 60 ? 'Average' : 'Weak', decay, idle, hasLow: db.prepare('SELECT 1 FROM grades WHERE topic_id=? AND score<60').get(t.id) != null };
}
// SS3 auto-rank subjects by priority (credits x target grade)
function subjectsRanked(uid) {
  const s = db.prepare('SELECT * FROM subjects WHERE user_id=?').all(uid).map(x => ({ ...x, score: x.credits * x.target / 100 }));
  s.sort((a, b) => b.score - a.score);
  s.forEach((x, i) => (x.priority = i < s.length / 3 ? 'High' : i < 2 * s.length / 3 ? 'Medium' : 'Low'));
  return s;
}
// SS4 remaining effort (Hard topics get +25% extra sessions)
function remaining(t) {
  const done = db.prepare("SELECT COALESCE(SUM(CASE status WHEN 'Done' THEN minutes WHEN 'Partial' THEN minutes-remaining ELSE 0 END),0) d FROM sessions WHERE topic_id=?").get(t.id).d;
  const eff = mastery(t).hasLow ? 'Hard' : t.difficulty;
  return Math.max(0, Math.round(t.est * 60 * (eff === 'Hard' ? 1.25 : 1)) - done);
}
function allTopics(uid) {
  const subs = subjectsRanked(uid), by = Object.fromEntries(subs.map(s => [s.id, s]));
  return db.prepare('SELECT t.* FROM topics t JOIN subjects s ON s.id=t.subject_id WHERE s.user_id=? ORDER BY t.subject_id,t.ord').all(uid)
    .map(t => ({ ...t, ...mastery(t), difficulty: mastery(t).hasLow ? 'Hard' : t.difficulty, subject: by[t.subject_id].name, subjectPriority: by[t.subject_id].priority, subjectScore: by[t.subject_id].score }));
}
// SS9/SS10 exams
function exams(uid) {
  const list = db.prepare('SELECT e.*,s.name subject FROM exams e JOIN subjects s ON s.id=e.subject_id WHERE e.user_id=? ORDER BY e.date').all(uid)
    .map(e => ({ ...e, topics: JSON.parse(e.topics), daysLeft: daysBetween(today(), e.date) })).filter(e => e.daysLeft >= 0);
  const T = Object.fromEntries(allTopics(uid).map(t => [t.id, t]));
  list.forEach(e => {
    e.revision = e.daysLeft <= 7; e.prep = e.daysLeft <= 21; e.warnings = [];
    const need = e.topics.reduce((a, id) => a + (T[id] && T[id].status !== 'Done' ? remaining(T[id]) : 0), 0);
    let avail = 0; for (let i = 0; i < e.daysLeft; i++) avail += freeSlots(uid, addDays(today(), i)).length * 60;
    e.neededMin = need; e.availableMin = avail;
    if (need > avail) e.warnings.push(`Insufficient study time: need ${Math.round(need / 60)}h, only ${Math.round(avail / 60)}h free`);
    e.weak = e.topics.filter(id => T[id] && T[id].cls === 'Weak').map(id => T[id].name);
  });
  list.forEach((a, i) => list.slice(i + 1).forEach(b => {
    if (Math.abs(daysBetween(a.date, b.date)) <= 1) { const m = `Collision: ${a.title} & ${b.title} are ${a.date === b.date ? 'on the same day' : 'on consecutive days'}`; a.warnings.push(m); b.warnings.push(m); a.collision = b.collision = true; }
  }));
  return list;
}
// topic priority score (SS3, SS8, SS9, SS10)
function priorities(uid) {
  const ex = exams(uid), examWeek = ex.some(e => e.daysLeft <= 7);
  return allTopics(uid).filter(t => t.status !== 'Done' || t.cls === 'Weak').map(t => {
    let p = t.subjectScore * 10 + (t.cls === 'Weak' ? 20 : 0) + (t.difficulty === 'Hard' ? 10 : 0);
    const e = ex.filter(x => x.topics.includes(t.id)).sort((a, b) => a.daysLeft - b.daysLeft)[0];
    if (e) { p += 30; if (e.daysLeft <= 14) p += 20; if (e.daysLeft <= 2 && t.cls === 'Weak') p += 40; } else if (examWeek) p -= 20;
    return { ...t, p, exam: e };
  }).sort((a, b) => b.p - a.p);
}
// SS2 free slots on a date
function freeSlots(uid, date, extraTaken = new Set()) {
  const u = user(uid), sl = isSleep(u), d = dow(date), now = new Date();
  const get = (sql, ...a) => new Set(db.prepare(sql).all(...a).map(r => r.hour));
  const busy = get('SELECT hour FROM busy WHERE user_id=? AND day=?', uid, d);
  const ev = get('SELECT hour FROM events WHERE user_id=? AND date=?', uid, date);
  const ses = get("SELECT hour FROM sessions WHERE user_id=? AND date=? AND status IN ('Planned','Partial','Done')", uid, date);
  return [...Array(24).keys()].filter(h => !sl(h) && !busy.has(h) && !ev.has(h) && !ses.has(h) && !extraTaken.has(h) && (date > today() || (date === today() && h > now.getHours())));
}
function weeklyFreeHours(uid) {
  const sl = isSleep(user(uid)); let n = 0;
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) if (!sl(h) && !db.prepare('SELECT 1 FROM busy WHERE user_id=? AND day=? AND hour=?').get(uid, d, h)) n++;
  return n;
}
// SS12 generate / rebalance schedule
function generate(uid, start = today(), days = 7, blocked = []) {
  const end = addDays(start, days);
  db.prepare("DELETE FROM sessions WHERE user_id=? AND status='Planned' AND date>=? AND date<?").run(uid, start, end);
  const cog = lastCog(uid), rec = Math.min(60, cog ? cog.rec : 60), peak = cog ? cog.peak : 'Morning';
  const isPeak = h => (peak === 'Morning' ? h >= 8 && h <= 12 : h >= 19 && h <= 23);
  const dates = Array.from({ length: days }, (_, i) => addDays(start, i)).filter(d => !blocked.includes(d));
  const order = [...dates.filter(d => ![5, 6].includes(dow(d))), ...dates.filter(d => [5, 6].includes(dow(d)))]; // weekdays first, weekend = overflow
  const cap = order.reduce((a, d) => a + freeSlots(uid, d).length, 0);
  let queue = priorities(uid).map(t => {
    const out = db.prepare("SELECT COALESCE(SUM(minutes),0) m FROM sessions WHERE topic_id=? AND status='Planned'").get(t.id).m;
    let need = Math.max(0, remaining(t) - out), mins = rec;
    return { t, need, mins };
  }).filter(x => x.need > 0);
  const demand = () => queue.reduce((a, x) => a + Math.ceil(x.need / x.mins), 0);
  let shortened = 0;
  if (demand() > cap) queue.forEach(x => { if (x.t.difficulty === 'Easy') { x.mins = 30; x.need = Math.round(x.need * 0.75); shortened++; } }); // shorten Easy reviews
  const rounds = []; // round-robin so colliding exams / subjects share time
  while (queue.some(x => x.need > 0)) queue.forEach(x => { if (x.need > 0) { rounds.push(x); x.need -= x.mins; } });
  const used = {}, ins = db.prepare('INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes) VALUES(?,?,?,?,?,?)');
  let created = 0, overflow = 0;
  for (const x of rounds) {
    let placed = false;
    for (const d of order) {
      const u = used[d] = used[d] || new Set();
      if (u.size >= 6) continue;
      const ok = freeSlots(uid, d, u).filter(h => !(u.has(h - 1) && u.has(h - 2))); // keep breaks
      const prefer = x.t.cls === 'Weak' || x.t.difficulty === 'Hard';
      const h = (prefer ? ok.find(isPeak) : undefined) ?? ok[0];
      if (h === undefined) continue;
      ins.run(uid, x.t.id, x.t.subject_id, d, h, x.mins); u.add(h); created++; placed = true; break;
    }
    if (!placed) overflow++;
  }
  return { created, shortened, overflow, overloaded: demand() > cap || overflow > 0 };
}
// SS11 auto-missed
function markMissed(uid) {
  const n = new Date();
  db.prepare("UPDATE sessions SET status='Missed' WHERE user_id=? AND status='Planned' AND (date<? OR (date=? AND hour<?))").run(uid, today(), today(), n.getHours());
}
// SS11 reschedule unfinished + dependent topics into next free slots
function reschedule(uid) {
  markMissed(uid);
  const un = db.prepare("SELECT * FROM sessions WHERE user_id=? AND moved=0 AND status IN ('Missed','Skipped','Partial')").all(uid);
  const ins = db.prepare('INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes) VALUES(?,?,?,?,?,?)');
  const place = (tid, sid, min) => { for (let i = 0; i < 14; i++) { const d = addDays(today(), i), h = freeSlots(uid, d)[0]; if (h !== undefined) { ins.run(uid, tid, sid, d, h, min); return true; } } return false; };
  let moved = 0;
  for (const s of un) {
    if (place(s.topic_id, s.subject_id, s.status === 'Partial' ? s.remaining : s.minutes)) moved++;
    db.prepare('UPDATE sessions SET moved=1 WHERE id=?').run(s.id);
    db.prepare('SELECT * FROM topics WHERE prereq=? AND status!=\'Done\'').all(s.topic_id).forEach(dep => {
      if (!db.prepare("SELECT 1 FROM sessions WHERE topic_id=? AND status='Planned'").get(dep.id) && place(dep.id, s.subject_id, 60)) moved++;
    });
  }
  return { moved };
}
// SS8 remedial reviews for weak topics in peak hours
function remedial(uid) {
  const cog = lastCog(uid), peak = cog ? cog.peak : 'Morning', isPeak = h => (peak === 'Morning' ? h >= 8 && h <= 12 : h >= 19 && h <= 23);
  let n = 0;
  allTopics(uid).filter(t => t.cls === 'Weak').forEach(t => {
    if (db.prepare("SELECT 1 FROM sessions WHERE topic_id=? AND kind='remedial' AND status='Planned'").get(t.id)) return;
    for (let i = 0; i < 14; i++) { const d = addDays(today(), i), f = freeSlots(uid, d), h = f.find(isPeak) ?? f[0]; if (h !== undefined) { db.prepare("INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes,kind) VALUES(?,?,?,?,?,60,'remedial')").run(uid, t.id, t.subject_id, d, h); n++; break; } }
  });
  return { scheduled: n };
}
// SS4 recalibrate estimate after a finished session
function recalibrate(topicId, planned, actual) {
  if (!planned || !actual) return;
  const t = db.prepare('SELECT est FROM topics WHERE id=?').get(topicId);
  db.prepare('UPDATE topics SET est=?,reviewed=? WHERE id=?').run(Math.max(0.5, +(t.est * (0.8 + 0.2 * actual / planned)).toFixed(2)), today(), topicId);
}
module.exports = { user, mastery, subjectsRanked, allTopics, exams, priorities, freeSlots, weeklyFreeHours, generate, markMissed, reschedule, remedial, recalibrate, lastCog, isSleep, daysBetween };
