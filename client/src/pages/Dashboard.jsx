import React from 'react';
import { useLoad } from '../api.js';
import { Card, Badge, Title, fmtH } from '../ui.jsx';
import { AlertTriangle } from 'lucide-react';
const Kpi = ({ l, v }) => <Card><div className="text-sm text-slate-500">{l}</div><div className="text-2xl font-bold mt-1">{v}</div></Card>;
export default function Dashboard() {
  const [d] = useLoad('/dashboard'); if (!d) return null;
  return (<>
    <Title>Welcome back, {d.user.split(' ')[0]}</Title>
    {d.overload && <div className="mb-4 p-3 rounded-lg bg-amber-50 text-amber-800 text-sm flex gap-2"><AlertTriangle size={18} />Weekly overload: {d.weekPlanned.toFixed(1)}h planned vs {d.free}h free. Open Study Plan and rebalance.</div>}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      <Kpi l="Study hours" v={`${d.hoursDone}/${d.hoursPlanned} hrs`} /><Kpi l="Tasks completed" v={`${d.tasksDone}/${d.tasksTotal}`} /><Kpi l="Subjects" v={d.subjects} /><Kpi l="Upcoming exams" v={d.exams} />
    </div>
    <div className="grid lg:grid-cols-2 gap-4">
      <Card><h3 className="font-semibold mb-3">Today's study plan</h3>
        {d.plan.length === 0 && <p className="text-sm text-slate-500">Nothing planned today. Generate a schedule in Study Plan.</p>}
        {d.plan.map(s => <div key={s.id} className="flex justify-between items-center py-2 border-b border-slate-100 text-sm"><div><b>{s.subject}</b><div className="text-slate-500">{s.topic} · {fmtH(s.hour)} · {s.minutes} min</div></div><Badge v={s.status} /></div>)}
      </Card>
      <Card><h3 className="font-semibold mb-3">Upcoming deadlines</h3>
        {d.deadlines.map(e => <div key={e.id} className="flex justify-between py-2 border-b border-slate-100 text-sm"><div><b>{e.title}</b><div className="text-slate-500">{e.date}</div></div><span className={e.daysLeft <= 7 ? 'text-red-600 font-semibold' : 'text-slate-700'}>{e.daysLeft} days</span></div>)}
      </Card>
      <Card className="lg:col-span-2"><h3 className="font-semibold mb-3 flex gap-2 items-center"><AlertTriangle size={18} className="text-red-500" />Weak topics alert</h3>
        {d.weak.length === 0 && <p className="text-sm text-slate-500">No weak topics. Great work.</p>}
        <div className="grid sm:grid-cols-2 gap-2">{d.weak.map(t => <div key={t.id} className="p-3 bg-red-50 rounded-lg text-sm"><b>{t.name}</b> <span className="text-slate-500">({t.subject})</span><div className="text-red-600">Mastery {t.mastery}%</div></div>)}</div>
      </Card>
    </div>
  </>);
}
