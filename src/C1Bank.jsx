// 🆕 V17.05: 🎓 C1 Exam (was "C1 Bank") — Cambridge questions, separate from the personal vocabulary list
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { C1_PARTS, C1_SQL, whenText, checkItem, TAGS, solvePrompt, reviewPrompt, sameAnswer, acceptedAnswers } from './keyWord.js';


/** Rows to insert from an import file: { items: [...] }, an array, or a full app backup. */
export function itemsFromFile(parsed) {
    const list = Array.isArray(parsed) ? parsed : parsed && parsed.tables ? (parsed.tables.c1_items || []) : (parsed && parsed.items) || [];
    return list.map(x => {
        const data = x.data || { first: x.first, key: x.key, before: x.before || '', after: x.after || '', answer: x.answer, alternatives: x.alternatives || [], key_answer: x.key_answer || '', explanation: x.explanation || '' };
        const row = { part: Number(x.part) || 4, source: x.source || 'doc', ref: x.ref || null, data, tags: x.tags || null };
        for (const k of ['saved', 'stability', 'due', 'lapses', 'attempts', 'best_marks', 'last_marks', 'last_practised', 'created_at', 'deleted_at']) if (x[k] !== undefined && x[k] !== null) row[k] = x[k];
        return row;
    }).filter(r => r.data && r.data.first && (r.part !== 4 || (r.data.key && r.data.answer)));
}

