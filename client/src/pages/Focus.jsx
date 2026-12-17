import React, { useState, useEffect, useRef } from 'react';
import { useLoad, post, patch } from '../api.js';
import { Card, Btn, Title, Bar } from '../ui.jsx';

// SS6 focus timer with Page Visibility API distraction detector
function Timer({ session, setSession, rec }) {
  const work = (session?.minutes || rec || 25) * 60;
  const [mode, setMode] = useState('work'); const [left, setLeft] = useState(work); const [run, setRun] = useState(false); const [dist, setDist] = useState(0); const [alert, setAlert] = useState(''); const [rounds, setRounds] = useState(0); const spent = useRef(0);
  const runRef = useRef(run), modeRef = useRef(mode); runRef.current = run; modeRef.current = mode;
  useEffect(() => { window.Notification?.requestPermission?.(); }, []);
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && runRef.current && modeRef.current === 'work') {
        setDist(d => d + 1); setAlert('You switched tabs. Stay with your session.');
        try { if (window.Notification?.permission === 'granted') new Notification('LearnPath', { body: 'Distraction detected. Come back to your study session.' }); } catch {}
      }
    };
    document.addEventListener('visibilitychange', onVis); return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  useEffect(() => {
    if (!run) return; const id = setInterval(() => setLeft(l => { if (mode === 'work') spent.current++; return l - 1; }), 1000); return () => clearInterval(id);
  }, [run, mode]);
  useEffect(() => { // automatic switch work <-> break
    if (left > 0) return;
    if (mode === 'work') { const r = rounds + 1; setRounds(r); setMode('break'); setLeft((r % 4 === 0 ? 15 : 5) * 60); } else { setMode('work'); setLeft(work); }
  }, [left]);
  const stop = async () => {
    setRun(false); const mins = Math.round(spent.current / 60);
    if (session && mins > 0) { await patch('/sessions/' + session.id, { status: mins >= session.minutes ? 'Done' : 'Partial', doneMinutes: mins }); setAlert(`Session saved: ${mins} min focused.`); setSession(null); }
    setMode('work'); setLeft(work); spent.current = 0;
  };
  const mm = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
  return (
    <Card className="text-center"><h3 className="font-semibold">{session ? `${session.subject}: ${session.topic}` : 'Free focus session'}</h3>
      <div className={`text-6xl font-bold my-4 ${mode === 'break' ? 'text-green-600' : 'text-brand'}`}>{mm}</div>
      <div className="text-sm text-slate-500 mb-3">{mode === 'work' ? 'Focus time' : 'Break time'} · Distractions: <b className="text-red-600">{dist}</b></div>
      {alert && <div className="mb-3 p-2 rounded bg-amber-50 text-amber-800 text-sm">{alert}</div>}
      <div className="flex gap-2 justify-center flex-wrap">
        {!run ? <Btn onClick={() => setRun(true)}>{left === work && spent.current === 0 ? 'Start' : 'Resume'}</Btn> : <Btn variant="secondary" onClick={() => setRun(false)}>Pause</Btn>}
        <Btn variant="secondary" onClick={() => setLeft(l => l + 300)}>Extend +5 min</Btn><Btn variant="danger" onClick={stop}>Stop</Btn>
      </div>
    </Card>
  );
}

