// 🆕 V17.04 → V17.05: 🔑 Key Word — C1 Advanced Use of English Part 4, from the C1 bank (Cambridge only)
import React, { useState, useEffect, useRef } from 'react';
import { RUBRIC, FIRST_NUMBER, ITEMS, generatePrompt, checkItem, solvePrompt, reviewPrompt, verifyPrompt, nearDuplicate, sameAnswer, acceptedAnswers, countWords, hasKeyWord,
    markByRules, markPrompt, cleanMark, itemAfterResult, whenText, TAGS, keyHalves } from './keyWord.js';
import { C1ItemEditor } from './C1Bank.jsx';
import { tone, confetti } from './fx.js';
const PASS = 0.65; // C1 pass mark is around 60–65 %

const MODES = [
    { key: 'review', icon: '🔁', label: 'Review', desc: 'Questions that are due again (the ones you failed come back sooner).' },
    { key: 'bank', icon: '📘', label: 'Bank', desc: 'Questions from your documents. Ones you haven\'t done come first.' },
    { key: 'saved', icon: '⭐', label: 'Saved', desc: 'Only the questions you starred.' },
    { key: 'new', icon: '✨', label: 'New', desc: 'New questions written by the AI, modelled on real ones and checked strictly. They are added to the bank.' }
];
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.toISOString(); };

