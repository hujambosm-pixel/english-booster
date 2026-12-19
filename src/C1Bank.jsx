// 🆕 V17.05: 🎓 C1 Bank — Cambridge questions, separate from the personal vocabulary list
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { C1_PARTS, C1_SQL, whenText, checkItem, TAGS } from './keyWord.js';

const PAGE = 50;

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
export function C1ItemEditor({ supabase, row, onSaved, onDeleted, onClose }) {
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
        const { error } = await supabase.from('c1_items').update({ data, tags }).eq('id', row.id);
        setSaving(false);
        if (error) { alert('❌ ' + error.message); return; }
        onSaved({ ...row, data, tags });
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
                    <h2 className="text-xl font-black main-gradient">✏️ Edit question</h2>
                    <span className="text-xs text-slate-400">{row.source === 'doc' ? `📘 ${row.ref || ''}` : '✨ AI'} · Part {row.part}</span>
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
                <div className="p-3 rounded-xl bg-white text-slate-900 text-sm">{data.first}<div className="text-center font-black my-1">{data.key}</div>{data.before} <b className="text-indigo-700 underline">{data.answer}</b> {data.after}</div>
                {problem && <p className="text-sm text-orange-300">⚠ {problem}</p>}
                <div className="flex gap-2 pt-1">
                    <button onClick={remove} className="px-4 py-3 rounded-xl bg-red-900/50 hover:bg-red-800 text-red-200 font-bold text-sm">🗑 Delete</button>
                    <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-sm">Cancel</button>
                    <button onClick={save} disabled={saving} className="flex-1 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-black text-sm disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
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

export default function C1Bank({ supabase, state, onPractise }) {
    const [part, setPart] = useState(4);
    const [source, setSource] = useState('all');
    const [onlySaved, setOnlySaved] = useState(false);
    const [search, setSearch] = useState('');
    const [rows, setRows] = useState([]);
    const [count, setCount] = useState(0);
    const [page, setPage] = useState(0);
    const [loading, setLoading] = useState(false);
    const [open, setOpen] = useState(null);
    const [msg, setMsg] = useState('');
    const [editing, setEditing] = useState(null); // V17.06

    useEffect(() => { if (state === 'ready') load(0); }, [state, part, source, onlySaved, search]);

    async function load(p) {
        setLoading(true);
        let q = supabase.from('c1_items').select('*', { count: 'exact' }).eq('part', part).is('deleted_at', null);
        if (source !== 'all') q = q.eq('source', source);
        if (onlySaved) q = q.eq('saved', true);
        if (search.trim()) q = q.ilike('data->>first', `%${search.trim()}%`);
        const { data, count: c, error } = await q.order('id', { ascending: true }).range(p * PAGE, p * PAGE + PAGE - 1);
        setLoading(false);
        if (error) { setMsg('❌ ' + error.message); return; }
        setRows(prev => p === 0 ? (data || []) : [...prev, ...(data || [])]);
        setCount(c || 0); setPage(p);
    }

    async function importFile(e) {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
            const parsed = JSON.parse(await file.text());
            const incoming = itemsFromFile(parsed);
            if (!incoming.length) { setMsg('No questions found in that file.'); return; }
            const { added, skipped } = await importC1Rows(supabase, incoming);
            setMsg(`✅ Imported ${added} question${added === 1 ? '' : 's'}${skipped ? ` (${skipped} were already in the bank)` : ''}.`);
            load(0);
        } catch (err) { setMsg('❌ Import failed: ' + (err.message || err)); }
    }

    async function patch(row, p) {
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, ...p } : r));
        await supabase.from('c1_items').update(p).eq('id', row.id);
    }

    if (state === 'missing') return (
        <div className="glass-card rounded-2xl p-6 max-w-3xl mx-auto space-y-3">
            <h2 className="text-xl font-black text-white">🎓 C1 Bank — one step first</h2>
            <p className="text-sm text-slate-300">The bank needs its own table in Supabase. Copy this SQL, paste it in Supabase → SQL Editor and press Run. Then reload the app.</p>
            <pre className="text-[11px] p-3 rounded-xl bg-slate-900 text-slate-300 overflow-x-auto whitespace-pre-wrap max-h-72">{C1_SQL}</pre>
            <button onClick={() => navigator.clipboard && navigator.clipboard.writeText(C1_SQL)} className="px-4 py-2 text-sm font-bold rounded-lg bg-teal-700 text-white">📋 Copy SQL</button>
        </div>
    );
    if (state !== 'ready') return <div className="text-center text-slate-400 py-10">Loading…</div>;

    const partInfo = C1_PARTS.find(p => p.part === part);
    return (
        <div className="glass-card rounded-2xl h-full overflow-y-auto custom-scroll shadow-2xl p-4 sm:p-6">
            <div className="flex flex-wrap gap-2 mb-4">
                {C1_PARTS.map(p => (
                    <button key={p.part} onClick={() => { setPart(p.part); setOpen(null); }}
                        className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold ${part === p.part ? 'bg-teal-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                        {p.icon} Part {p.part} · {p.name}{!p.ready && <span className="ml-1 opacity-70">(soon)</span>}
                    </button>
                ))}
            </div>

            {!partInfo.ready ? (
                <p className="text-slate-300 text-sm">Part {part} ({partInfo.name}) is coming: send me examples and I'll add its exercise. Its questions can already be stored in this bank.</p>
            ) : (
                <>
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search a sentence…" className="p-2 rounded-xl text-sm flex-1 min-w-[160px]" />
                        <select value={source} onChange={e => setSource(e.target.value)} className="p-2 rounded-xl text-xs font-bold uppercase">
                            <option value="all">All sources</option><option value="doc">📘 From documents</option><option value="ai">✨ Written by AI</option>
                        </select>
                        <button onClick={() => setOnlySaved(v => !v)} className={`p-2 px-3 rounded-xl text-xs font-bold ${onlySaved ? 'bg-yellow-500 text-slate-900' : 'bg-slate-800 text-slate-300'}`}>⭐ Saved only</button>
                        <label className="p-2 px-3 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer" title="Import questions from a JSON file (for example the one prepared from your document)">
                            📥 Import questions<input type="file" accept=".json" onChange={importFile} className="hidden" />
                        </label>
                        <button onClick={() => onPractise(part)} className="p-2 px-4 rounded-xl text-xs font-black uppercase bg-amber-600 hover:bg-amber-500 text-white">▶ Practise</button>
                    </div>
                    {msg && <p className="text-sm mb-3 text-slate-200">{msg}</p>}
                    <p className="text-xs text-slate-400 mb-2">{count.toLocaleString()} question{count === 1 ? '' : 's'}{loading ? ' · loading…' : ''}</p>
                    <div className="divide-y divide-white/5 rounded-xl border border-white/10">
                        {rows.map(r => {
                            const d = r.data || {};
                            const isOpen = open === r.id;
                            return (
                                <div key={r.id} className="p-3 text-sm">
                                    <div className="flex items-start gap-2">
                                        <button onClick={() => setOpen(isOpen ? null : r.id)} className="flex-1 text-left">
                                            <div className="text-white">{d.first}</div>
                                            <div className="text-xs text-slate-400 mt-0.5"><b className="text-slate-200">{d.key}</b> · {r.source === 'doc' ? `📘 ${r.ref || ''}` : '✨ AI'}{r.attempts ? ` · done ${r.attempts}× · last ${r.last_marks}/2 · back ${whenText(r.due)}` : ' · not done yet'}</div>
                                        </button>
                                        <button onClick={() => patch(r, { saved: !r.saved })} title={r.saved ? 'Saved' : 'Save'} className="text-lg">{r.saved ? '⭐' : '☆'}</button>
                                        <button onClick={() => setEditing(r)} title="Edit (delete is inside)" className="text-sm opacity-70 hover:opacity-100">✏️</button>
                                    </div>
                                    {isOpen && (
                                        <div className="mt-2 p-3 rounded-xl bg-slate-900/70 space-y-1">
                                            <div className="text-slate-300">{d.before} <b className="text-teal-300">{d.answer}</b> {d.after}</div>
                                            {d.key_answer && d.key_answer !== d.answer && <div className="text-xs text-slate-400">Answer key: {d.key_answer}</div>}
                                            {(d.alternatives || []).length > 0 && <div className="text-xs text-slate-400">Also accepted: {d.alternatives.join(' · ')}</div>}
                                            {d.explanation && <div className="text-xs text-slate-400">💡 {d.explanation}</div>}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {!rows.length && !loading && <div className="p-6 text-center text-slate-400 text-sm">No questions yet. Use 📥 Import questions, or ✨ New in the Key Word exercise.</div>}
                    </div>
                    {editing && <C1ItemEditor supabase={supabase} row={editing} onClose={() => setEditing(null)}
                        onSaved={r => { setRows(prev => prev.map(x => x.id === r.id ? r : x)); setEditing(null); }}
                        onDeleted={id => { setRows(prev => prev.filter(x => x.id !== id)); setCount(c => c - 1); setEditing(null); }} />}
                    {rows.length < count && <button onClick={() => load(page + 1)} className="mt-3 w-full py-2 rounded-xl bg-slate-800 text-slate-300 text-sm font-bold">Load more</button>}
                </>
            )}
        </div>
    );
}
