// 🆕 V17.07: 🩹 My mistakes view — the learner's own recurring errors (❌) and unnatural English (💡)
import React, { useState, useEffect } from 'react';
import { MISTAKES_SQL, CATEGORIES, EXERCISE_LABEL, CONTEXT_SQL } from './mistakes.js';

export default function MistakesView({ supabase, state, onPractise, contextReady }) {
    const [rows, setRows] = useState([]);
    const [kind, setKind] = useState('all');
    const [cat, setCat] = useState('all');
    const [sort, setSort] = useState('count');
    const [open, setOpen] = useState(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => { if (state === 'ready') load(); }, [state, kind, cat, sort]);
    async function load() {
        setLoading(true);
        let q = supabase.from('mistakes').select('*').is('deleted_at', null);
        if (kind !== 'all') q = q.eq('kind', kind);
        if (cat !== 'all') q = q.eq('category', cat);
        q = sort === 'count' ? q.order('count', { ascending: false }).order('last_seen', { ascending: false }) : q.order('last_seen', { ascending: false });
        const { data } = await q.limit(500);
        setRows(data || []); setLoading(false);
    }
    async function dismiss(r) {
        if (!confirm(`Remove "${r.pattern}"? (use it when it isn't really a mistake)`)) return;
        await supabase.from('mistakes').update({ deleted_at: new Date().toISOString() }).eq('id', r.id);
        setRows(prev => prev.filter(x => x.id !== r.id));
    }

    if (state === 'missing') return (
        <div className="glass-card rounded-2xl p-6 max-w-3xl mx-auto space-y-3">
            <h2 className="text-xl font-black text-white">🩹 My mistakes — one step first</h2>
            <p className="text-sm text-slate-300">It needs its own table in Supabase. Copy this SQL, paste it in Supabase → SQL Editor and press Run (the DROP line only resets this table's access rule). Then reload the app.</p>
            <pre className="text-[11px] p-3 rounded-xl bg-slate-900 text-slate-300 overflow-x-auto whitespace-pre-wrap max-h-72">{MISTAKES_SQL}</pre>
            <button onClick={() => navigator.clipboard && navigator.clipboard.writeText(MISTAKES_SQL)} className="px-4 py-2 text-sm font-bold rounded-lg bg-teal-700 text-white">📋 Copy SQL</button>
        </div>
    );
    if (state !== 'ready') return <div className="text-center text-slate-400 py-10">Loading…</div>;

    const errors = rows.filter(r => r.kind === 'error').length, natural = rows.length - errors;
    return (
        <div className="glass-card rounded-2xl h-full overflow-y-auto custom-scroll shadow-2xl p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-2 mb-3">
                {onPractise && <button onClick={onPractise} className="order-last sm:order-none p-2 px-4 rounded-xl text-xs font-black uppercase bg-orange-600 hover:bg-orange-500 text-white">▶ Fix it</button>}
                <h2 className="text-lg font-black text-white mr-auto">🩹 My mistakes <span className="text-sm text-slate-400 font-bold">· ❌ {errors} · 💡 {natural}</span></h2>
                <select value={kind} onChange={e => setKind(e.target.value)} className="p-2 rounded-xl text-xs font-bold uppercase">
                    <option value="all">❌ + 💡</option><option value="error">❌ Errors</option><option value="natural">💡 More natural</option>
                </select>
                <select value={cat} onChange={e => setCat(e.target.value)} className="p-2 rounded-xl text-xs font-bold uppercase">
                    <option value="all">All types</option>{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={sort} onChange={e => setSort(e.target.value)} className="p-2 rounded-xl text-xs font-bold uppercase">
                    <option value="count">Most repeated</option><option value="recent">Most recent</option>
                </select>
            </div>
            {contextReady === false && (
                <div className="mb-3 p-3 rounded-xl bg-orange-900/20 border border-orange-500/30 text-xs text-orange-100 space-y-2">
                    <div><b>One more SQL line</b> so each mistake keeps the exercise it came from (the Spanish sentence, the question…), and 🩹 Fix it can check it properly. It only adds a column.</div>
                    <div className="flex gap-2 items-center"><code className="flex-1 p-2 rounded bg-slate-900 text-slate-200">{CONTEXT_SQL}</code>
                        <button onClick={() => navigator.clipboard && navigator.clipboard.writeText(CONTEXT_SQL)} className="px-3 py-2 rounded-lg bg-teal-700 text-white font-bold">📋 Copy</button></div>
                </div>
            )}
            <p className="text-xs text-slate-400 mb-3">Saved from your vocabulary exercises (My Sentence, Writing, Translation, Talk). Cambridge practice is kept apart. Practise them with ▶ Fix it: they come back until you get them right three times on different days.</p>
            <div className="divide-y divide-white/5 rounded-xl border border-white/10">
                {rows.map(r => (
                    <div key={r.id} className="p-3 text-sm">
                        <div className="flex items-start gap-2">
                            <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex-1 text-left">
                                <div className="text-white"><span>{r.kind === 'natural' ? '💡' : '❌'}</span> <b>{r.pattern}</b>{r.mastered_at && <span className="ml-2 text-xs font-black px-2 py-0.5 rounded-full bg-green-600/30 text-green-200">✅ mastered</span>}{r.count > 1 && <span className="ml-2 text-xs font-black px-2 py-0.5 rounded-full bg-orange-600/30 text-orange-200">×{r.count}</span>}</div>
                                <div className="text-xs mt-0.5"><span className="line-through text-red-300/80">{r.wrong}</span> → <span className="text-green-300 font-bold">{r.correct}</span> <span className="text-slate-400">· {r.category}</span></div>
                            </button>
                            <button onClick={() => dismiss(r)} title="Not a mistake — remove it" className="text-sm opacity-60 hover:opacity-100">✖</button>
                        </div>
                        {open === r.id && (
                            <div className="mt-2 p-3 rounded-xl bg-slate-900/70 space-y-1 text-xs text-slate-300">
                                {r.explanation && <div>💡 {r.explanation}</div>}
                                {r.context && <div>🧩 Exercise: <i>«{r.context}»</i></div>}
                                {r.sentence && <div>✍️ <i>“{r.sentence}”</i></div>}
                                <div className="text-slate-400">{EXERCISE_LABEL[r.exercise] || r.exercise} · last {new Date(r.last_seen).toLocaleDateString('en-GB')}</div>
                            </div>
                        )}
                    </div>
                ))}
                {!rows.length && !loading && <div className="p-6 text-center text-slate-400 text-sm">Nothing yet. When an exercise corrects you, choose what to keep in "🩹 For My mistakes".</div>}
            </div>
        </div>
    );
}
