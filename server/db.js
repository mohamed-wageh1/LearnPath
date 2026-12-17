// Database + seed data (SQLite file, auto-created on first run)
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const dbFile = process.env.DB_FILE || path.join(__dirname, 'learnpath.db');
if (dbFile !== ':memory:') {
  fs.mkdirSync(path.dirname(path.resolve(dbFile)), { recursive: true });
}
const db = new Database(dbFile);
db.pragma('foreign_keys=ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,password TEXT,name TEXT,major TEXT,year INT,sleep TEXT DEFAULT '23:00',wake TEXT DEFAULT '07:00');
CREATE TABLE IF NOT EXISTS busy(user_id INT,day INT,hour INT,PRIMARY KEY(user_id,day,hour));
CREATE TABLE IF NOT EXISTS subjects(id INTEGER PRIMARY KEY,user_id INT,name TEXT,doctor TEXT,credits INT,target INT);
CREATE TABLE IF NOT EXISTS topics(id INTEGER PRIMARY KEY,subject_id INT REFERENCES subjects(id) ON DELETE CASCADE,name TEXT,ord INT DEFAULT 0,status TEXT DEFAULT 'To-Do',difficulty TEXT DEFAULT 'Medium',est REAL DEFAULT 2,prereq INT,reviewed TEXT);
CREATE TABLE IF NOT EXISTS grades(id INTEGER PRIMARY KEY,topic_id INT REFERENCES topics(id) ON DELETE CASCADE,title TEXT,score REAL,date TEXT);
CREATE TABLE IF NOT EXISTS exams(id INTEGER PRIMARY KEY,user_id INT,subject_id INT REFERENCES subjects(id) ON DELETE CASCADE,title TEXT,date TEXT,topics TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY,user_id INT,topic_id INT,subject_id INT,date TEXT,hour INT,minutes INT DEFAULT 60,status TEXT DEFAULT 'Planned',remaining INT DEFAULT 0,kind TEXT DEFAULT 'study',moved INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS cog(id INTEGER PRIMARY KEY,user_id INT,memory INT,conc INT,rec INT,peak TEXT,date TEXT,period TEXT);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,user_id INT,title TEXT,date TEXT,hour INT);
`);

const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());

function seed() {
  if (db.prepare('SELECT COUNT(*) c FROM users').get().c) return;
  const t = today(), d = n => addDays(t, n);
  const uid = db.prepare('INSERT INTO users(email,password,name,major,year) VALUES(?,?,?,?,?)')
    .run('hassan@aiu.edu.eg', bcrypt.hashSync('123456', 8), 'Hassan Hisham', 'Computer Science', 2).lastInsertRowid;
  // busy: lectures Sun/Mon/Tue/Wed 9-13
  for (const day of [0, 1, 2, 3]) for (const h of [9, 10, 11, 12]) db.prepare('INSERT INTO busy VALUES(?,?,?)').run(uid, day, h);
  const subj = [['Data Structures & Algorithms', 'Dr. Mona Fathy', 4, 90], ['Web Development', 'Dr. Ahmed Samy', 3, 95], ['Calculus', 'Dr. Hany Adel', 3, 75], ['Physics', 'Dr. Laila Nabil', 3, 70]];
  const topics = {
    0: [['Arrays & Linked Lists', 'Done', 'Easy', 2, [88, 92], 3], ['Stacks & Queues', 'Done', 'Medium', 3, [75], 5], ['Trees & BSTs', 'In Progress', 'Hard', 4, [48, 55], 20], ['Graphs', 'To-Do', 'Hard', 5, [], null], ['Sorting Algorithms', 'In Progress', 'Medium', 3, [65], 8]],
    1: [['HTML & CSS', 'Done', 'Easy', 2, [95], 2], ['JavaScript Basics', 'Done', 'Medium', 3, [85], 4], ['React Components', 'In Progress', 'Medium', 4, [70], 6], ['REST APIs', 'To-Do', 'Hard', 4, [], null]],
    2: [['Limits', 'Done', 'Medium', 3, [78], 6], ['Derivatives', 'In Progress', 'Hard', 4, [52], 18], ['Integrals', 'To-Do', 'Hard', 5, [], null]],
    3: [['Kinematics', 'Done', 'Easy', 2, [82], 4], ['Newton\'s Laws', 'In Progress', 'Medium', 3, [58], 15], ['Energy & Work', 'To-Do', 'Medium', 3, [], null]]
  };
  const ids = {};
  subj.forEach((s, i) => {
    const sid = db.prepare('INSERT INTO subjects(user_id,name,doctor,credits,target) VALUES(?,?,?,?,?)').run(uid, ...s).lastInsertRowid;
    ids[i] = { sid, t: [] };
    topics[i].forEach((tp, j) => {
      const tid = db.prepare('INSERT INTO topics(subject_id,name,ord,status,difficulty,est,prereq,reviewed) VALUES(?,?,?,?,?,?,?,?)')
        .run(sid, tp[0], j, tp[1], tp[2], tp[3], j > 0 ? ids[i].t[j - 1] : null, tp[5] == null ? null : d(-tp[5])).lastInsertRowid;
      ids[i].t.push(tid);
      tp[4].forEach((sc, k) => db.prepare('INSERT INTO grades(topic_id,title,score,date) VALUES(?,?,?,?)').run(tid, k ? 'Quiz ' + (k + 1) : 'Quiz 1', sc, d(-tp[5] || -3)));
    });
  });
  const ex = [[0, 'DSA Midterm', 6, [0, 1, 2, 4]], [1, 'Web Dev Quiz', 12, [2, 3]], [2, 'Calculus Midterm', 7, [0, 1]], [3, 'Physics Midterm', 20, [0, 1]]];
  ex.forEach(([i, title, n, ts]) => db.prepare('INSERT INTO exams(user_id,subject_id,title,date,topics) VALUES(?,?,?,?,?)').run(uid, ids[i].sid, title, d(n), JSON.stringify(ts.map(k => ids[i].t[k]))));
  db.prepare('INSERT INTO cog(user_id,memory,conc,rec,peak,date,period) VALUES(?,?,?,?,?,?,?)').run(uid, 72, 81, 60, 'Morning', d(-5), 'Morning');
  // starter sessions (generated properly by the scheduler on first Generate; a few seeded so screens are rich)
  const ins = db.prepare('INSERT INTO sessions(user_id,topic_id,subject_id,date,hour,minutes,status,remaining) VALUES(?,?,?,?,?,?,?,?)');
  ins.run(uid, ids[0].t[2], ids[0].sid, d(-1), 15, 60, 'Done', 0);
  ins.run(uid, ids[1].t[2], ids[1].sid, d(-1), 17, 60, 'Partial', 25);
  ins.run(uid, ids[2].t[1], ids[2].sid, d(-1), 19, 60, 'Skipped', 0);
  ins.run(uid, ids[0].t[2], ids[0].sid, t, 8, 60, 'Done', 0);
  ins.run(uid, ids[2].t[1], ids[2].sid, t, 16, 60, 'Planned', 0);
  ins.run(uid, ids[3].t[1], ids[3].sid, t, 20, 60, 'Planned', 0);
  require('./logic').generate(uid, d(1), 7);
}
module.exports = { db, seed, iso, addDays, today };
