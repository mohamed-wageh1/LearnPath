import React, { useState } from 'react';
import { useLoad, put, post } from '../api.js';
import { Card, Btn, Input, Title, Availability, fmtH } from '../ui.jsx';

export default function Settings() {
  const [p, reload] = useLoad('/profile'); const [cal, loadCal] = useLoad('/calendar'); const [msg, setMsg] = useState(''); const [f, setF] = useState(null);
  if (!p || !cal) return null; const v = f || p; const s = k => e => setF({ ...v, [k]: e.target.value });
  return (<>
    <Title>Settings & Profile</Title>
    <Card className="mb-6 max-w-xl"><h3 className="font-semibold mb-3">Student profile</h3>
      <Input label="Name" value={v.name || ''} onChange={s('name')} /><Input label="Major" value={v.major || ''} onChange={s('major')} /><Input label="Year of study" type="number" value={v.year || ''} onChange={s('year')} />
      <Btn onClick={async () => { await put('/profile', { ...v, year: +v.year }); setMsg('Profile saved.'); reload(); }}>Save profile</Btn> <span className="text-sm text-green-700 ml-2">{msg}</span></Card>
    <Availability />
    <Card><h3 className="font-semibold mb-3">External calendar sync (simulation)</h3>
      <div className="flex gap-2 mb-3"><Btn onClick={async () => { await post('/calendar/import'); loadCal(); }}>Import Google Calendar events</Btn>
        <Btn variant="secondary" disabled={!cal.conflicts.length} onClick={async () => { await post('/calendar/resolve'); loadCal(); }}>Resolve {cal.conflicts.length} conflicts</Btn></div>
      {cal.events.map(e => <div key={e.id} className="text-sm py-1 border-t border-slate-100">{e.title} · {e.date} · {fmtH(e.hour)}</div>)}
      {cal.conflicts.map(c => <div key={c.id} className="text-sm text-amber-700 mt-1">Conflict: study session at {fmtH(c.hour)} on {c.date} overlaps “{c.event}”</div>)}
    </Card></>);
}
