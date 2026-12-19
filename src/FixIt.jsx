// 🆕 V17.08: 🩹 Fix it — practise the saved mistakes until they are mastered (spaced review)
import React, { useState, useEffect, useRef } from 'react';
import { fixFormat, newTaskPrompt, judgeFixPrompt, mistakeAfterResult, dueQuery, MASTERED_DAYS, EXERCISE_LABEL } from './mistakes.js';
import { tone, confetti } from './fx.js';

const SESSION = 8;
const VERDICT = {
    correct: { icon: '✅', label: 'Fixed!', cls: 'border-green-500/50 bg-green-900/20 text-green-100' },
    partial: { icon: '🟡', label: 'Nearly', cls: 'border-yellow-500/50 bg-yellow-900/20 text-yellow-100' },
    wrong: { icon: '❌', label: 'Same mistake', cls: 'border-red-500/50 bg-red-900/20 text-red-100' },
    not_used: { icon: '↻', label: 'Not there yet', cls: 'border-slate-500/50 bg-slate-800/60 text-slate-100' }
};
const DAY = 86400000;
const inDays = iso => { const d = Math.round((new Date(iso).getTime() - Date.now()) / DAY); return d <= 1 ? 'tomorrow' : `in ${d} days`; };

export default function FixIt({ supabase, aiAsk, inSession, onClose, limit = SESSION }) {
    const [rows, setRows] = useState(null);
    const [extra, setExtra] = useState(false);     // practising beyond what's due
    const [idx, setIdx] = useState(0);
    const [task, setTask] = useState('');
    const [loadingTask, setLoadingTask] = useState(false);
    const [answer, setAnswer] = useState('');
    const [checking, setChecking] = useState(false);
    const [result, setResult] = useState(null);
    const [results, setResults] = useState([]);
    const [finished, setFinished] = useState(false);
    const [fx, setFx] = useState('');
    const [err, setErr] = useState('');
    const inputRef = useRef(null);
    const formatsRef = useRef([]);   // decided once per session (saving a result must not change the format)
    const [loadId, setLoadId] = useState(0);

    useEffect(() => { load(false); }, []);
    async function load(anyway) {
        setExtra(anyway);
        let q = anyway
            ? supabase.from('mistakes').select('*').is('deleted_at', null).is('mastered_at', null).order('due', { ascending: true, nullsFirst: true })
            : dueQuery(supabase).order('count', { ascending: false }).order('due', { ascending: true, nullsFirst: true });
        const { data, error } = await q.limit(limit);
        if (error) { setErr(error.message); setRows([]); return; }
        formatsRef.current = (data || []).map(fixFormat);
        setRows(data || []); setIdx(0); setLoadId(n => n + 1);
    }
    const cur = rows && rows[idx];
    const format = formatsRef.current[idx] || 'own';

    useEffect(() => {
        if (!cur) return;
        setAnswer(format === 'own' ? cur.sentence : ''); setResult(null); setErr('');
        if (format === 'new') {
            setLoadingTask(true); setTask('');
            aiAsk(newTaskPrompt(cur)).then(r => setTask(String((r && r.task) || '').trim() || 'Write two sentences about your week.'))
                .catch(() => setTask('Write two sentences about your week.')).finally(() => setLoadingTask(false));
        } else setTask(cur.sentence);
        setTimeout(() => inputRef.current && inputRef.current.focus(), 60);
    }, [idx, loadId]);

    async function check() {
        if (!cur || checking || !answer.trim()) return;
        if (format === 'own' && answer.trim() === String(cur.sentence).trim()) { setErr('You haven\'t changed anything yet — find the mistake and fix it.'); return; }
        setChecking(true); setErr('');
        try {
            const r = await aiAsk(judgeFixPrompt(cur, format, task, answer.trim()));
            const verdict = ['correct', 'partial', 'wrong', 'not_used'].includes(r && r.verdict) ? r.verdict : null;
            if (!verdict) throw new Error('no verdict');
            let patch = null;
            if (verdict !== 'not_used') {
                patch = mistakeAfterResult(cur, verdict);
                await supabase.from('mistakes').update(patch).eq('id', cur.id);
                setRows(prev => prev.map((x, i) => i === idx ? { ...x, ...patch } : x));
                setResults(prev => [...prev, { id: cur.id, pattern: cur.pattern, verdict, mastered: !!patch.mastered_at }]);
            }
            setResult({ verdict, note: String(r.note || ''), model: String(r.model || ''), other: String(r.other || ''), patch });
            const kind = verdict === 'correct' ? 'good' : verdict === 'partial' ? 'half' : verdict === 'wrong' ? 'bad' : '';
            if (kind) { setFx(kind); tone(kind); setTimeout(() => setFx(''), 900); }
            if (patch && patch.mastered_at) confetti(60); else if (verdict === 'correct') confetti(25);
        } catch (e) { console.warn('[Fix it] check failed', e); setErr(`The AI could not check it${e && e.message && e.message !== 'no verdict' ? ` (${e.message})` : ''}. Wait a moment and try again.`); }
        setChecking(false);
    }
    function next() {
        if (idx + 1 < rows.length) setIdx(idx + 1);
        else {
            setFinished(true);
            if (results.length && results.filter(r => r.verdict === 'correct').length / results.length >= 0.65) tone('done');
        }
    }

    const header = (
        <div className="flex items-start justify-between gap-3 mb-4">
            <div>
                <h2 className="text-2xl sm:text-3xl font-black main-gradient">🩹 Fix it</h2>
                <p className="text-sm text-slate-300 mt-1">{rows && rows.length && !finished ? `${idx + 1}/${rows.length}${rows.length - idx - 1 ? ` · ${rows.length - idx - 1} left` : ' · last one'}` : 'Your own mistakes, until they stick'}</p>
            </div>
            {!inSession && <button onClick={onClose} title="Close" className="text-slate-400 hover:text-white text-3xl leading-none px-1">×</button>}
        </div>
    );

    if (rows === null) return <div className="w-full max-w-2xl mx-auto">{header}<p className="text-slate-300 animate-pulse">Loading…</p></div>;
    if (!rows.length) return (
        <div className="w-full max-w-2xl mx-auto text-center space-y-4">
            {header}
            <div className="text-5xl">🌿</div>
            <p className="text-slate-200">{err || (extra ? 'Nothing to practise: every saved mistake is mastered, or the list is empty.' : 'Nothing is due today. Well done!')}</p>
            <div className="grid grid-cols-2 gap-2">
                {!extra && <button onClick={() => load(true)} className="py-3 rounded-2xl bg-slate-700 hover:bg-slate-600 text-white font-bold">Practise anyway</button>}
                <button onClick={onClose} className={`py-3 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black ${extra ? 'col-span-2' : ''}`}>Close</button>
            </div>
        </div>
    );

    if (finished) {
        const fixed = results.filter(r => r.verdict === 'correct').length;
        const mastered = results.filter(r => r.mastered);
        return (
            <div className="w-full max-w-2xl mx-auto space-y-4 text-center">
                <div className="text-6xl">🩹</div>
                <h2 className="text-2xl font-black text-white">{fixed} of {results.length} fixed</h2>
                {mastered.length > 0 && <p className="text-green-300 font-bold">🏆 Mastered: {mastered.map(m => m.pattern).join(', ')}</p>}
                <div className="text-left rounded-2xl bg-slate-800/60 border border-white/10 divide-y divide-white/5">
                    {results.map((r, k) => <div key={k} className="px-4 py-2 text-sm flex gap-2"><span>{VERDICT[r.verdict].icon}</span><span className="flex-1 text-white">{r.pattern}</span>{r.mastered && <span className="text-green-300 text-xs font-bold">mastered</span>}</div>)}
                </div>
                <button onClick={onClose} className="w-full py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black uppercase">{inSession ? 'Continue ▶' : 'Close'}</button>
            </div>
        );
    }

    return (
        <div className="w-full max-w-2xl mx-auto">
            {header}
            <style>{`@keyframes fxShake{0%,100%{transform:none}25%{transform:translateX(-9px)}50%{transform:translateX(8px)}75%{transform:translateX(-5px)}}
                @keyframes fxGlow{0%{box-shadow:0 0 0 0 rgba(74,222,128,.85)}100%{box-shadow:0 0 0 20px rgba(74,222,128,0)}}
                @media (prefers-reduced-motion: reduce){.fx-anim{animation:none!important}}`}</style>
            <div className="rounded-3xl p-5 sm:p-7 mb-4 bg-gradient-to-br from-orange-700 to-rose-700 shadow-2xl fx-anim"
                style={fx === 'bad' ? { animation: 'fxShake .5s' } : fx === 'good' ? { animation: 'fxGlow .8s' } : undefined}>
                <div className="text-xs font-black uppercase tracking-widest text-white/75">
                    {cur.kind === 'natural' ? '💡 Make it sound natural' : '❌ Fix the mistake'} · {cur.category}{cur.count > 1 ? ` · made ${cur.count}×` : ''}
                </div>
                <div className="mt-3 text-lg text-white leading-snug">
                    {format === 'own'
                        ? <>{cur.context
                                ? <div className="text-sm text-white/85 mb-2">From {EXERCISE_LABEL[cur.exercise] || cur.exercise}{cur.exercise === 'translation' ? ' of' : ':'} <i>«{cur.context}»</i></div>
                                : <div className="text-xs text-white/60 mb-2">{EXERCISE_LABEL[cur.exercise] || ''} · original exercise not saved (only this point is checked)</div>}
                            You wrote: <i>“{cur.sentence}”</i><div className="text-sm text-white/80 mt-2">Find the {cur.kind === 'natural' ? 'part that doesn\'t sound natural' : 'mistake'} and rewrite the sentence correctly.</div></>
                        : loadingTask ? <span className="animate-pulse text-white/80">Preparing a new situation…</span>
                            : <>💬 {task}<div className="text-sm text-white/80 mt-2">Answer in 1–2 sentences of your own.</div></>}
                </div>
            </div>

            {!result && (
                <>
                    <textarea ref={inputRef} value={answer} onChange={e => setAnswer(e.target.value)} rows={3}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check(); } }}
                        className="w-full p-4 rounded-2xl bg-slate-900 border border-white/10 text-white text-base focus:border-teal-400 outline-none resize-none" />
                    {err && <p className="text-sm text-orange-300 mt-2">{err}</p>}
                    <div className="grid grid-cols-2 gap-2 mt-3">
                        <button onClick={next} className="py-3 rounded-xl font-black text-sm bg-slate-700 hover:bg-slate-600 text-white">Skip</button>
                        <button onClick={check} disabled={!answer.trim() || checking || loadingTask} className="py-3 rounded-xl font-black text-sm bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-40">{checking ? 'Checking…' : 'Check ▶'}</button>
                    </div>
                </>
            )}

            {result && (
                <div className="space-y-3">
                    <div className={`p-4 rounded-2xl border ${VERDICT[result.verdict].cls}`}>
                        <div className="font-black text-lg">{VERDICT[result.verdict].icon} {VERDICT[result.verdict].label}</div>
                        {result.note && <div className="text-sm mt-1">{result.note}</div>}
                    </div>
                    {result.verdict !== 'not_used' && <div className="p-4 rounded-2xl bg-slate-800/70 border border-white/10 text-sm space-y-1.5">
                        <div className="text-white"><b>{cur.pattern}</b>: <span className="line-through text-red-300/80">{cur.wrong}</span> → <b className="text-green-300">{cur.correct}</b></div>
                        {cur.explanation && <div className="text-slate-300">💡 {cur.explanation}</div>}
                        {result.model && <div className="text-teal-200">✨ {result.model}</div>}
                        {result.other && <div className="text-slate-400 text-xs">📝 Other notes (don't count): {result.other}</div>}
                        {result.patch && <div className="text-xs font-bold text-teal-200">{result.patch.mastered_at ? `🏆 Mastered! It won't come back unless you make it again.` : `🔁 Comes back ${inDays(result.patch.due)}`}</div>}
                    </div>}
                    {result.verdict === 'not_used' ? (
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={next} className="py-4 rounded-2xl bg-slate-700 hover:bg-slate-600 text-white font-black">Skip</button>
                            <button autoFocus onClick={() => { setResult(null); setTimeout(() => inputRef.current && inputRef.current.focus(), 50); }} className="py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black">↻ Try again</button>
                        </div>
                    ) : (
                        <button autoFocus onClick={next} className="w-full py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black uppercase text-lg">{idx + 1 < rows.length ? 'Next ▶' : 'Finish ▶'}</button>
                    )}
                </div>
            )}
        </div>
    );
}
