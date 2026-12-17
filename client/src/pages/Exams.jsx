import React, { useState } from 'react';
import { useLoad, post, put, del } from '../api.js';
import { Card, Btn, Input, Select, Modal, Title } from '../ui.jsx';
import { Plus, AlertTriangle, Flame } from 'lucide-react';

export default function Exams() {
  const [list, load] = useLoad('/exams'); const [subs] = useLoad('/subjects'); const [topics] = useLoad('/analytics'); const [m, setM] = useState(null);
  if (!list || !subs || !topics) return null;
  const blank = { subject_id: subs[0]?.id, title: '', date: '', topics: [] };
  const save = async () => { const b = { ...m, subject_id: +m.subject_id }; m.id ? await put('/exams/' + m.id, b) : await post('/exams', b); setM(null); load(); };
  const subTopics = topics.topics.filter(t => t.subject_id == m?.subject_id);
  return (<>
    <Title right={<Btn onClick={() => setM(blank)}><Plus size={14} className="inline" /> Register exam</Btn>}>Exams & Revision</Title>
    <div className="space-y-4">{list.map(e => (
      <Card key={e.id}>
        {e.revision && <div className="mb-3 p-2 rounded-lg bg-red-50 text-red-700 text-sm flex gap-2 items-center"><Flame size={16} />Revision mode is on. {e.daysLeft <= 2 ? 'Final 2 days: weak topics come first.' : 'Study plan now focuses on this exam.'}</div>}
        <div className="flex justify-between items-start"><div><div className="font-semibold text-lg">{e.title}</div><div className="text-sm text-slate-500">{e.subject} · {e.date}</div></div>
          <div className="text-right"><div className={`text-3xl font-bold ${e.daysLeft <= 7 ? 'text-red-600' : 'text-brand'}`}>{e.daysLeft}</div><div className="text-xs text-slate-500">days left</div></div></div>
        <div className="text-sm mt-2 text-slate-600">Topics: {e.topics.map(id => topics.topics.find(t => t.id === id)?.name).filter(Boolean).join(', ') || 'none selected'}</div>
        {e.weak.length > 0 && <div className="text-sm text-red-600 mt-1">Weak: {e.weak.join(', ')}</div>}
        {[...new Set(e.warnings)].map(w => <div key={w} className="mt-2 p-2 rounded-lg bg-amber-50 text-amber-800 text-sm flex gap-2 items-center"><AlertTriangle size={16} />{w}</div>)}
        <div className="flex gap-2 mt-3"><Btn variant="secondary" onClick={() => setM({ ...e })}>Edit</Btn><Btn variant="danger" onClick={async () => { await del('/exams/' + e.id); load(); }}>Delete</Btn></div>
      </Card>))}</div>
    {m && <Modal title={m.id ? 'Edit exam' : 'Register exam'} onClose={() => setM(null)}>
      <Select label="Subject" value={m.subject_id} onChange={e => setM({ ...m, subject_id: e.target.value, topics: [] })}>{subs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
      <Input label="Exam title" value={m.title} onChange={e => setM({ ...m, title: e.target.value })} /><Input label="Date" type="date" value={m.date} onChange={e => setM({ ...m, date: e.target.value })} />
      <div className="text-sm text-slate-600 mb-1">Exam topics</div>
      {subTopics.map(t => <label key={t.id} className="flex gap-2 text-sm mb-1"><input type="checkbox" checked={m.topics.includes(t.id)} onChange={() => setM({ ...m, topics: m.topics.includes(t.id) ? m.topics.filter(x => x !== t.id) : [...m.topics, t.id] })} />{t.name}</label>)}
      <Btn className="mt-3" disabled={!m.title || !m.date} onClick={save}>Save exam</Btn></Modal>}
  </>);
}