export default function KeyWord({ supabase, aiAsk, onClose, presetIds = null, presetNew = null }) {
    // 🆕 V17.26: "+ → ✨ Create with AI" makes ONE question at a time ("✨ Create another" after answering it)
    const [newN, setNewN] = useState(presetNew ? 1 : ITEMS);
    const NEW_N = newN;
    const rejectsRef = useRef({});
    const [mode, setMode] = useState(null);
    const [counts, setCounts] = useState(null);
    const [rows, setRows] = useState([]);          // c1_items rows for this session
    const [total, setTotal] = useState(ITEMS);
    const [idx, setIdx] = useState(0);
    const [answer, setAnswer] = useState('');
    const [marking, setMarking] = useState(false);
    const [result, setResult] = useState(null);
    const [scores, setScores] = useState([]);
    const [finished, setFinished] = useState(false);
    const [genStatus, setGenStatus] = useState('');
    const [noMore, setNoMore] = useState(false);
    const [err, setErr] = useState('');
    const [editing, setEditing] = useState(false); // V17.06
    const [fx, setFx] = useState('');               // V17.06: good | half | bad (card animation)
    const examplesRef = useRef([]);
    const buildingRef = useRef(false);
    const aliveRef = useRef(true);
    const inputRef = useRef(null);

    const [showRubric, setShowRubric] = useState(false);
    const [approved, setApproved] = useState({});
    const allRef = useRef([]);
    useEffect(() => { aliveRef.current = true; loadCounts(); if (presetIds && presetIds.length) startList(presetIds); else if (presetNew) start('new'); return () => { aliveRef.current = false; }; }, []);
    // 🆕 V17.20: ▶ Practise from the C1 Exam list = exactly the questions you filtered (or the one you picked)
    async function startList(ids) {
        setMode('list'); setErr(''); setIdx(0); setScores([]); setFinished(false); setResult(null); setAnswer(''); setNoMore(false);
        const list = [];
        for (let i = 0; i < ids.length; i += 100) {
            const { data, error } = await base().in('id', ids.slice(i, i + 100));
            if (error) { setErr(error.message); return; }
            list.push(...(data || []));
        }
        const order = new Map(ids.map((id, k) => [id, k]));
        list.sort((a, b) => order.get(a.id) - order.get(b.id));
        if (!list.length) setErr('No questions to practise with these filters.');
        setRows(list); setTotal(list.length);
    }
    useEffect(() => { if (mode === 'new') fillNew(); }, [mode, idx, rows.length, newN]);
    useEffect(() => { if (rows[idx] && !result) setTimeout(() => inputRef.current && inputRef.current.focus(), 50); }, [idx, rows.length, result]);

    const base = () => supabase.from('c1_items').select('*').eq('part', 4).is('deleted_at', null);
    async function loadCounts() {
        const head = q => q.then(r => r.count || 0);
        const c = sel => supabase.from('c1_items').select('id', { count: 'exact', head: true }).eq('part', 4).is('deleted_at', null);
        const [due, bank, fresh, saved] = await Promise.all([
            head(c().lte('due', endOfToday())), head(c().neq('source', 'ai')), head(c().neq('source', 'ai').eq('attempts', 0)), head(c().eq('saved', true))
        ]);
        if (aliveRef.current) setCounts({ review: due, bank, fresh, saved });
    }

    async function start(m) {
        setMode(m); setErr(''); setIdx(0); setScores([]); setFinished(false); setResult(null); setAnswer(''); setNoMore(false);
        if (m === 'new') {
            const { data } = await base().limit(1000);
            examplesRef.current = (data || []).filter(r => r.source !== 'ai' || (r.data && r.data.approved));
            allRef.current = data || [];
            setRows([]); setTotal(NEW_N);
            return;
        }
        let q = base();
        if (m === 'review') q = q.lte('due', endOfToday()).order('due', { ascending: true }).limit(ITEMS);
        else if (m === 'saved') q = q.eq('saved', true).order('last_practised', { ascending: true, nullsFirst: true }).limit(40);
        else q = q.neq('source', 'ai').order('attempts', { ascending: true }).limit(60);
        const { data, error } = await q;
        if (error) { setErr(error.message); return; }
        let list = data || [];
        if (m === 'bank') { const min = list.length ? list[0].attempts : 0; list = [...shuffle(list.filter(r => r.attempts === min)), ...shuffle(list.filter(r => r.attempts !== min))]; }
        if (m === 'saved') list = shuffle(list);
        list = list.slice(0, ITEMS);
        if (!list.length) setErr(m === 'review' ? 'Nothing to review today. Try 📘 Bank or ✨ New.' : m === 'saved' ? 'You haven\'t starred any question yet. Use ⭐ after answering one.' : 'The bank is empty. Import your questions from the 🎓 C1 Bank view.');
        setRows(list); setTotal(list.length);
    }

    // ✨ New: write, check, solve blind and review each question before showing it
    async function buildNew() {
        rejectsRef.current = {};
        const ex = examplesRef.current;
        const avoid = rows.map(r => r.data.key);
        for (let tryNo = 0; tryNo < 8; tryNo++) {
            if (!aliveRef.current) return null;
            try {
                setGenStatus(tryNo ? `Rejected a question that wasn't exam standard — writing another (${tryNo + 1}/8)…` : 'Writing a question…');
                const examples = shuffle(ex).slice(0, 4).map(r => r.data);
                const focus = presetNew && presetNew.focus ? presetNew.focus : Math.random() < 0.6 ? shuffle(TAGS)[0] : '';
                const d = await aiAsk(generatePrompt(examples, focus, avoid));
                if (!d) continue;
                d.key = String(d.key || '').normalize('NFKC').replace(/[^A-Za-z]/g, '').toUpperCase();
                d.alternatives = (d.alternatives || []).filter(a => a && !sameAnswer(a, d.answer));
                const bad = checkItem(d);
                if (bad) { reject('rules'); console.log('[Key Word] rejected by the rules:', bad, d); continue; }
                if (nearDuplicate(d, [...allRef.current, ...rows])) { reject('too close to one you have'); console.log('[Key Word] too close to a question already in the bank', d); continue; }
                setGenStatus('Checking it has one clear answer…');
                const solved = String(((await aiAsk(solvePrompt(d))) || {}).answer || '');
                // V17.24: a second blind solve — both solvers must land on an accepted answer
                const solved2 = String(((await aiAsk(solvePrompt(d, true))) || {}).answer || '');
                const rev = await aiAsk(reviewPrompt(d, solved));
                if (!rev || rev.ok !== true) { reject('editor'); console.log('[Key Word] rejected by the editor:', rev && rev.problems, d); continue; }
                const extra = (rev.add_alternatives || []).filter(a => a && hasKeyWord(a, d.key) && countWords(a) >= 3 && countWords(a) <= 6 && !acceptedAnswers(d).some(x => sameAnswer(x, a)));
                d.alternatives = [...d.alternatives, ...extra];
                if (solved && !acceptedAnswers(d).some(x => sameAnswer(x, solved))) { reject('more than one answer'); console.log('[Key Word] the solver found another answer the editor did not accept:', solved, d); continue; }
                if (!solved || !solved2 || !acceptedAnswers(d).some(x => sameAnswer(x, solved2))) { reject('solvers disagreed'); console.log('[Key Word] the second solver did not reach an accepted answer:', solved2, d); continue; }
                setGenStatus('Final check by a second examiner…');
                const ver = await aiAsk(verifyPrompt(d));
                if (!ver || ver.ok !== true) { reject('final examiner'); console.log('[Key Word] rejected by the final check:', ver && ver.reasons, d); continue; }
                const tags = (Array.isArray(rev.tags) && rev.tags.length ? rev.tags : Array.isArray(d.tags) ? d.tags : []).filter(t => TAGS.includes(t)).slice(0, 2);
                if (!Array.isArray(d.parts) || d.parts.length !== 2) d.parts = keyHalves(d);
                const { data: row, error } = await supabase.from('c1_items').insert({ part: 4, source: 'ai', data: { first: d.first, key: d.key, before: d.before || '', after: d.after || '', answer: d.answer, alternatives: d.alternatives, parts: d.parts, explanation: d.explanation || '' }, tags }).select().single();
                if (error) throw error;
                return row;
            } catch (e) { reject('AI not answering: ' + String((e && e.message) || e).slice(0, 80)); console.warn('[Key Word] generation failed', e); }
        }
        return null;
    }
    function reject(why) { rejectsRef.current[why] = (rejectsRef.current[why] || 0) + 1; }
    async function fillNew() {
        if (buildingRef.current || noMore || rows.length >= NEW_N || rows.length > idx + 1) return;
        buildingRef.current = true;
        const row = await buildNew();
        buildingRef.current = false;
        if (!aliveRef.current) return;
        setGenStatus('');
        if (row) setRows(prev => prev.length < NEW_N ? [...prev, row] : prev);
        else { setNoMore(true); setTotal(t => Math.min(t, rows.length)); if (!rows.length || presetNew) setErr(`No question passed every check this time (8 tries). Rejected by: ${Object.entries(rejectsRef.current).map(([k, n]) => `${k} ×${n}`).join(' · ') || '—'}. Try again, or choose 🎲 Mixed if a structure was chosen.`); }
    }

    const cur = rows[idx];
    const d = cur && cur.data;
    const number = FIRST_NUMBER + idx;
    const lastIndex = (mode === 'new' ? (noMore ? rows.length : NEW_N) : total) - 1;

    async function check(given) {
        const text = given !== undefined ? given : answer;
        if (!cur || marking || result) return;
        setMarking(true);
        let r = markByRules(d, text);
        if (!r) {
            let why = '';
            try { r = cleanMark(await aiAsk(markPrompt(d, text.trim())), d); } catch (e) { console.warn('[Key Word] marking failed', e); why = e.message || ''; }
            if (!r) { setMarking(false); setErr(`The AI could not mark your answer${why ? ` (${why})` : ''}. Wait a moment and try again.`); return; }
        }
        setErr('');
        const patch = itemAfterResult(cur, r.marks);
        const { error } = await supabase.from('c1_items').update(patch).eq('id', cur.id);
        if (error) console.warn('[Key Word] could not save the result', error);
        setRows(prev => prev.map((x, i) => i === idx ? { ...x, ...patch } : x));
        setScores(prev => [...prev, { n: number, d, marks: r.marks }]);
        if (r.marks === 2 && !r.parts.length) r.parts = keyHalves(d).map(part => ({ part, yours: '', ok: true, note: '' }));
        setResult({ ...r, given: text.trim(), next: whenText(patch.due) });
        setMarking(false);
        // V17.06: feedback effects
        const kind = r.marks === 2 ? 'good' : r.marks === 1 ? 'half' : 'bad';
        setFx(kind); tone(kind); if (kind === 'good') confetti(30);
        setTimeout(() => setFx(''), 900);
    }
    async function toggleSave() {
        const v = !cur.saved;
        setRows(prev => prev.map((x, i) => i === idx ? { ...x, saved: v } : x));
        await supabase.from('c1_items').update({ saved: v }).eq('id', cur.id);
    }

    function next() {
        setAnswer(''); setResult(null); setErr('');
        if (idx >= lastIndex) {
            setFinished(true); loadCounts();
            const all = [...scores];
            const got = all.reduce((t, x) => t + x.marks, 0);
            if (all.length && got / (all.length * 2) >= PASS) { tone('done'); confetti(80); }
        }
        else setIdx(idx + 1);
    }

    // ---------- screens
    const header = (
        <div className="flex items-start justify-between gap-3 mb-3">
            <div>
                <h2 className="text-2xl sm:text-3xl font-black main-gradient">🔑 Key Word Transformation</h2>
                <p className="text-sm text-slate-300 mt-1">C1 Advanced · Reading and Use of English Part 4
                    <button type="button" onClick={() => setShowRubric(v => !v)} title="Exam instructions" className="ml-2 text-slate-400 hover:text-white">ⓘ</button></p>
                {showRubric && <p className="text-xs text-slate-300 mt-2 p-3 rounded-xl bg-slate-900 border border-white/10 leading-snug">{RUBRIC}</p>}
            </div>
            <button onClick={onClose} title="Close" className="text-slate-400 hover:text-white text-3xl leading-none px-1">×</button>
        </div>
    );

    // 🆕 V17.25: no end screen with buttons — a short animated score, then it closes by itself (tap to skip)
    const leave = () => { if (mode === 'list' || presetNew) { onClose(); return; } setMode(null); setFinished(false); };
    useEffect(() => {
        if (!finished) return;
        if (scores.length <= 1) { leave(); return; }
        const t = setTimeout(leave, 3800);
        return () => clearTimeout(t);
    }, [finished]);
    if (!mode) return (
        <div className="w-full max-w-2xl mx-auto">
            {header}
            <p className="text-sm text-slate-300 mb-4">Choose what to practise. Each session has 6 questions (25–30), marked like the exam.</p>
            <div className="grid sm:grid-cols-2 gap-3">
                {MODES.map(m => {
                    const n = counts ? (m.key === 'review' ? counts.review : m.key === 'bank' ? counts.bank : m.key === 'saved' ? counts.saved : null) : null;
                    const disabled = counts && n === 0 && m.key !== 'new' && m.key !== 'bank';
                    return (
                        <button key={m.key} onClick={() => start(m.key)} disabled={disabled}
                            className="text-left p-4 rounded-2xl bg-slate-800/70 border border-white/10 hover:border-teal-400/60 disabled:opacity-40 transition-colors">
                            <div className="flex items-center gap-2"><span className="text-2xl">{m.icon}</span><span className="font-black text-white text-lg">{m.label}</span>
                                {n !== null && <span className="ml-auto text-xs font-black px-2 py-0.5 rounded-full bg-teal-600/30 text-teal-200">{m.key === 'bank' && counts ? `${counts.fresh} new · ${n}` : n}</span>}</div>
                            <div className="text-sm text-slate-300 mt-1">{m.desc}</div>
                        </button>
                    );
                })}
            </div>
        </div>
    );

    if (finished) {
        const got = scores.reduce((s, x) => s + x.marks, 0), max = Math.max(1, scores.length * 2), pct = Math.round(got / max * 100), pass = got / max >= PASS;
        if (scores.length <= 1) return null;
        return (
            <div onClick={leave} className="w-full max-w-md mx-auto text-center cursor-pointer select-none py-10">
                <style>{`@keyframes kwIn{0%{opacity:0;transform:translateY(14px) scale(.9)}100%{opacity:1;transform:none}}
                    @keyframes kwBar{from{width:0}to{width:${pct}%}}
                    @keyframes kwOut{0%,80%{opacity:1}100%{opacity:0}}`}</style>
                <div style={{ animation: 'kwOut 3.8s ease forwards' }}>
                    <div className="text-6xl" style={{ animation: 'kwIn .5s ease both' }}>{pass ? '🏆' : '🔑'}</div>
                    <h2 className="text-3xl font-black text-white mt-3" style={{ animation: 'kwIn .5s .25s ease both' }}>{got} / {max} · {pct} %</h2>
                    <div className="h-3 mt-4 rounded-full bg-slate-800 overflow-hidden relative" style={{ animation: 'kwIn .4s .5s ease both' }}>
                        <div className={`h-full rounded-full ${pass ? 'bg-green-400' : 'bg-orange-400'}`} style={{ animation: 'kwBar 1.2s .7s ease-out both' }}></div>
                        <div className="absolute top-0 bottom-0 w-0.5 bg-white/70" style={{ left: `${Math.round(PASS * 100)}%` }} title="Exam pass level"></div>
                    </div>
                    <p className={`text-sm font-bold mt-3 ${pass ? 'text-green-300' : 'text-orange-300'}`} style={{ animation: 'kwIn .5s 1.6s ease both' }}>{pass ? '✅ Exam pass level (65 % or more)' : 'Below the exam pass level (65 %) — the missed ones come back for review'}</p>
                    {mode === 'new' && scores.length < NEW_N && <p className="text-xs text-slate-400 mt-2" style={{ animation: 'kwIn .5s 1.9s ease both' }}>Only {scores.length} new question{scores.length === 1 ? '' : 's'} passed the checks this time.</p>}
                    <p className="text-[11px] text-slate-500 mt-6">Tap to close</p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-2xl mx-auto">
            {header}
            {!cur ? (
                <div className="p-8 rounded-3xl bg-slate-900 border border-white/10 text-center text-slate-300">
                    {err ? <><p className="text-orange-300">{err}</p><button onClick={() => (presetNew ? onClose() : setMode(null))} className="mt-4 px-6 py-3 rounded-xl bg-slate-700 text-white font-bold">← Back</button></>
                        : <span className="animate-pulse">{genStatus || 'Loading…'}</span>}
                </div>
            ) : (
                <>
                    <style>{`@keyframes kwShake{0%,100%{transform:none}20%{transform:translateX(-10px)}40%{transform:translateX(9px)}60%{transform:translateX(-6px)}80%{transform:translateX(4px)}}
                        @keyframes kwGlow{0%{box-shadow:0 0 0 0 rgba(74,222,128,.9)}100%{box-shadow:0 0 0 22px rgba(74,222,128,0)}}
                        @keyframes kwHalf{0%{box-shadow:0 0 0 0 rgba(250,204,21,.9)}100%{box-shadow:0 0 0 18px rgba(250,204,21,0)}}
                        @keyframes kwPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}
                        @media (prefers-reduced-motion: reduce){.kw-anim{animation:none!important}}`}</style>
                    <div onClick={() => inputRef.current && inputRef.current.focus()} className="rounded-3xl p-5 sm:p-7 bg-white text-slate-900 shadow-2xl relative kw-anim select-none cursor-default"
                        style={fx === 'bad' ? { animation: 'kwShake .5s' } : fx === 'good' ? { animation: 'kwGlow .8s' } : fx === 'half' ? { animation: 'kwHalf .8s' } : undefined}>
                        <div className="flex gap-3">
                            <div className="flex-1 space-y-4 text-lg leading-relaxed">
                                <p>{d.first}</p>
                                <p className="text-center font-black tracking-wide text-xl">{String(d.key).toUpperCase()}</p>
                                <p>{d.before} <span className="inline-block min-w-[7rem] border-b-2 border-dotted border-slate-500 px-1 font-bold text-indigo-700">{(result ? result.given : answer.trim()) || '\u00a0'}</span> {d.after}</p>
                            </div>
                        </div>
                        <span className="absolute top-3 right-4 text-xs font-bold text-slate-400" title="Question in this session">{cur.source === 'ai' ? '✨ ' : ''}{idx + 1}/{Math.max(idx + 1, lastIndex + 1)}</span>
                    </div>

                    {!result && (
                        <>
                            <input ref={inputRef} value={answer} onChange={e => setAnswer(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter' && answer.trim()) { e.preventDefault(); check(); } }}
                                autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="✍️ Write the missing words here"
                                className="w-full mt-4 p-4 rounded-2xl bg-slate-900 border border-white/10 text-white text-lg focus:border-teal-400 outline-none" />
                            {err && <p className="text-sm text-orange-300 mt-2">{err}</p>}
                            <div className="grid grid-cols-2 gap-2 mt-3">
                                <button onClick={() => { setAnswer(''); check(''); }} disabled={marking} title="Leave it blank, as in the exam: 0 marks" className="py-3 rounded-xl font-black text-sm bg-slate-700 hover:bg-slate-600 text-white disabled:opacity-40">Leave blank</button>
                                <button onClick={() => check()} disabled={!answer.trim() || marking} className="py-3 rounded-xl font-black text-sm bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-40">{marking ? 'Marking…' : 'Check ▶'}</button>
                            </div>
                        </>
                    )}

                    {result && (
                        <div className="space-y-3 mt-4">
                            <div className={`p-4 rounded-2xl border ${result.marks === 2 ? 'border-green-500/50 bg-green-900/20 text-green-100' : result.marks === 1 ? 'border-yellow-500/50 bg-yellow-900/20 text-yellow-100' : 'border-red-500/50 bg-red-900/20 text-red-100'}`}>
                                <div className="font-black text-lg kw-anim" style={{ animation: 'kwPop .45s ease-out' }}>{result.marks === 2 ? '🎉 ' : result.marks === 1 ? '👍 ' : ''}{result.marks}/2 marks</div>
                                {result.parts.map((p, k) => (
                                    <div key={k} className="text-sm mt-1.5 flex flex-wrap items-baseline gap-x-2">
                                        <span>{p.ok ? '✔' : '✘'} <b>{p.part}</b></span>
                                        {!p.ok && <span className="opacity-80">← you: <i>{p.yours || '(missing)'}</i></span>}
                                        {p.note && <span className="opacity-80">· {p.note}</span>}
                                    </div>
                                ))}
                                {result.note && <div className="text-sm mt-1">{result.note}</div>}
                            </div>
                            <div className="p-4 rounded-2xl bg-slate-800/70 border border-white/10 text-sm space-y-2">
                                <div className="text-white">✅ {d.before} <b className="text-teal-300 underline decoration-dotted">{d.answer}</b> {d.after}</div>
                                {d.key_answer && d.key_answer !== d.answer && <div className="text-slate-300">📄 Answer key: <b>{d.key_answer}</b></div>}
                                {(d.alternatives || []).length > 0 && <div className="text-slate-300">Also accepted: {d.alternatives.join(' · ')}</div>}
                                {d.explanation && <div className="text-slate-300">💡 {d.explanation}</div>}
                                {(cur.tags || []).length > 0 && <div className="text-xs text-slate-400">Tests: {cur.tags.join(', ')}</div>}
                                <div className="text-xs font-bold text-teal-200">🔁 Comes back {result.next}</div>
                            </div>
                            {cur.source === 'ai' && !(d.approved || approved[cur.id]) && !cur.deleted_at && (
                                <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-400/30 text-sm text-purple-100 flex flex-wrap items-center gap-2">
                                    <span className="flex-1">✨ Written by the AI. Is this question right, as in the real exam?</span>
                                    <button onClick={async () => { const data = { ...d, approved: true }; await supabase.from('c1_items').update({ data }).eq('id', cur.id); setApproved(a => ({ ...a, [cur.id]: true })); setRows(prev => prev.map(r => r.id === cur.id ? { ...r, data } : r)); }} className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs">👍 Yes, keep it</button>
                                    <button onClick={() => setEditing(true)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 font-bold text-xs">✏️ Fix or delete</button>
                                </div>
                            )}
                            {cur.source === 'ai' && (d.approved || approved[cur.id]) && <div className="text-xs text-purple-200">✨✓ You approved this question.</div>}
                            <div className="flex gap-2">
                                <button onClick={toggleSave} className={`flex-1 py-3 rounded-xl font-black text-sm ${cur.saved ? 'bg-yellow-500 text-slate-900' : 'bg-slate-700 hover:bg-slate-600 text-white'}`}>{cur.saved ? '⭐ Saved' : '☆ Save'}</button>
                                {!cur.deleted_at ? <button onClick={() => setEditing(true)} title="Edit this question (delete is inside)" className="px-4 py-3 rounded-xl font-bold text-sm bg-slate-800 hover:bg-slate-700 text-slate-200">✏️ Edit</button>
                                    : <span className="px-4 py-3 text-sm text-slate-400">Deleted</span>}
                            </div>
                            {presetNew && idx >= lastIndex && (
                                <button onClick={() => { setNoMore(false); setNewN(n => n + 1); setAnswer(''); setResult(null); setErr(''); setIdx(idx + 1); }}
                                    className="w-full py-3 rounded-2xl bg-purple-700 hover:bg-purple-600 text-white font-black text-sm">✨ Create another</button>
                            )}
                            <button autoFocus onClick={next} disabled={mode === 'new' && idx < lastIndex && !rows[idx + 1] && !noMore}
                                className="w-full py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black uppercase text-lg disabled:opacity-60">
                                {idx >= lastIndex ? (presetNew ? (scores.length > 1 ? 'Done — see score ▶' : 'Done ▶') : 'See score ▶') : rows[idx + 1] ? 'Next ▶' : (genStatus || 'Preparing next…')}
                            </button>
                        </div>
                    )}
                </>
            )}
            {editing && cur && <C1ItemEditor supabase={supabase} row={cur} onClose={() => setEditing(false)}
                onSaved={r => { setRows(prev => prev.map((x, i) => i === idx ? r : x)); setEditing(false); }}
                onDeleted={() => { setRows(prev => prev.map((x, i) => i === idx ? { ...x, deleted_at: 'now' } : x)); setEditing(false); }} />}
        </div>
    );
}
