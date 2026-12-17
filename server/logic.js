// Business logic for SS2-SS12 (scheduling, effort, mastery, exams, revision, rebalancing)
const { db, addDays, today } = require('./db');
const dow = s => new Date(s + 'T12:00:00').getDay();
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);

const user = async id => db.prepare('SELECT * FROM users WHERE id=?').get(id);
const isSleep = u => {
  const s = +u.sleep.slice(0, 2), w = +u.wake.slice(0, 2);
  return h => (s > w ? h >= s || h < w : h >= s && h < w);
};
const lastCog = async uid => db.prepare('SELECT * FROM cog WHERE user_id=? ORDER BY id DESC').get(uid);

// SS7 mastery + 14-day decay
async function mastery(t) {
  const g = await db.prepare('SELECT AVG(score) a,COUNT(*) n FROM grades WHERE topic_id=?').get(t.id);
  const idle = t.reviewed ? daysBetween(t.reviewed, today()) : null;
  if (!g.n) return { mastery: null, cls: 'Unrated', decay: 0, idle, hasLow: false };
  const decay = idle > 14 ? 10 * Math.floor(idle / 14) : 0;
  const m = Math.max(0, Math.round(g.a - decay));
  const low = await db.prepare('SELECT 1 FROM grades WHERE topic_id=? AND score<60').get(t.id);
  return { mastery: m, cls: m >= 75 ? 'Mastered' : m >= 60 ? 'Average' : 'Weak', decay, idle, hasLow: !!low };
}

// SS3 auto-rank subjects by priority (credits x target grade)
async function subjectsRanked(uid) {
  const subjects = await db.prepare('SELECT * FROM subjects WHERE user_id=?').all(uid);
  const ranked = subjects.map(x => ({ ...x, score: x.credits * x.target / 100 }));
  ranked.sort((a, b) => b.score - a.score);
  ranked.forEach((x, i) => (x.priority = i < ranked.length / 3 ? 'High' : i < 2 * ranked.length / 3 ? 'Medium' : 'Low'));
  return ranked;
}

// SS4 remaining effort (Hard topics get +25% extra sessions)
async function remaining(t) {
  const done = await db.prepare("SELECT COALESCE(SUM(CASE status WHEN 'Done' THEN minutes WHEN 'Partial' THEN minutes-remaining ELSE 0 END),0) d FROM sessions WHERE topic_id=?").get(t.id);
  const grade = await mastery(t);
  const eff = grade.hasLow ? 'Hard' : t.difficulty;
  return Math.max(0, Math.round(t.est * 60 * (eff === 'Hard' ? 1.25 : 1)) - done.d);
}

async function allTopics(uid) {
  const subs = await subjectsRanked(uid);
  const by = Object.fromEntries(subs.map(s => [s.id, s]));
  const topics = await db.prepare('SELECT t.* FROM topics t JOIN subjects s ON s.id=t.subject_id WHERE s.user_id=? ORDER BY t.subject_id,t.ord').all(uid);
  const result = [];
  for (const topic of topics) {
    const grade = await mastery(topic);
    const subject = by[topic.subject_id];
    result.push({
      ...topic,
      ...grade,
      difficulty: grade.hasLow ? 'Hard' : topic.difficulty,
      subject: subject.name,
      subjectPriority: subject.priority,
      subjectScore: subject.score
    });
  }
  return result;
}

// SS9/SS10 exams
async function exams(uid) {
  const rows = await db.prepare('SELECT e.*,s.name subject FROM exams e JOIN subjects s ON s.id=e.subject_id WHERE e.user_id=? ORDER BY e.date').all(uid);
  const list = rows
    .map(e => ({ ...e, topics: JSON.parse(e.topics), daysLeft: daysBetween(today(), e.date) }))
    .filter(e => e.daysLeft >= 0);
  const topics = await allTopics(uid);
  const byId = Object.fromEntries(topics.map(t => [t.id, t]));

  for (const exam of list) {
    exam.revision = exam.daysLeft <= 7;
    exam.prep = exam.daysLeft <= 21;
    exam.warnings = [];
    let need = 0;
    for (const id of exam.topics) {
      if (byId[id] && byId[id].status !== 'Done') need += await remaining(byId[id]);
    }
    let available = 0;
    for (let i = 0; i < exam.daysLeft; i++) {
      available += (await freeSlots(uid, addDays(today(), i))).length * 60;
    }
    exam.neededMin = need;
    exam.availableMin = available;
    if (need > available) exam.warnings.push('Insufficient study time: need ' + Math.round(need / 60) + 'h, only ' + Math.round(available / 60) + 'h free');
    exam.weak = exam.topics.filter(id => byId[id] && byId[id].cls === 'Weak').map(id => byId[id].name);
  }

  list.forEach((a, i) => list.slice(i + 1).forEach(b => {
    if (Math.abs(daysBetween(a.date, b.date)) <= 1) {
      const message = 'Collision: ' + a.title + ' & ' + b.title + ' are ' + (a.date === b.date ? 'on the same day' : 'on consecutive days');
      a.warnings.push(message);
      b.warnings.push(message);
      a.collision = b.collision = true;
    }
  }));
  return list;
}

