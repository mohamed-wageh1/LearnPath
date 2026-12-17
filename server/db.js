const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');
let clientPromise;
let seeded = false;
const dbName = process.env.MONGODB_DB || 'learnpath';
async function database() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured');
  if (!clientPromise) {
    const client = new MongoClient(process.env.MONGODB_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 10000 });
    clientPromise = client.connect().then(async c => { const db=c.db(dbName); await Promise.all([db.collection('users').createIndex({email:1},{unique:true}),db.collection('busy').createIndex({user_id:1,day:1,hour:1},{unique:true}),db.collection('subjects').createIndex({user_id:1}),db.collection('topics').createIndex({subject_id:1}),db.collection('grades').createIndex({topic_id:1}),db.collection('exams').createIndex({user_id:1,date:1}),db.collection('sessions').createIndex({user_id:1,date:1,hour:1}),db.collection('cog').createIndex({user_id:1,date:-1}),db.collection('events').createIndex({user_id:1,date:1,hour:1})]); return db; }).catch(e => { clientPromise = null; throw e; });
  }
  return clientPromise;
}
async function col(name) { return (await database()).collection(name); }
const id = () => randomUUID();
const today = () => new Date().toISOString().slice(0,10);
const addDays = (s,n) => { const d=new Date(s+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
const daysBetween = (a,b) => Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000);
const clean = x => { if (!x) return null; const {_id,...v}=x; return {...v,id:String(_id)}; };
const many = xs => xs.map(clean);
async function seed() {
  if (seeded) return;
  // Never create a publicly known demo account in production.
  if (process.env.NODE_ENV === 'production') { seeded = true; return; }
  const users=await col('users');
  if (await users.countDocuments({})===0) {
    const uid=id(), t=today(), d=n=>addDays(t,n);
    await users.insertOne({_id:uid,email:'hassan@aiu.edu.eg',password:bcrypt.hashSync('123456',8),name:'Hassan Hisham',major:'Computer Science',year:2,sleep:'23:00',wake:'07:00'});
    const busy=[]; for(const day of [0,1,2,3]) for(const hour of [9,10,11,12]) busy.push({_id:id(),user_id:uid,day,hour});
    await (await col('busy')).insertMany(busy);
    const defs=[['Data Structures & Algorithms','Dr. Mona Fathy',4,90],['Web Development','Dr. Ahmed Samy',3,95],['Calculus','Dr. Hany Adel',3,75],['Physics','Dr. Laila Nabil',3,70]];
    const topicDefs={
      0:[['Arrays & Linked Lists','Done','Easy',2,[88,92],3],['Stacks & Queues','Done','Medium',3,[75],5],['Trees & BSTs','In Progress','Hard',4,[48,55],20],['Graphs','To-Do','Hard',5,[],null],['Sorting Algorithms','In Progress','Medium',3,[65],8]],
      1:[['HTML & CSS','Done','Easy',2,[95],2],['JavaScript Basics','Done','Medium',3,[85],4],['React Components','In Progress','Medium',4,[70],6],['REST APIs','To-Do','Hard',4,[],null]],
      2:[['Limits','Done','Medium',3,[78],6],['Derivatives','In Progress','Hard',4,[52],18],['Integrals','To-Do','Hard',5,[],null]],
      3:[['Kinematics','Done','Easy',2,[82],4],["Newton's Laws",'In Progress','Medium',3,[58],15],['Energy & Work','To-Do','Medium',3,[],null]]
    };
    const subjects=[], topicsBySubject=[];
    for(let i=0;i<defs.length;i++){
      const sid=id(); subjects.push({_id:sid,user_id:uid,name:defs[i][0],doctor:defs[i][1],credits:defs[i][2],target:defs[i][3]});
      const ts=[]; for(let j=0;j<topicDefs[i].length;j++){
        const p=topicDefs[i][j],tid=id(); ts.push(tid);
        await (await col('topics')).insertOne({_id:tid,subject_id:sid,name:p[0],ord:j,status:p[1],difficulty:p[2],est:p[3],prereq:j?ts[j-1]:null,reviewed:p[5]==null?null:d(-p[5])});
        for(let k=0;k<p[4].length;k++) await (await col('grades')).insertOne({_id:id(),topic_id:tid,title:k?'Quiz '+(k+1):'Quiz 1',score:p[4][k],date:d(-p[5]||-3)});
      } topicsBySubject.push(ts);
    }
    await (await col('subjects')).insertMany(subjects);
    const exams=[[0,'DSA Midterm',6,[0,1,2,4]],[1,'Web Dev Quiz',12,[2,3]],[2,'Calculus Midterm',7,[0,1]],[3,'Physics Midterm',20,[0,1]]];
    for(const [i,title,n,inds] of exams) await (await col('exams')).insertOne({_id:id(),user_id:uid,subject_id:subjects[i]._id,title,date:d(n),topics:inds.map(k=>topicsBySubject[i][k])});
    await (await col('cog')).insertOne({_id:id(),user_id:uid,memory:72,conc:81,rec:60,peak:'Morning',date:d(-5),period:'Morning',created_at:new Date()});
    const sessions=[[0,2,-1,15,'Done',0],[1,2,-1,17,'Partial',25],[2,1,-1,19,'Skipped',0],[0,2,0,8,'Done',0],[2,1,0,16,'Planned',0],[3,1,0,20,'Planned',0]];
    for(const [si,ti,off,h,status,remaining] of sessions) await (await col('sessions')).insertOne({_id:id(),user_id:uid,topic_id:topicsBySubject[si][ti],subject_id:subjects[si]._id,date:d(off),hour:h,minutes:60,status,remaining,kind:'study',moved:0});
  }
  seeded=true;
}
module.exports={database,col,id,today,addDays,daysBetween,clean,many,seed};
