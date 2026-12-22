// 🆕 V17.07 → V17.20: 🩹 My mistakes — table with priority, exercise, your sentence, status; filters, counter and 🧹
import React, { useState, useEffect } from 'react';
import { MISTAKES_SQL, CATEGORIES, EXERCISE_LABEL, CONTEXT_SQL, PRIORITY_SQL, PRIORITIES, defaultPriority } from './mistakes.js';

const DAY = 86400000;
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };
const prioOf = r => Number(r.priority) || defaultPriority(r);
const statusOf = r => r.mastered_at ? 'mastered' : (!r.due || new Date(r.due).getTime() <= endOfToday()) ? 'due' : 'learning';
const STATUS = { due: ['🔁 Due today', 'text-orange-300'], learning: ['📈 Learning', 'text-sky-300'], mastered: ['✅ Mastered', 'text-green-300'] };
const PRIO_CLS = { 3: 'bg-red-500/15 text-red-300', 2: 'bg-orange-500/15 text-orange-300', 1: 'bg-slate-500/15 text-slate-300' };
const streak = r => r.mastered_at ? 3 : (Number(r.stability) || 0) >= 7 ? 2 : (Number(r.stability) || 0) >= 3 ? 1 : 0;
const ago = iso => { if (!iso) return ''; const d = Math.floor((Date.now() - new Date(iso).getTime()) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? `${d} days ago` : new Date(iso).toLocaleDateString('en-GB'); };
const inDays = iso => { const d = Math.round((new Date(iso).getTime() - Date.now()) / DAY); return d <= 1 ? 'tomorrow' : `in ${d} days`; };
const FILTERS0 = { search: '', prio: '', kind: '', cat: '', ex: '', status: 'active', sort: 'prio' };

function Highlight({ text, part, cls }) {
    const s = String(text || ''), k = part ? s.toLowerCase().indexOf(String(part).toLowerCase()) : -1;
    if (k < 0) return <>{s}</>;
    return <>{s.slice(0, k)}<mark className={cls}>{s.slice(k, k + part.length)}</mark>{s.slice(k + part.length)}</>;
}

function CountReport({ value, onChange }) { useEffect(() => { onChange && onChange(value); }, [value]); return null; }

export default function MistakesView({ supabase, state, onPractise, contextReady, priorityReady, onCount, reload }) {
    const [rows, setRows] = useState(null);
    const [f, setF] = useState(FILTERS0);
    const [open, setOpen] = useState(null);
    const [edit, setEdit] = useState(null);   // { id, pattern, wrong, correct, explanation, category }
    const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));

    useEffect(() => { if (state === 'ready') load(); }, [state, reload]);
    async function load() {
        const { data } = await supabase.from('mistakes').select('*').is('deleted_at', null).limit(2000);
        setRows(data || []);
    }
    async function patch(r, p) {
        setRows(prev => prev.map(x => x.id === r.id ? { ...x, ...p } : x));
        const { error } = await supabase.from('mistakes').update(p).eq('id', r.id);
        if (error) alert('❌ ' + error.message);
    }
    async function remove(r) {
        if (!confirm(`Delete "${r.pattern}" from My mistakes?`)) return;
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

    const all = rows || [];
    const q = f.search.trim().toLowerCase();
    let list = all.filter(r =>
        (!q || `${r.pattern} ${r.wrong} ${r.correct} ${r.sentence || ''}`.toLowerCase().includes(q))
        && (!f.prio || (f.prio === '32' ? prioOf(r) >= 2 : prioOf(r) === Number(f.prio)))
        && (!f.kind || r.kind === f.kind) && (!f.cat || r.category === f.cat) && (!f.ex || r.exercise === f.ex)
        && (f.status === 'all' || (f.status === 'active' ? !r.mastered_at : statusOf(r) === f.status)));
    const by = {
        prio: (a, b) => prioOf(b) - prioOf(a) || (b.count || 1) - (a.count || 1),
        count: (a, b) => (b.count || 1) - (a.count || 1),
        recent: (a, b) => new Date(b.last_seen || 0) - new Date(a.last_seen || 0),
        ex: (a, b) => String(a.exercise).localeCompare(String(b.exercise)),
        cat: (a, b) => String(a.category).localeCompare(String(b.category))
    };
    list = [...list].sort(by[f.sort] || by.prio);
    const due = all.filter(r => statusOf(r) === 'due').length;
    const filtered = JSON.stringify(f) !== JSON.stringify(FILTERS0);
    const sel = 'p-2 rounded-xl text-xs font-bold bg-slate-900 border border-white/10 text-white';
    const th = (label, key) => <th onClick={key ? () => set('sort', key) : undefined} className={`p-2 ${key ? 'cursor-pointer hover:text-slate-200' : ''} ${f.sort === key ? 'text-teal-300' : ''}`}>{label}</th>;

    const prioBadge = r => { const p = prioOf(r); return <span className={`inline-block whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-black ${PRIO_CLS[p]}`}>{PRIORITIES[p][0]} {PRIORITIES[p][1]}</span>; };
    const mistakeCell = r => <><div className="text-white font-bold">{r.kind === 'natural' ? '💡' : '❌'} {r.pattern}</div><div className="text-xs"><span className="line-through text-red-300/90">{r.wrong}</span> → <b className="text-green-300">{r.correct}</b></div></>;
    const statusCell = r => { const st = statusOf(r), n = streak(r); return <><div className={`text-xs font-bold whitespace-nowrap ${STATUS[st][1]}`}>{STATUS[st][0]}</div><div className="text-[11px] text-slate-500 whitespace-nowrap"><span title="Right answers in a row in Fix it (3 = mastered)" className="tracking-widest">{'●'.repeat(n)}{'○'.repeat(3 - n)}</span>{st === 'learning' && r.due ? ` · back ${inDays(r.due)}` : ''}</div></>; };
    const actions = r => (
        <span className="whitespace-nowrap" onClick={e => e.stopPropagation()}>
            <button onClick={() => onPractise && onPractise([r.id])} title="Practise only this one" className="text-white hover:text-teal-300 px-1.5 text-base">▶</button>
            <button onClick={() => { setOpen(r.id); setEdit({ id: r.id, pattern: r.pattern, wrong: r.wrong, correct: r.correct, explanation: r.explanation || '', category: r.category }); }} title="Edit" className="opacity-70 hover:opacity-100 px-1.5">✏️</button>
            <button onClick={() => remove(r)} title="Delete this mistake" className="opacity-70 hover:opacity-100 px-1.5">🗑</button>
        </span>
    );
    const fixedSentence = r => { const s = String(r.sentence || ''), k = s.toLowerCase().indexOf(String(r.wrong).toLowerCase()); return k < 0 ? <b className="text-green-300">{r.correct}</b> : <>{s.slice(0, k)}<b className="text-green-300">{r.correct}</b>{s.slice(k + r.wrong.length)}</>; };
    const input = (k, label) => <label className="block"><span className="text-[10px] uppercase font-black text-slate-500">{label}</span><input value={edit[k]} onChange={e => setEdit(p => ({ ...p, [k]: e.target.value }))} className="w-full mt-0.5 p-2 rounded-lg bg-slate-900 border border-white/10 text-white text-sm" /></label>;
    const detail = r => (
        <div className="p-3 rounded-xl bg-slate-950/60 text-sm" onClick={e => e.stopPropagation()}>
            {edit && edit.id === r.id ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {input('pattern', 'Rule (pattern)')}
                    <label className="block"><span className="text-[10px] uppercase font-black text-slate-500">Type</span>
                        <select value={edit.category} onChange={e => setEdit(p => ({ ...p, category: e.target.value }))} className="w-full mt-0.5 p-2 rounded-lg bg-slate-900 border border-white/10 text-white text-sm">{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
                    {input('wrong', 'You wrote')}{input('correct', 'Correct')}
                    <div className="sm:col-span-2">{input('explanation', 'Why')}</div>
                    <div className="sm:col-span-2 flex gap-2 justify-end">
                        <button onClick={() => setEdit(null)} className="px-4 py-2 rounded-lg bg-slate-700 text-white font-bold text-xs">Cancel</button>
                        <button onClick={() => { const { id, ...p } = edit; patch(r, p); setEdit(null); }} className="px-4 py-2 rounded-lg bg-teal-600 text-white font-black text-xs">Save</button>
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-x-4 gap-y-1.5">
                    <span className="text-[10px] uppercase font-black text-slate-500 pt-0.5">Exercise</span><span className="text-slate-300">{EXERCISE_LABEL[r.exercise] || r.exercise}{r.context ? <> · <i>«{r.context}»</i></> : ''}</span>
                    {r.sentence && <><span className="text-[10px] uppercase font-black text-slate-500 pt-0.5">You wrote</span><span className="text-slate-200"><Highlight text={r.sentence} part={r.wrong} cls="bg-red-500/20 text-red-200 rounded px-0.5" /></span></>}
                    <span className="text-[10px] uppercase font-black text-slate-500 pt-0.5">Correct</span><span className="text-slate-200">{r.sentence ? fixedSentence(r) : <b className="text-green-300">{r.correct}</b>}</span>
                    {r.explanation && <><span className="text-[10px] uppercase font-black text-slate-500 pt-0.5">Why</span><span className="text-slate-300">{r.explanation}</span></>}
                    <span className="text-[10px] uppercase font-black text-slate-500 pt-1">Priority</span>
                    <span>{priorityReady ? <select value={prioOf(r)} onChange={e => patch(r, { priority: Number(e.target.value) })} className="p-1 rounded-lg bg-slate-900 border border-white/10 text-white text-xs">{[3, 2, 1].map(p => <option key={p} value={p}>{PRIORITIES[p][0]} {PRIORITIES[p][1]}</option>)}</select> : prioBadge(r)}
                        <span className="text-[11px] text-slate-500 ml-2">{priorityReady ? (r.priority ? 'set by the AI; you can change it' : 'estimated from the type; you can change it') : 'estimated from the type (run the SQL above to set it)'}</span></span>
                    <span className="text-[10px] uppercase font-black text-slate-500 pt-0.5">History</span><span className="text-xs text-slate-400">Made {r.count || 1}× · last {ago(r.last_seen)} · Fix it: {streak(r)}/3 right in a row{statusOf(r) === 'learning' && r.due ? ` · back ${inDays(r.due)}` : ''}</span>
                </div>
            )}
        </div>
    );
    const toggle = id => { setOpen(open === id ? null : id); setEdit(null); };

    return (
        <div className="glass-card rounded-2xl h-full flex flex-col shadow-2xl p-4 sm:p-6">
            {/* V17.26: filters stay on top; only the list scrolls (as in My vocabulary) */}
            <div className="flex flex-wrap items-center gap-3 mb-3">
                <h2 className="text-xl font-black text-white">🩹 My mistakes</h2>
                {onPractise && <button onClick={() => onPractise(null)} className="p-2 px-4 rounded-xl text-xs font-black uppercase bg-orange-600 hover:bg-orange-500 text-white">▶ Fix it · {due} due</button>}
                <span className="text-[11px] text-slate-500">Fix it starts with 🔴 critical, then the most repeated.</span>
            </div>
            {(contextReady === false || priorityReady === false) && (
                <div className="mb-3 p-3 rounded-xl bg-orange-900/20 border border-orange-500/30 text-xs text-orange-100 space-y-2">
                    <div><b>SQL to run once</b> in Supabase → SQL Editor{priorityReady === false ? ' (adds the priority column)' : ''}{contextReady === false ? ' (keeps the exercise each mistake came from)' : ''}. It only adds columns.</div>
                    {[contextReady === false && CONTEXT_SQL, priorityReady === false && PRIORITY_SQL].filter(Boolean).map(sql => (
                        <div key={sql} className="flex gap-2 items-center"><code className="flex-1 p-2 rounded bg-slate-900 text-slate-200">{sql}</code>
                            <button onClick={() => navigator.clipboard && navigator.clipboard.writeText(sql)} className="px-3 py-2 rounded-lg bg-teal-700 text-white font-bold">📋 Copy</button></div>
                    ))}
                </div>
            )}
            <div className="flex flex-wrap items-center gap-2 mb-2">
                <button onClick={() => setF(FILTERS0)} title="Clear filters" className={`p-2.5 rounded-xl ${filtered ? 'bg-teal-700 text-white' : 'bg-slate-800 text-slate-400'} hover:text-white`}><i className="fas fa-broom text-sm"></i></button>
                <input value={f.search} onChange={e => set('search', e.target.value)} placeholder="Search a mistake or sentence…" className="p-2 rounded-xl text-sm flex-1 min-w-[160px]" />
                <select value={f.prio} onChange={e => set('prio', e.target.value)} className={sel} title="🔴 Critical: basic errors a C1 examiner penalises or that change the meaning (tense, agreement, word order, wrong word) · 🟠 Important: prepositions, collocations, structures · ⚪ Minor: spelling slips and 💡">
                    <option value="">All priorities</option><option value="3">🔴 Critical</option><option value="2">🟠 Important</option><option value="1">⚪ Minor</option><option value="32">🔴 + 🟠</option>
                </select>
                <select value={f.kind} onChange={e => set('kind', e.target.value)} className={sel}><option value="">❌ + 💡 All types</option><option value="error">❌ Errors</option><option value="natural">💡 More natural</option></select>
                <select value={f.cat} onChange={e => set('cat', e.target.value)} className={sel}><option value="">All categories</option>{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select>
                <select value={f.ex} onChange={e => set('ex', e.target.value)} className={sel}><option value="">All exercises</option>{Object.entries(EXERCISE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <select value={f.status} onChange={e => set('status', e.target.value)} className={sel}><option value="active">To work on</option><option value="due">🔁 Due today</option><option value="learning">📈 Learning</option><option value="mastered">✅ Mastered</option><option value="all">All statuses</option></select>
                <select value={f.sort} onChange={e => set('sort', e.target.value)} className={sel}><option value="prio">Sort: priority</option><option value="count">Sort: most repeated</option><option value="recent">Sort: most recent</option></select>
            </div>
            <p className="text-xs text-slate-400 mb-2">{rows === null ? 'Loading…' : `${list.length} of ${all.length} mistakes`}</p>

                    {rows !== null && <CountReport value={list.length} onChange={onCount} />}
                    <div className="flex-1 min-h-0 overflow-y-auto custom-scroll -mx-1 px-1">
            <table className="hidden md:table w-full text-sm">
                <thead className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md"><tr className="text-[10px] uppercase tracking-widest text-slate-500 text-left border-b border-white/10">
                    {th('Priority', 'prio')}{th('Mistake')}{th('Your sentence')}{th('Exercise', 'ex')}{th('Type', 'cat')}{th('Made', 'count')}{th('Status')}<th className="p-2"></th>
                </tr></thead>
                <tbody>{list.map(r => (
                    <React.Fragment key={r.id}>
                        <tr onClick={() => toggle(r.id)} className="border-b border-white/5 hover:bg-slate-900/60 cursor-pointer align-top">
                            <td className="p-2">{prioBadge(r)}</td>
                            <td className="p-2 min-w-[180px]">{mistakeCell(r)}</td>
                            <td className="p-2 text-slate-300 max-w-md">{r.sentence ? <Highlight text={r.sentence.length > 160 ? r.sentence.slice(0, 160) + '…' : r.sentence} part={r.wrong} cls="bg-red-500/20 text-red-200 rounded px-0.5" /> : <span className="text-slate-600">—</span>}</td>
                            <td className="p-2 whitespace-nowrap text-slate-300">{EXERCISE_LABEL[r.exercise] || r.exercise}</td>
                            <td className="p-2"><span className="inline-block px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[11px] font-bold">{r.category}</span></td>
                            <td className="p-2 whitespace-nowrap"><b className="text-white">{r.count || 1}×</b><div className="text-[11px] text-slate-500">{ago(r.last_seen)}</div></td>
                            <td className="p-2">{statusCell(r)}</td>
                            <td className="p-2">{actions(r)}</td>
                        </tr>
                        {open === r.id && <tr><td colSpan={8} className="p-2">{detail(r)}</td></tr>}
                    </React.Fragment>
                ))}</tbody>
            </table>
            <div className="md:hidden space-y-2">{list.map(r => (
                <div key={r.id} onClick={() => toggle(r.id)} className="p-3 rounded-xl bg-slate-900/60 border border-white/10 text-sm">
                    <div className="flex items-center justify-between gap-2">{prioBadge(r)}<span className="text-[11px] text-slate-400">{EXERCISE_LABEL[r.exercise] || r.exercise} · {r.count || 1}×</span></div>
                    <div className="mt-1.5">{mistakeCell(r)}</div>
                    {r.sentence && <div className="mt-1.5 text-slate-300 text-xs"><Highlight text={r.sentence} part={r.wrong} cls="bg-red-500/20 text-red-200 rounded px-0.5" /></div>}
                    <div className="flex items-center justify-between mt-1.5"><div>{statusCell(r)}</div>{actions(r)}</div>
                    {open === r.id && <div className="mt-2">{detail(r)}</div>}
                </div>
            ))}</div>
            {rows !== null && !list.length && <div className="p-6 text-center text-slate-400 text-sm">{all.length ? 'No mistakes match these filters.' : 'Nothing yet. When an exercise corrects you, choose what to keep in "🩹 For My mistakes".'}</div>}
                    </div>
        </div>
    );
}