// Topic priority score (SS3, SS8, SS9, SS10)
async function priorities(uid) {
  const examList = await exams(uid);
  const examWeek = examList.some(e => e.daysLeft <= 7);
  const topics = await allTopics(uid);
  return topics.filter(t => t.status !== 'Done' || t.cls === 'Weak').map(t => {
    let p = t.subjectScore * 10 + (t.cls === 'Weak' ? 20 : 0) + (t.difficulty === 'Hard' ? 10 : 0);
    const exam = examList.filter(x => x.topics.includes(t.id)).sort((a, b) => a.daysLeft - b.daysLeft)[0];
    if (exam) {
      p += 30;
      if (exam.daysLeft <= 14) p += 20;
      if (exam.daysLeft <= 2 && t.cls === 'Weak') p += 40;
    } else if (examWeek) {
      p -= 20;
    }
    return { ...t, p, exam };
  }).sort((a, b) => b.p - a.p);
}

// SS2 free slots on a date
async function freeSlots(uid, date, extraTaken = new Set()) {
  const u = await user(uid);
  if (!u) return [];
  const sleeping = isSleep(u), day = dow(date), now = new Date();
  const [busyRows, eventRows, sessionRows] = await Promise.all([
    db.prepare('SELECT hour FROM busy WHERE user_id=? AND day=?').all(uid, day),
    db.prepare('SELECT hour FROM events WHERE user_id=? AND date=?').all(uid, date),
    db.prepare("SELECT hour FROM sessions WHERE user_id=? AND date=? AND status IN ('Planned','Partial','Done')").all(uid, date)
  ]);
  const busy = new Set(busyRows.map(r => r.hour));
  const events = new Set(eventRows.map(r => r.hour));
  const sessions = new Set(sessionRows.map(r => r.hour));
  return [...Array(24).keys()].filter(hour =>
    !sleeping(hour) &&
    !busy.has(hour) &&
    !events.has(hour) &&
    !sessions.has(hour) &&
    !extraTaken.has(hour) &&
    (date > today() || (date === today() && hour > now.getHours()))
  );
}

async function weeklyFreeHours(uid) {
  const u = await user(uid);
  if (!u) return 0;
  const sleeping = isSleep(u);
  const busyRows = await db.prepare('SELECT day,hour FROM busy WHERE user_id=?').all(uid);
  const busy = new Set(busyRows.map(row => row.day + ':' + row.hour));
  let count = 0;
  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      if (!sleeping(hour) && !busy.has(day + ':' + hour)) count++;
    }
  }
  return count;
}

// SS12 generate / rebalance schedule
async function generate(uid, start = today(), days = 7, blocked = []) {
  const end = addDays(start, days);
  await db.prepare("DELETE FROM sessions WHERE user_id=? AND status='Planned' AND date>=? AND date<?").run(uid, start, end);

  const cog = await lastCog(uid);
  const rec = Math.min(60, cog ? cog.rec : 60);
  const peak = cog ? cog.peak : 'Morning';
  const isPeak = hour => (peak === 'Morning' ? hour >= 8 && hour <= 12 : hour >= 19 && hour <= 23);
  const dates = Array.from({ length: days }, (_, i) => addDays(start, i)).filter(d => !blocked.includes(d));
  const order = [...dates.filter(d => ![5, 6].includes(dow(d))), ...dates.filter(d => [5, 6].includes(dow(d)))];
  let capacity = 0;
  for (const date of order) capacity += (await freeSlots(uid, date)).length;

  const ranked = await priorities(uid);
  const queue = [];
  for (const topic of ranked) {
    const planned = await db.prepare("SELECT COALESCE(SUM(minutes),0) m FROM sessions WHERE topic_id=? AND status='Planned'").get(topic.id);
    const need = Math.max(0, (await remaining(topic)) - planned.m);
    if (need > 0) queue.push({ topic, need, minutes: rec });
  }
  const demand = () => queue.reduce((sum, item) => sum + Math.ceil(item.need / item.minutes), 0);
  let shortened = 0;
  if (demand() > capacity) {
    for (const item of queue) {
      if (item.topic.difficulty === 'Easy') {
        item.minutes = 30;
        item.need = Math.round(item.need * 0.75);
        shortened++;
      }
    }
  }

  const rounds = [];
  while (queue.some(item => item.need > 0)) {
    queue.forEach(item => {
      if (item.need > 0) {
        rounds.push(item);
        item.need -= item.minutes;
      }
    });
  }

  const used = {};
  let created = 0, overflow = 0;
  for (const item of rounds) {
    let placed = false;
    for (const date of order) {
      const taken = used[date] || (used[date] = new Set());
      if (taken.size >= 6) continue;
      const available = (await freeSlots(uid, date, taken)).filter(hour => !(taken.has(hour - 1) && taken.has(hour - 2)));
      const preferPeak = item.topic.cls === 'Weak' || item.topic.difficulty === 'Hard';
      const hour = (preferPeak ? available.find(isPeak) : undefined) ?? available[0];
      if (hour === undefined) continue;
      await db.prepare('INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes) VALUES(?,?,?,?,?,?)')
        .run(uid, item.topic.id, item.topic.subject_id, date, hour, item.minutes);
      taken.add(hour);
      created++;
      placed = true;
      break;
    }
    if (!placed) overflow++;
  }
  return { created, shortened, overflow, overloaded: demand() > capacity || overflow > 0 };
}

