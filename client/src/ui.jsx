import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useLoad, put } from './api.js';
export const Card = ({ children, className = '' }) => <div className={`bg-white border border-slate-200 rounded-xl p-5 ${className}`}>{children}</div>;
export const Btn = ({ children, variant = 'primary', className = '', ...p }) => (
  <button {...p} className={`px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-50 ${variant === 'primary' ? 'bg-brand text-white hover:bg-blue-700' : variant === 'danger' ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-white border border-slate-300 hover:bg-slate-50'} ${className}`}>{children}</button>
);
export const Input = ({ label, ...p }) => <label className="block text-sm mb-3"><span className="text-slate-600">{label}</span><input {...p} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 bg-white" /></label>;
export const Select = ({ label, children, ...p }) => <label className="block text-sm mb-3"><span className="text-slate-600">{label}</span><select {...p} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">{children}</select></label>;
export const Modal = ({ title, onClose, children }) => (
  <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
    <div className="bg-white rounded-xl p-6 w-full max-w-md max-h-[90vh] overflow-auto" onClick={e => e.stopPropagation()}>
      <div className="flex justify-between mb-4"><h3 className="font-semibold text-lg">{title}</h3><button onClick={onClose}><X size={18} /></button></div>{children}
    </div>
  </div>
);
export const Bar = ({ value, color = 'bg-brand' }) => <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${Math.min(100, value || 0)}%` }} /></div>;
const COLORS = { High: 'bg-red-100 text-red-700', Medium: 'bg-amber-100 text-amber-700', Low: 'bg-green-100 text-green-700', Done: 'bg-green-100 text-green-700', Partial: 'bg-amber-100 text-amber-700', Skipped: 'bg-slate-200 text-slate-700', Missed: 'bg-red-100 text-red-700', Planned: 'bg-blue-100 text-blue-700', Mastered: 'bg-green-100 text-green-700', Average: 'bg-amber-100 text-amber-700', Weak: 'bg-red-100 text-red-700', Easy: 'bg-green-100 text-green-700', Hard: 'bg-red-100 text-red-700', 'In Progress': 'bg-blue-100 text-blue-700', 'To-Do': 'bg-slate-200 text-slate-700', Unrated: 'bg-slate-100 text-slate-600' };
export const Badge = ({ v }) => <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${COLORS[v] || 'bg-slate-100'}`}>{v}</span>;
export const Title = ({ children, right }) => <div className="flex items-center justify-between mb-5 flex-wrap gap-2"><h1 className="text-2xl font-bold">{children}</h1><div className="flex gap-2 flex-wrap">{right}</div></div>;
export const fmtH = h => `${String(h).padStart(2, '0')}:00`;

// SS2 weekly busy grid + sleep/wake window (used in Study Plan and Settings)
export function Availability() {
  const [av, reload] = useLoad('/availability'); const [pr, reloadP] = useLoad('/profile'); const [busy, setBusy] = useState(null); const [msg, setMsg] = useState('');
  if (!av || !pr) return null;
  const set = busy || new Set(av.busy.map(b => `${b.day}-${b.hour}`));
  const toggle = k => { const n = new Set(set); n.has(k) ? n.delete(k) : n.add(k); setBusy(n); };
  const save = async () => {
    const r = await put('/availability', { busy: [...set].map(k => ({ day: +k.split('-')[0], hour: +k.split('-')[1] })) });
    await put('/profile', { sleep: pr.sleep, wake: pr.wake }); setMsg(`Saved. ${r.freeHours} free hours per week.`); reload(); reloadP();
  };
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (
    <Card className="mb-6">
      <h3 className="font-semibold mb-3">Weekly availability</h3>
      <div className="flex gap-3 flex-wrap"><Input label="Sleep time" type="time" defaultValue={pr.sleep} onChange={e => (pr.sleep = e.target.value)} /><Input label="Wake-up time" type="time" defaultValue={pr.wake} onChange={e => (pr.wake = e.target.value)} /></div>
      <p className="text-sm text-slate-600 mb-2">Click hours when you are busy. Sleep hours are always blocked. You have <b>{av.freeHours + av.busy.length - set.size} free hours</b> per week.</p>
      <div className="overflow-x-auto"><table className="text-xs"><thead><tr><th></th>{days.map(d => <th key={d} className="px-1">{d}</th>)}</tr></thead><tbody>
        {Array.from({ length: 16 }, (_, i) => i + 6).map(h => <tr key={h}><td className="pr-2 text-slate-500">{fmtH(h)}</td>{days.map((_, d) => <td key={d}><button onClick={() => toggle(`${d}-${h}`)} className={`w-10 h-5 border border-white rounded ${set.has(`${d}-${h}`) ? 'bg-brand' : 'bg-slate-100'}`} /></td>)}</tr>)}
      </tbody></table></div>
      <div className="mt-3 flex items-center gap-3"><Btn onClick={save}>Save availability</Btn><span className="text-sm text-green-700">{msg}</span></div>
    </Card>
  );
}