/** V17.06: ✏️ edit a C1 question (Part 4 fields), with 🗑 Delete inside. */
export function C1ItemEditor({ supabase, row, onSaved, onDeleted, onClose, aiAsk }) {
    const isNew = !row.id; // 🆕 V17.24: "+ → ✍️ Write it myself" uses this form too
    const [aiCheck, setAiCheck] = useState(null); // { busy } | { ok, problems, solved }
    const d0 = row.data || {};
    const [f, setF] = useState({
        first: d0.first || '', key: d0.key || '', before: d0.before || '', answer: d0.answer || '', after: d0.after || '',
        alternatives: (d0.alternatives || []).join('\n'), key_answer: d0.key_answer || '', explanation: d0.explanation || ''
    });
    const [tags, setTags] = useState(row.tags || []);
    const [saving, setSaving] = useState(false);
    const set = k => e => setF(prev => ({ ...prev, [k]: e.target.value }));
    const data = { ...d0, ...f, key: f.key.trim().toUpperCase(), alternatives: f.alternatives.split('\n').map(x => x.trim()).filter(Boolean) };
    const problem = row.part === 4 ? checkItem(data) : null;
    async function save() {
        setSaving(true);
        if (isNew) {
            const { data: saved, error } = await supabase.from('c1_items').insert({ part: row.part || 4, source: 'manual', data, tags }).select().single();
            setSaving(false);
            if (error) { alert('❌ ' + error.message); return; }
            onSaved(saved); return;
        }
        const { error } = await supabase.from('c1_items').update({ data, tags }).eq('id', row.id);
        setSaving(false);
        if (error) { alert('❌ ' + error.message); return; }
        onSaved({ ...row, data, tags });
    }
    async function checkWithAI() {
        if (!aiAsk) return;
        setAiCheck({ busy: true });
        try {
            const solved = String(((await aiAsk(solvePrompt(data, true), true, { best: true })) || {}).answer || '');
            const rev = await aiAsk(reviewPrompt(data, solved), true, { best: true });
            const other = solved && !acceptedAnswers(data).some(x => sameAnswer(x, solved)) ? solved : '';
            setAiCheck({ ok: !!(rev && rev.ok) && !other, problems: [...((rev && rev.problems) || []), ...(other ? [`A solver answered "${other}": add it to "Also accepted" if it is correct.`] : [])], add: (rev && rev.add_alternatives) || [] });
        } catch (e) { setAiCheck({ ok: false, problems: ['The AI check could not run: ' + (e.message || e)] }); }
    }
    async function remove() {
        if (!confirm('Delete this question from the C1 bank?')) return;
        const deleted_at = new Date().toISOString();
        const { error } = await supabase.from('c1_items').update({ deleted_at }).eq('id', row.id);
        if (error) { alert('❌ ' + error.message); return; }
        onDeleted(row.id);
    }
    const field = (label, k, rows = 1, hint) => (
        <label className="block">
            <span className="text-[11px] uppercase font-black text-slate-400 tracking-widest">{label}</span>
            {hint && <span className="text-[11px] text-slate-500 ml-2">{hint}</span>}
            {rows > 1 ? <textarea rows={rows} value={f[k]} onChange={set(k)} className="w-full mt-1 p-2.5 rounded-xl text-sm bg-slate-900 border border-white/10 text-white" />
                : <input value={f[k]} onChange={set(k)} className="w-full mt-1 p-2.5 rounded-xl text-sm bg-slate-900 border border-white/10 text-white" />}
        </label>
    );
    // rendered on <body> so no parent container (blur, scroll) can sit on top of it
    return createPortal(
        <div className="fixed inset-0 bg-black/90 flex items-start sm:items-center justify-center p-3 overflow-y-auto" style={{ zIndex: 300 }}>
            <div className="glass-card rounded-3xl w-full max-w-xl p-5 sm:p-6 space-y-3 my-4">
                <div className="flex items-center justify-between">
                    <h2 className="text-xl font-black main-gradient">{isNew ? '✍️ Add a question' : '✏️ Edit question'}</h2>
                    <span className="text-xs text-slate-400">{isNew ? '' : row.source === 'ai' ? '✨ · ' : '✍️ · '}Part {row.part || 4} · {(C1_PARTS.find(p => p.part === (row.part || 4)) || {}).name}</span>
                </div>
                {field('First sentence', 'first', 2)}
                {field('Key word', 'key')}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{field('Before the gap', 'before', 2)}{field('After the gap', 'after', 2)}</div>
                {field('Answer', 'answer', 1, '3–6 words with the key word')}
                {field('Also accepted', 'alternatives', 3, 'one per line')}
                {field('Answer key as printed', 'key_answer', 1, 'optional')}
                {field('Explanation', 'explanation', 2)}
                <div>
                    <span className="text-[11px] uppercase font-black text-slate-400 tracking-widest">Tests</span>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                        {TAGS.map(t => (
                            <button key={t} type="button" onClick={() => setTags(v => v.includes(t) ? v.filter(x => x !== t) : [...v, t])}
                                className={`px-2 py-1 rounded-lg text-xs font-bold ${tags.includes(t) ? 'bg-teal-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{t}</button>
                        ))}
                    </div>
                </div>
                <div className="text-[11px] uppercase font-black text-slate-400 tracking-widest">Preview — as in the exam</div>
                <div className="p-3 rounded-xl bg-white text-slate-900 text-sm select-none">{data.first}<div className="text-center font-black my-1">{data.key}</div>{data.before} <b className="text-indigo-700 underline">{data.answer}</b> {data.after}</div>
                {problem ? <p className="text-sm text-orange-300">⚠ {problem}</p> : <p className="text-sm text-green-300">✓ Follows the Part 4 rules (key word unchanged, 3–6 words)</p>}
                {aiAsk && !problem && <div className="text-sm">
                    <button type="button" onClick={checkWithAI} disabled={aiCheck && aiCheck.busy} className="px-3 py-2 rounded-lg bg-purple-700 hover:bg-purple-600 text-white font-bold text-xs disabled:opacity-50">{aiCheck && aiCheck.busy ? 'Checking…' : '✨ Check with AI (optional)'}</button>
                    {aiCheck && !aiCheck.busy && (aiCheck.ok ? <span className="ml-2 text-green-300">✓ The AI found no problem.</span>
                        : <div className="mt-2 text-orange-200 text-xs space-y-1">{(aiCheck.problems || []).map((p, i) => <div key={i}>⚠ {p}</div>)}</div>)}
                    {aiCheck && aiCheck.add && aiCheck.add.length > 0 && <div className="mt-1 text-xs text-slate-300">Other answers it would accept: {aiCheck.add.join(' · ')}</div>}
                </div>}
                <div className="flex gap-2 pt-1">
                    {!isNew && <button onClick={remove} className="px-4 py-3 rounded-xl bg-red-900/50 hover:bg-red-800 text-red-200 font-bold text-sm">🗑 Delete</button>}
                    <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm">Cancel</button>
                    <button onClick={save} disabled={saving || (isNew && !!problem)} className="flex-1 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-black text-sm disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
                </div>
            </div>
        </div>,
        document.body
    );
}

/** Insert questions that aren't in the bank yet (same part, first sentence and key word = same question). */
export async function importC1Rows(supabase, incoming) {
    const seen = new Set();
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('c1_items').select('part, data->>first, data->>key').range(from, from + 999);
        if (error) throw error;
        for (const r of data || []) seen.add(`${r.part}|${r.first}|${r.key}`);
        if (!data || data.length < 1000) break;
    }
    const fresh = incoming.filter(r => !seen.has(`${r.part}|${r.data.first}|${r.data.key}`));
    for (let i = 0; i < fresh.length; i += 200) {
        const { error } = await supabase.from('c1_items').insert(fresh.slice(i, i + 200));
        if (error) throw error;
    }
    return { added: fresh.length, skipped: incoming.length - fresh.length };
}

const DAYMS = 86400000;
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };
/** 🆕 V17.20: status of a question from its review data */
export function c1Status(r) {
    if (!r.attempts) return 'new';
    if (r.due && new Date(r.due).getTime() <= endOfToday()) return 'due';
    if ((Number(r.stability) || 0) >= 10 && r.last_marks === 2) return 'learnt';
    return 'learning';
}
const STATUS = { new: ['🆕 Not done', 'text-slate-200'], due: ['🔁 Due today', 'text-orange-300'], learning: ['📈 Learning', 'text-sky-300'], learnt: ['✅ Learnt', 'text-green-300'] };
const SOURCES = { mine: '✍️ Added by me', ai: '✨ Made by AI' };
const srcOf = r => r.source === 'ai' ? 'ai' : 'mine';
const srcIcon = r => r.source === 'ai' ? (r.data && r.data.approved ? '✨✓' : '✨') : '✍️';
const srcTip = r => r.source === 'ai' ? (r.data && r.data.approved ? 'Made by AI · approved by you' : 'Made by AI · not approved yet') : 'Added by me';
const marksCls = v => v === 2 ? 'text-green-300' : v === 1 ? 'text-yellow-300' : 'text-red-300';
const FILTERS0 = { search: '', fav: false, src: '', status: '', tag: '', sort: 'ref' };

// 🆕 V17.20: 🎓 C1 Exam — the list as a table (filters, counter, 🧹, ⭐, ▶ practise the filtered questions)
function CountReport({ value, onChange }) { useEffect(() => { onChange && onChange(value); }, [value]); return null; }

export default function C1Bank({ supabase, state, onPractise, onCount, onPart, onTag, aiAsk, addRequest, reload }) {
    const [part, setPart] = useState(4);
    const [all, setAll] = useState(null);
    const [f, setF] = useState(FILTERS0);
    const [open, setOpen] = useState(null);
    const [showAns, setShowAns] = useState(false);
    const [msg, setMsg] = useState('');
    const [editing, setEditing] = useState(null);
    const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));

    useEffect(() => { if (state === 'ready') load(); }, [state, part, reload]); // reload: after practising, keep the filters
    useEffect(() => { onPart && onPart(part); }, [part]);
    useEffect(() => { onTag && onTag(f.tag); }, [f.tag]);
    // "+ → ✍️ Write it myself" from the header opens an empty editor for the active part
    const addSeen = React.useRef(addRequest); // only a NEW click opens the form (not a remount)
    useEffect(() => { if (addRequest && addRequest !== addSeen.current) { addSeen.current = addRequest; setEditing({ part, data: {}, tags: [] }); } }, [addRequest]);
    async function load() {
        setAll(null);
        const out = [];
        for (let from = 0; ; from += 1000) {
            const { data, error } = await supabase.from('c1_items').select('*').eq('part', part).is('deleted_at', null).order('id', { ascending: true }).range(from, from + 999);
            if (error) { setMsg('❌ ' + error.message); setAll([]); return; }
            out.push(...(data || []));
            if (!data || data.length < 1000) break;
        }
        setAll(out);
    }
    async function patch(row, p) {
        setAll(prev => prev.map(r => r.id === row.id ? { ...r, ...p } : r));
        const { error } = await supabase.from('c1_items').update(p).eq('id', row.id);
        if (error) setMsg('❌ ' + error.message);
    }

    if (state === 'missing') return (
        <div className="glass-card rounded-2xl p-6 max-w-3xl mx-auto space-y-3">
            <h2 className="text-xl font-black text-white">🎓 C1 Exam — one step first</h2>
            <p className="text-sm text-slate-300">The questions need their own table in Supabase. Copy this SQL, paste it in Supabase → SQL Editor and press Run. Then reload the app.</p>
            <pre className="text-[11px] p-3 rounded-xl bg-slate-900 text-slate-300 overflow-x-auto whitespace-pre-wrap max-h-72">{C1_SQL}</pre>
            <button onClick={() => navigator.clipboard && navigator.clipboard.writeText(C1_SQL)} className="px-4 py-2 text-sm font-bold rounded-lg bg-teal-700 text-white">📋 Copy SQL</button>
        </div>
    );
    if (state !== 'ready') return <div className="text-center text-slate-400 py-10">Loading…</div>;

    const partInfo = C1_PARTS.find(p => p.part === part);
    const rows = all || [];
    const tags = [...new Set(rows.flatMap(r => r.tags || []))].sort();
    const q = f.search.trim().toLowerCase();
    let list = rows.filter(r => {
        const d = r.data || {};
        return (!q || `${d.first} ${d.key} ${d.before} ${d.after}`.toLowerCase().includes(q)) && (!f.fav || r.saved)
            && (!f.src || srcOf(r) === f.src) && (!f.status || c1Status(r) === f.status) && (!f.tag || (r.tags || []).includes(f.tag));
    });
    if (f.sort === 'worst') list = [...list].sort((a, b) => (a.attempts ? a.best_marks ?? 0 : 9) - (b.attempts ? b.best_marks ?? 0 : 9));
    else if (f.sort === 'tries') list = [...list].sort((a, b) => (b.attempts || 0) - (a.attempts || 0));
    else if (f.sort === 'due') list = [...list].sort((a, b) => (a.due ? new Date(a.due) : Infinity) - (b.due ? new Date(b.due) : Infinity));
    const filtered = JSON.stringify(f) !== JSON.stringify(FILTERS0);
    const sel = 'p-2 rounded-xl text-xs font-bold bg-slate-900 border border-white/10 text-white';
    const star = r => <button onClick={e => { e.stopPropagation(); patch(r, { saved: !r.saved }); }} title={r.saved ? 'Favourite' : 'Add to favourites'} className="text-lg leading-none">{r.saved ? '⭐' : '☆'}</button>;
    const actions = r => (
        <span className="whitespace-nowrap" onClick={e => e.stopPropagation()}>
            <button onClick={() => onPractise([r.id])} title="Practise only this one" className="text-white hover:text-teal-300 px-1.5 text-base">▶</button>
            <button onClick={() => setEditing(r)} title="Edit (delete is inside)" className="opacity-70 hover:opacity-100 px-1.5">✏️</button>
        </span>
    );
    const keyLine = d => <div className="text-xs text-slate-400 mt-0.5"><span className="px-1.5 py-0.5 rounded-md bg-teal-600 text-white font-black mr-1">{d.key}</span>{d.before} <span className="tracking-widest text-slate-500">______</span> {d.after}</div>;
    const statusCell = r => { const st = c1Status(r); return <><div className={`text-xs font-bold whitespace-nowrap ${STATUS[st][1]}`}>{STATUS[st][0]}</div>{st !== 'new' && st !== 'due' && r.due && <div className="text-[11px] text-slate-500">back {whenText(r.due)}</div>}</>; };
    const mk = (r, k) => r.attempts ? <b className={marksCls(r[k])}>{r[k] ?? 0}/2</b> : <span className="text-slate-600">—</span>;
    const detail = r => { const d = r.data || {}; return (
        <div className="p-3 rounded-xl bg-slate-950/60 text-sm space-y-1">
            <div><span className="text-[11px] uppercase font-black text-slate-500 mr-2">Answer</span>{showAns
                ? <>{d.before} <b className="text-green-300">{d.answer}</b> {d.after}{(d.alternatives || []).length > 0 && <div className="text-xs text-slate-400 mt-1">Also accepted: {d.alternatives.join(' · ')}</div>}{d.explanation && <div className="text-xs text-slate-400 mt-1">💡 {d.explanation}</div>}</>
                : <button onClick={e => { e.stopPropagation(); setShowAns(true); }} className="px-3 py-1 rounded-full bg-slate-800 text-slate-200 text-xs font-bold">👁 Show answer</button>}</div>
            <div className="text-xs text-slate-400"><span className="text-[11px] uppercase font-black text-slate-500 mr-2">Your attempts</span>{r.attempts ? `${r.attempts} · last ${r.last_marks}/2 · best ${r.best_marks}/2${r.last_practised ? ` · last practised ${new Date(r.last_practised).toLocaleDateString()}` : ''}` : 'not done yet'}</div>
        </div>); };
    const toggle = id => { setOpen(open === id ? null : id); setShowAns(false); };

    return (
        <div className="glass-card rounded-2xl h-full flex flex-col shadow-2xl p-4 sm:p-6">
            {/* V17.26: filters stay on top; only the list scrolls (as in My vocabulary) */}
            <div className="flex flex-wrap gap-2 mb-4">
                {C1_PARTS.map(p => (
                    <button key={p.part} onClick={() => { setPart(p.part); setOpen(null); }}
                        className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold ${part === p.part ? 'bg-teal-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                        {p.icon} Part {p.part} · {p.name}{!p.ready && <span className="ml-1 opacity-70">(soon)</span>}
                    </button>
                ))}
            </div>

            {!partInfo.ready ? (
                <p className="text-slate-300 text-sm">Part {part} ({partInfo.name}) is coming: send me examples and I'll add its exercise. Its questions can already be stored here.</p>
            ) : (
                <>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                        <button onClick={() => setF(FILTERS0)} title="Clear filters" className={`p-2.5 rounded-xl ${filtered ? 'bg-teal-700 text-white' : 'bg-slate-800 text-slate-400'} hover:text-white`}><i className="fas fa-broom text-sm"></i></button>
                        <input value={f.search} onChange={e => set('search', e.target.value)} placeholder="Search a sentence or key word…" className="p-2 rounded-xl text-sm flex-1 min-w-[160px]" />
                        <button onClick={() => set('fav', !f.fav)} title="Favourites only" className={`p-2 px-3 rounded-xl text-base ${f.fav ? 'bg-yellow-500/20 border border-yellow-400/60' : 'bg-slate-800 border border-white/10'}`}>{f.fav ? '⭐' : '☆'}</button>
                        <select value={f.src} onChange={e => set('src', e.target.value)} className={sel}><option value="">All sources</option>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                        <select value={f.status} onChange={e => set('status', e.target.value)} className={sel}><option value="">All statuses</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
                        <select value={f.tag} onChange={e => set('tag', e.target.value)} className={sel}><option value="">All structures</option>{tags.map(t => <option key={t} value={t}>{t}</option>)}</select>
                        <select value={f.sort} onChange={e => set('sort', e.target.value)} className={sel}><option value="ref">Sort: test order</option><option value="due">Sort: next review</option><option value="worst">Sort: lowest best score</option><option value="tries">Sort: most attempts</option></select>
                        <button onClick={() => onPractise(list.map(r => r.id))} disabled={!list.length} className="p-2 px-4 rounded-xl text-xs font-black uppercase bg-orange-600 hover:bg-orange-500 text-white disabled:opacity-40">▶ Practise {list.length}</button>
                    </div>
                    {msg && <p className="text-sm mb-2 text-slate-200">{msg}</p>}
                    <p className="text-xs text-slate-400 mb-2">{all === null ? 'Loading…' : `${list.length.toLocaleString()} of ${rows.length.toLocaleString()} questions · ▶ Practise uses the filters`}</p>

                    {all !== null && <CountReport value={list.length} onChange={onCount} />}
                    <div className="flex-1 min-h-0 overflow-y-auto custom-scroll -mx-1 px-1">
                    {/* desktop: table */}
                    <table className="hidden md:table w-full text-sm">
                        <thead className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md"><tr className="text-[10px] uppercase tracking-widest text-slate-500 text-left border-b border-white/10">
                            <th className="p-2 w-8">⭐</th><th className="p-2">Question</th><th className="p-2">Structure</th><th className="p-2">Source</th><th className="p-2">Tries</th><th className="p-2">Last</th><th className="p-2">Best</th><th className="p-2">Status</th><th className="p-2"></th>
                        </tr></thead>
                        <tbody>{list.map(r => { const d = r.data || {}; return (
                            <React.Fragment key={r.id}>
                                <tr onClick={() => toggle(r.id)} className="border-b border-white/5 hover:bg-slate-900/60 cursor-pointer align-top">
                                    <td className="p-2">{star(r)}</td>
                                    <td className="p-2"><div className="text-white">{d.first}</div>{keyLine(d)}</td>
                                    <td className="p-2">{(r.tags || []).map(t => <span key={t} className="inline-block whitespace-nowrap px-2 py-0.5 mr-1 mb-1 rounded-full bg-slate-800 text-slate-300 text-[11px] font-bold">{t}</span>)}</td>
                                    <td className="p-2 text-base" title={srcTip(r)}>{srcIcon(r)}</td>
                                    <td className="p-2 text-slate-300">{r.attempts || <span className="text-slate-600">0</span>}</td>
                                    <td className="p-2">{mk(r, 'last_marks')}</td><td className="p-2">{mk(r, 'best_marks')}</td>
                                    <td className="p-2">{statusCell(r)}</td>
                                    <td className="p-2">{actions(r)}</td>
                                </tr>
                                {open === r.id && <tr><td colSpan={9} className="p-2">{detail(r)}</td></tr>}
                            </React.Fragment>); })}</tbody>
                    </table>
                    {/* mobile: cards */}
                    <div className="md:hidden space-y-2">{list.map(r => { const d = r.data || {}; return (
                        <div key={r.id} onClick={() => toggle(r.id)} className="p-3 rounded-xl bg-slate-900/60 border border-white/10">
                            <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2">{star(r)}<span className="text-sm" title={srcTip(r)}>{srcIcon(r)}</span></span>{statusCell(r)}</div>
                            <div className="text-white text-sm mt-1.5">{d.first}</div>{keyLine(d)}
                            <div className="flex items-center justify-between mt-1.5"><span className="text-[11px] text-slate-400">{(r.tags || []).join(' · ')}{r.attempts ? ` · last ${r.last_marks}/2 · best ${r.best_marks}/2` : ''}</span>{actions(r)}</div>
                            {open === r.id && <div className="mt-2">{detail(r)}</div>}
                        </div>); })}</div>
                    {all !== null && !list.length && <div className="p-6 text-center text-slate-400 text-sm">{rows.length ? 'No questions match these filters.' : 'No questions yet. Use ✨ New in the Key Word exercise.'}</div>}
                    </div>

                    {editing && <C1ItemEditor supabase={supabase} aiAsk={aiAsk} row={editing} onClose={() => setEditing(null)}
                        onSaved={r => { setAll(prev => prev.some(x => x.id === r.id) ? prev.map(x => x.id === r.id ? r : x) : [...prev, r]); setEditing(null); }}
                        onDeleted={id => { setAll(prev => prev.filter(x => x.id !== id)); setEditing(null); }} />}
                </>
            )}
        </div>
    );
}