// SS11 auto-missed
async function markMissed(uid) {
  const now = new Date();
  await db.prepare("UPDATE sessions SET status='Missed' WHERE user_id=? AND status='Planned' AND (date<? OR (date=? AND hour<?))")
    .run(uid, today(), today(), now.getHours());
}

// SS11 reschedule unfinished + dependent topics into next free slots
async function reschedule(uid) {
  await markMissed(uid);
  const unfinished = await db.prepare("SELECT * FROM sessions WHERE user_id=? AND moved=0 AND status IN ('Missed','Skipped','Partial')").all(uid);
  const place = async (topicId, subjectId, minutes) => {
    for (let i = 0; i < 14; i++) {
      const date = addDays(today(), i);
      const free = await freeSlots(uid, date);
      if (free.length) {
        await db.prepare('INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes) VALUES(?,?,?,?,?,?)')
          .run(uid, topicId, subjectId, date, free[0], minutes);
        return true;
      }
    }
    return false;
  };

  let moved = 0;
  for (const session of unfinished) {
    if (await place(session.topic_id, session.subject_id, session.status === 'Partial' ? session.remaining : session.minutes)) moved++;
    await db.prepare('UPDATE sessions SET moved=1 WHERE id=?').run(session.id);
    const dependent = await db.prepare("SELECT * FROM topics WHERE prereq=? AND status!='Done'").all(session.topic_id);
    for (const topic of dependent) {
      const alreadyPlanned = await db.prepare("SELECT 1 FROM sessions WHERE topic_id=? AND status='Planned'").get(topic.id);
      if (!alreadyPlanned && await place(topic.id, session.subject_id, 60)) moved++;
    }
  }
  return { moved };
}

// SS8 remedial reviews for weak topics in peak hours
async function remedial(uid) {
  const cog = await lastCog(uid);
  const peak = cog ? cog.peak : 'Morning';
  const isPeak = hour => (peak === 'Morning' ? hour >= 8 && hour <= 12 : hour >= 19 && hour <= 23);
  const topics = await allTopics(uid);
  let scheduled = 0;

  for (const topic of topics.filter(t => t.cls === 'Weak')) {
    const existing = await db.prepare("SELECT 1 FROM sessions WHERE topic_id=? AND kind='remedial' AND status='Planned'").get(topic.id);
    if (existing) continue;

    for (let i = 0; i < 14; i++) {
      const date = addDays(today(), i);
      const free = await freeSlots(uid, date);
      const hour = free.find(isPeak) ?? free[0];
      if (hour !== undefined) {
        await db.prepare("INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes,kind) VALUES(?,?,?,?,?,60,'remedial')")
          .run(uid, topic.id, topic.subject_id, date, hour);
        scheduled++;
        break;
      }
    }
  }
  return { scheduled };
}

// SS4 recalibrate estimate after a finished session
async function recalibrate(topicId, planned, actual) {
  if (!planned || !actual) return;
  const topic = await db.prepare('SELECT est FROM topics WHERE id=?').get(topicId);
  if (!topic) return;
  await db.prepare('UPDATE topics SET est=?,reviewed=? WHERE id=?')
    .run(Math.max(0.5, +(topic.est * (0.8 + 0.2 * actual / planned)).toFixed(2)), today(), topicId);
}

module.exports = {
  user, mastery, subjectsRanked, allTopics, exams, priorities, freeSlots,
  weeklyFreeHours, generate, markMissed, reschedule, remedial, recalibrate,
  lastCog, isSleep, daysBetween
};
