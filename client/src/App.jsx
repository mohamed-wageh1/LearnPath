import React, { useState } from 'react';
import { LayoutDashboard, BookOpen, CalendarClock, Timer, GraduationCap, LineChart, Settings as Cog, LogOut } from 'lucide-react';
import { post } from './api.js';
import { Btn, Input, Card } from './ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Subjects from './pages/Subjects.jsx';
import Plan from './pages/Plan.jsx';
import Focus from './pages/Focus.jsx';
import Exams from './pages/Exams.jsx';
import Progress from './pages/Progress.jsx';
import Settings from './pages/Settings.jsx';

function Auth({ onLogin }) {
  const [mode, setMode] = useState('login'); const [f, setF] = useState({ email: '', password: '', name: '' }); const [err, setErr] = useState('');
  const go = async () => {
    try {
      if (mode === 'reset') { await post('/auth/reset', f); setMode('login'); setErr('Password updated. Log in now.'); return; }
      const r = await post('/auth/' + mode, f); localStorage.setItem('lp_token', r.token); onLogin();
    } catch (e) { setErr(e.message); }
  };
  const s = k => e => setF({ ...f, [k]: e.target.value });
  return (
    <div className="min-h-screen flex items-center justify-center bg-navy p-4">
      <Card className="w-full max-w-sm">
        <h1 className="text-2xl font-bold text-brand">LearnPath</h1><p className="text-slate-500 mb-4 text-sm">Your smart study planner</p>
        {mode === 'register' && <Input label="Name" value={f.name} onChange={s('name')} />}
        <Input label="Email" type="email" autoComplete="off" value={f.email} onChange={s('email')} />
        <Input label={mode === 'reset' ? 'New password' : 'Password'} type="password" autoComplete="off" value={f.password} onChange={s('password')} />
        {err && <p className="text-sm text-red-600 mb-2">{err}</p>}
        <Btn className="w-full" onClick={go}>{mode === 'login' ? 'Log in' : mode === 'register' ? 'Create account' : 'Reset password'}</Btn>
        <div className="flex justify-between mt-3 text-sm text-brand">
          <button onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create account' : 'Back to log in'}</button>
          <button onClick={() => setMode('reset')}>Forgot password?</button>
        </div>
      </Card>
    </div>
  );
}

const NAV = [['Dashboard', LayoutDashboard, Dashboard], ['My Subjects', BookOpen, Subjects], ['Study Plan', CalendarClock, Plan], ['Focus & Cognitive Lab', Timer, Focus], ['Exams & Revision', GraduationCap, Exams], ['Progress & Analytics', LineChart, Progress], ['Settings & Profile', Cog, Settings]];

export default function App() {
  const [authed, setAuthed] = useState(!!localStorage.getItem('lp_token'));
  const [page, setPage] = useState(0); const [session, setSession] = useState(null);
  if (!authed) return <Auth onLogin={() => setAuthed(true)} />;
  const Page = NAV[page][2];
  const logout = async () => { await post('/auth/logout'); localStorage.removeItem('lp_token'); setAuthed(false); };
  return (
    <div className="flex min-h-screen">
      <aside className="w-60 bg-navy text-slate-300 p-4 flex flex-col shrink-0">
        <div className="text-white font-bold text-xl mb-6 px-2">Learn<span className="text-brand">Path</span></div>
        {NAV.map(([name, Icon], i) => <button key={name} onClick={() => setPage(i)} className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm mb-1 text-left ${page === i ? 'bg-brand text-white' : 'hover:bg-slate-800'}`}><Icon size={18} />{name}</button>)}
        <button onClick={logout} className="mt-auto flex items-center gap-3 px-3 py-2 text-sm hover:bg-slate-800 rounded-lg"><LogOut size={18} />Log out</button>
      </aside>
      <main className="flex-1 p-8 overflow-auto"><Page go={setPage} session={session} setSession={setSession} /></main>
    </div>
  );
}
