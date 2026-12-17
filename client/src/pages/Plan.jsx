import React, { useState } from 'react';
import { useLoad, post, patch, del } from '../api.js';
import { Card, Btn, Input, Select, Modal, Badge, Title, Availability, fmtH } from '../ui.jsx';
import { Plus, Play, Zap, Siren } from 'lucide-react';

export default function Plan({ go, setSession }) {
  const [ses, load] = useLoad('/sessions'); const [topics] = useLoad('/analytics'); const [modal, setModal] = useState(null); const [msg, setMsg] = useState('');
  const t0 = new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
  const [f, setF] = useState({ topic_id: '', date: t0, hour: 17, minutes: 60 }); const [em, setEm] = useState({ from: t0, to: t0 });
  if (!ses || !topics) return null;
  const run = async (p, label) => { const r = await post(p); setMsg(label(r)); load(); };
  const addSession = async () => { const t = topics.topics.find(x => x.id == f.topic_id); await post('/sessions', { topic_id: +f.topic_id, subject_id: t.subject_id, date: f.date, hour: +f.hour, minutes: +f.minutes, kind: 'manual' }); setModal(null); load(); };
  const setStatus = async (s, status) => {
    let doneMinutes; if (status === 'Partial') { doneMinutes = +prompt('How many minutes did you finish?', Math.floor(s.minutes / 2)); if (!doneMinutes) return; }
    await patch('/sessions/' + s.id, { status, doneMinutes }); load();
  };
  const groups = ses.reduce((a, s) => ((a[s.date] = a[s.date] || []).push(s), a), {});
  return (<>
    <Title right={<>
      <Btn variant="secondary" onClick={() => setModal('add')}><Plus size={14} className="inline" /> Add session</Btn>
      <Btn onClick={() => run('/schedule/generate', r => `Created ${r.created} sessions.${r.shortened ? ` Shortened ${r.shortened} Easy reviews.` : ''}${r.overflow ? ` ${r.overflow} could not fit (overload).` : ''}`)}><Zap size={14} className="inline" /> Generate / rebalance</Btn>
      <Btn variant="secondary" onClick={() => run('/schedule/reschedule', r => `Rescheduled ${r.moved} unfinished sessions.`)}>Reschedule unfinished</Btn>
      <Btn variant="danger" onClick={() => setModal('em')}><Siren size={14} className="inline" /> Emergency time off</Btn>
    </>}>Study Plan</Title>
    {msg && <div className="mb-4 p-3 rounded-lg bg-blue-50 text-blue-800 text-sm">{msg}</div>}
    <Availability />
    {Object.entries(groups).map(([date, list]) => (
      <div key={date} className="mb-5"><h3 className="font-semibold mb-2">{new Date(date + 'T12:00').toDateString()}{date === t0 && ' (today)'}</h3>
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{list.map(s => (
          <Card key={s.id} className="!p-4 text-sm"><div className="flex justify-between"><b>{s.subject}</b><Badge v={s.status} /></div>
            <div className="text-slate-500">{s.topic}{s.kind === 'remedial' && ' · remedial review'}</div><div>{fmtH(s.hour)} · {s.minutes} min{s.status === 'Partial' && ` · ${s.remaining} min left`}</div>
            {s.status === 'Planned' && <div className="flex gap-1 mt-2 flex-wrap">
              <Btn className="!py-1" onClick={() => { setSession(s); go(3); }}><Play size={12} className="inline" /> Start focus timer</Btn>
              {['Done', 'Partial', 'Skipped'].map(x => <Btn key={x} variant="secondary" className="!py-1" onClick={() => setStatus(s, x)}>{x}</Btn>)}
              <Btn variant="danger" className="!py-1" onClick={async () => { await del('/sessions/' + s.id); load(); }}>×</Btn></div>}
          </Card>))}</div></div>))}
    {modal === 'add' && <Modal title="Add study session" onClose={() => setModal(null)}>
      <Select label="Topic" value={f.topic_id} onChange={e => setF({ ...f, topic_id: e.target.value })}><option value="">Choose…</option>{topics.topics.map(t => <option key={t.id} value={t.id}>{t.subject} – {t.name}</option>)}</Select>
      <Input label="Date" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /><Input label="Start hour (0-23)" type="number" value={f.hour} onChange={e => setF({ ...f, hour: e.target.value })} /><Input label="Minutes" type="number" value={f.minutes} onChange={e => setF({ ...f, minutes: e.target.value })} />
      <Btn disabled={!f.topic_id} onClick={addSession}>Save session</Btn></Modal>}
    {modal === 'em' && <Modal title="Declare emergency time off" onClose={() => setModal(null)}>
      <p className="text-sm text-slate-600 mb-3">Sessions in this window are cleared and redistributed over the following 7 days.</p>
      <Input label="From" type="date" value={em.from} onChange={e => setEm({ ...em, from: e.target.value })} /><Input label="To" type="date" value={em.to} onChange={e => setEm({ ...em, to: e.target.value })} />
      <Btn onClick={async () => { const r = await post('/schedule/emergency', em); setMsg(`Emergency applied. ${r.created} sessions redistributed.`); setModal(null); load(); }}>Clear and redistribute</Btn></Modal>}
  </>);
}
