import React, { useState } from 'react';
import { useLoad, post } from '../api.js';
import { Card, Btn, Bar, Badge, Title } from '../ui.jsx';

export default function Progress() {
  const [d, load] = useLoad('/analytics'); const [msg, setMsg] = useState('');
  if (!d) return null; const rated = d.topics.filter(t => t.mastery != null);
  return (<>
    <Title>Progress & Analytics</Title>
    <div className="grid lg:grid-cols-3 gap-4 mb-4">
      <Card><div className="text-sm text-slate-500">Overall progress</div><div className="text-4xl font-bold text-brand my-2">{d.overall}%</div><Bar value={d.overall} /></Card>
      <Card className="lg:col-span-2"><h3 className="font-semibold mb-3">Subject progress</h3>{d.subjects.map(s => <div key={s.id} className="mb-3 text-sm"><div className="flex justify-between"><span>{s.name}</span><span>{s.progress}%</span></div><Bar value={s.progress} /></div>)}</Card>
    </div>
    <Card className="mb-4"><h3 className="font-semibold mb-3">Topic mastery</h3>
      <table className="w-full text-sm"><thead className="text-left text-slate-500"><tr><th>Topic</th><th>Subject</th><th>Mastery</th><th>Level</th><th>Knowledge decay</th></tr></thead><tbody>
        {rated.map(t => <tr key={t.id} className="border-t border-slate-100"><td className="py-2">{t.name}</td><td>{t.subject}</td><td className="w-40"><Bar value={t.mastery} color={t.cls === 'Weak' ? 'bg-red-500' : t.cls === 'Average' ? 'bg-amber-500' : 'bg-green-500'} /></td><td><Badge v={t.cls} /> {t.mastery}%</td>
          <td className={t.decay ? 'text-red-600' : 'text-slate-500'}>{t.idle == null ? '—' : `${t.idle} days since review`}{t.decay ? ` (−${t.decay}%)` : ''}</td></tr>)}
      </tbody></table></Card>
    <Card><div className="flex justify-between items-center mb-3"><h3 className="font-semibold">Prescribed remedial reviews</h3><Btn onClick={async () => { const r = await post('/schedule/remedial'); setMsg(`${r.scheduled} review sessions added in your peak hours.`); load(); }}>Schedule remedial reviews</Btn></div>
      {msg && <p className="text-sm text-green-700 mb-2">{msg}</p>}
      {d.remedial.length === 0 && <p className="text-sm text-slate-500">No weak topics. Nothing to review.</p>}
      {d.remedial.map(t => <div key={t.id} className="py-2 border-t border-slate-100 text-sm"><b>{t.name}</b> <span className="text-slate-500">({t.subject}) · mastery {t.mastery}%, review until 75%</span>{t.planned && <Badge v="Planned" />}
        {t.prereqWeak && <div className="text-amber-700">Review the prerequisite first: {t.prereqWeak}</div>}</div>)}</Card>
  </>);
}
