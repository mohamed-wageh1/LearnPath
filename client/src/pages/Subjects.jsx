import React, { useState } from 'react';
import { useLoad, post, put, del } from '../api.js';
import { Card, Btn, Input, Select, Modal, Bar, Badge, Title } from '../ui.jsx';
import { Plus, Trash2 } from 'lucide-react';

function Detail({ id, onClose, reloadAll }) {
  const [s, load] = useLoad('/subjects/' + id); const [nt, setNt] = useState(''); const [g, setG] = useState({});
  if (!s) return null;
  const act = async f => { await f(); load(); reloadAll(); };
  return (
    <Modal title={s.name} onClose={onClose}>
      <p className="text-sm text-slate-500 mb-3">{s.doctor} · {s.credits} credits · target {s.target}%</p>
      {s.topics.map(t => (
        <div key={t.id} className="border border-slate-200 rounded-lg p-3 mb-2 text-sm">
          <div className="flex justify-between"><b>{t.name}</b><button onClick={() => act(() => del('/topics/' + t.id))}><Trash2 size={14} className="text-red-500" /></button></div>
          <div className="flex gap-2 mt-2 flex-wrap items-center">
            <select value={t.status} onChange={e => act(() => put('/topics/' + t.id, { status: e.target.value }))} className="border rounded px-1">{['To-Do', 'In Progress', 'Done'].map(x => <option key={x}>{x}</option>)}</select>
            <select value={t.difficulty} onChange={e => act(() => put('/topics/' + t.id, { difficulty: e.target.value }))} className="border rounded px-1">{['Easy', 'Medium', 'Hard'].map(x => <option key={x}>{x}</option>)}</select>
            <label>Est. <input type="number" step="0.5" defaultValue={t.est} onBlur={e => act(() => put('/topics/' + t.id, { est: +e.target.value }))} className="border rounded w-14 px-1" /> h</label>
            <Badge v={t.cls} />{t.mastery != null && <span>{t.mastery}%</span>}
          </div>
          <div className="mt-2 text-slate-600">Grades: {t.grades.map(x => <span key={x.id} className="mr-2">{x.title} {x.score}% <button className="text-red-500" onClick={() => act(() => del('/grades/' + x.id))}>×</button></span>)}</div>
          <div className="flex gap-1 mt-2"><input placeholder="Score %" type="number" className="border rounded px-2 w-24" value={g[t.id] || ''} onChange={e => setG({ ...g, [t.id]: e.target.value })} /><Btn variant="secondary" className="!py-1" onClick={() => g[t.id] && act(async () => { await post('/grades', { topic_id: t.id, score: +g[t.id], title: 'Quiz' }); setG({ ...g, [t.id]: '' }); })}>Add grade</Btn></div>
        </div>
      ))}
      <div className="flex gap-2 mt-3"><input className="border rounded-lg px-3 py-2 flex-1 text-sm" placeholder="New topic name" value={nt} onChange={e => setNt(e.target.value)} />
        <Btn onClick={() => nt && act(async () => { await post('/topics', { subject_id: id, name: nt, ord: s.topics.length, prereq: s.topics.at(-1)?.id }); setNt(''); })}>Add topic</Btn></div>
    </Modal>
  );
}

export default function Subjects() {
  const [list, load] = useLoad('/subjects'); const [add, setAdd] = useState(false); const [open, setOpen] = useState(null); const [f, setF] = useState({ name: '', doctor: '', credits: 3, target: 85 });
  const save = async () => { await post('/subjects', { ...f, credits: +f.credits, target: +f.target }); setAdd(false); load(); };
  if (!list) return null; const s = k => e => setF({ ...f, [k]: e.target.value });
  return (<>
    <Title right={<Btn onClick={() => setAdd(true)}><Plus size={14} className="inline" /> Add subject</Btn>}>My Subjects</Title>
    <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
      {list.map(x => (
        <Card key={x.id}><div className="flex justify-between"><div><div className="font-semibold">{x.name}</div><div className="text-sm text-slate-500">{x.doctor}</div></div><Badge v={x.priority} /></div>
          <div className="mt-4 flex justify-between text-sm"><span>{x.doneCount}/{x.topicCount} topics</span><span>{x.progress}%</span></div><Bar value={x.progress} />
          <div className="mt-2 text-sm text-slate-500">Grade average: {x.avgGrade ?? '—'}{x.avgGrade != null && '%'}</div>
          <div className="flex gap-2 mt-3"><Btn variant="secondary" onClick={() => setOpen(x.id)}>Manage topics</Btn><Btn variant="danger" onClick={async () => { if (confirm('Delete this subject?')) { await del('/subjects/' + x.id); load(); } }}>Delete</Btn></div>
        </Card>))}
    </div>
    {add && <Modal title="Add subject" onClose={() => setAdd(false)}><Input label="Subject name" value={f.name} onChange={s('name')} /><Input label="Doctor / instructor" value={f.doctor} onChange={s('doctor')} /><Input label="Credit hours" type="number" value={f.credits} onChange={s('credits')} /><Input label="Target grade (%)" type="number" value={f.target} onChange={s('target')} /><Btn onClick={save}>Save subject</Btn></Modal>}
    {open && <Detail id={open} onClose={() => setOpen(null)} reloadAll={load} />}
  </>);
}