// SS5 cognitive test: memory (words) + concentration (reaction grid)
const WORDS = ['river', 'candle', 'planet', 'garden', 'mirror', 'bridge', 'pencil', 'forest', 'window', 'silver', 'ladder', 'camera', 'island', 'basket', 'engine', 'rocket'];
function Cognitive({ onDone }) {
  const [step, setStep] = useState('idle'); const [shown, setShown] = useState([]); const [pick, setPick] = useState([]); const [opts, setOpts] = useState([]); const [mem, setMem] = useState(0);
  const [n, setN] = useState(0); const [cell, setCell] = useState(0); const [hits, setHits] = useState(0); const [times, setTimes] = useState([]); const t0 = useRef(0);
  const start = () => { const sh = [...WORDS].sort(() => Math.random() - 0.5).slice(0, 6); setShown(sh); setOpts([...WORDS].sort(() => Math.random() - 0.5).slice(0, 12).concat(sh).filter((v, i, a) => a.indexOf(v) === i).sort(() => Math.random() - 0.5)); setPick([]); setStep('show'); setTimeout(() => setStep('recall'), 6000); };
  const startConc = () => { setStep('conc'); setN(0); setHits(0); setTimes([]); next(); };
  const next = () => { setCell(Math.floor(Math.random() * 9)); t0.current = performance.now(); };
  const click = i => {
    const ok = i === cell, tm = performance.now() - t0.current, nt = [...times, tm], nh = hits + (ok ? 1 : 0);
    setTimes(nt); setHits(nh);
    if (n + 1 >= 10) finish(nh, nt); else { setN(n + 1); next(); }
  };
  const finish = async (h, t) => { const r = await post('/cognitive', { memCorrect: mem, memTotal: 6, concCorrect: h, concTotal: 10, avgMs: t.reduce((a, b) => a + b, 0) / t.length }); setStep('idle'); onDone(r); };
  const submitMem = () => { const ok = pick.filter(w => shown.includes(w)).length, bad = pick.length - ok; setMem(Math.max(0, ok - bad)); startConc(); };
  return (
    <Card><h3 className="font-semibold mb-2">Cognitive assessment</h3>
      {step === 'idle' && <><p className="text-sm text-slate-600 mb-3">About one minute. Memorize 6 words, recall them, then click the highlighted square 10 times as fast as you can.</p><Btn onClick={start}>Start test</Btn></>}
      {step === 'show' && <div className="text-center"><p className="text-sm mb-2">Memorize these words (6 seconds)</p><div className="text-xl font-semibold">{shown.join(' · ')}</div></div>}
      {step === 'recall' && <><p className="text-sm mb-2">Select the words you saw</p><div className="flex flex-wrap gap-2 mb-3">{opts.map(w => <button key={w} onClick={() => setPick(p => p.includes(w) ? p.filter(x => x !== w) : [...p, w])} className={`px-3 py-1 rounded-full border text-sm ${pick.includes(w) ? 'bg-brand text-white' : 'bg-white'}`}>{w}</button>)}</div><Btn onClick={submitMem}>Next: concentration</Btn></>}
      {step === 'conc' && <><p className="text-sm mb-2">Click the blue square ({n + 1}/10)</p><div className="grid grid-cols-3 gap-2 w-48">{Array.from({ length: 9 }, (_, i) => <button key={i} onClick={() => click(i)} className={`h-14 rounded ${i === cell ? 'bg-brand' : 'bg-slate-200'}`} />)}</div></>}
    </Card>
  );
}

export default function Focus({ session, setSession }) {
  const [cog, load] = useLoad('/cognitive'); const [res, setRes] = useState(null); const c = res || cog;
  return (<>
    <Title>Focus & Cognitive Lab</Title>
    <div className="grid lg:grid-cols-2 gap-4">
      <Timer key={session?.id || 0} session={session} setSession={setSession} rec={c?.rec} />
      <div className="space-y-4">
        <Cognitive onDone={r => { setRes(r); load(); }} />
        {c && <Card><h3 className="font-semibold mb-3">Your cognitive profile</h3>
          <div className="text-sm mb-1">Memory score: <b>{c.memory}%</b></div><Bar value={c.memory} /><div className="text-sm mt-3 mb-1">Concentration score: <b>{c.conc}%</b></div><Bar value={c.conc} />
          <p className="mt-3 text-sm">Recommended session length: <b>{c.rec} min</b> · Peak study period: <b>{c.peak}</b></p></Card>}
      </div>
    </div></>);
}
