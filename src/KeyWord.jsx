// 🆕 V17.04: 🔑 Key Word — C1 Advanced Use of English Part 4, built from the learner's own words
import React, { useState, useEffect, useRef } from 'react';
import { RUBRIC, FIRST_NUMBER, ITEMS, generatePrompt, checkItem, solvePrompt, solvedAsIntended, markByRules, markPrompt, cleanMark, evidenceForMarks } from './keyWord.js';

export default function KeyWord({ words, aiAsk, onRecord, onClose, onEdit }) {
    const [items, setItems] = useState([]);       // ready items: { w, it }
    const [idx, setIdx] = useState(0);
    const [answer, setAnswer] = useState('');
    const [marking, setMarking] = useState(false);
    const [result, setResult] = useState(null);   // { marks, parts, note, change }
    const [scores, setScores] = useState([]);     // { n, w, marks }
    const [finished, setFinished] = useState(false);
    const [noMore, setNoMore] = useState(false);
    const [err, setErr] = useState('');
    const poolRef = useRef(0);
    const buildingRef = useRef(false);
    const aliveRef = useRef(true);
    const inputRef = useRef(null);
    const total = Math.min(ITEMS, words.length);

    useEffect(() => { aliveRef.current = true; fill(); return () => { aliveRef.current = false; }; }, []);
    // keep one item ready ahead of the current one
    useEffect(() => { fill(); }, [idx, items.length]);
    useEffect(() => { if (items[idx] && !result) setTimeout(() => inputRef.current && inputRef.current.focus(), 50); }, [idx, items.length]);

    async function buildOne() {
        while (poolRef.current < words.length) {
            const w = words[poolRef.current++];
            for (let tryNo = 0; tryNo < 2; tryNo++) {
                try {
                    const it = await aiAsk(generatePrompt(w));
                    if (it && typeof it.key === 'string') it.key = it.key.trim().toUpperCase();
                    const bad = checkItem(w, it);
                    if (bad) { console.log(`[Key Word] "${w.vocabulary}" rejected: ${bad}`, it); continue; }
                    const solved = await aiAsk(solvePrompt(it));
                    if (!solvedAsIntended(w, it, solved)) { console.log(`[Key Word] "${w.vocabulary}" ambiguous: solved as`, solved, it); continue; }
                    return { w, it };
                } catch (e) { console.warn('[Key Word] generation failed', e); }
            }
        }
        return null;
    }
    async function fill() {
        if (buildingRef.current || noMore) return;
        if (items.length >= total || items.length > idx + 1) return;
        buildingRef.current = true;
        const made = await buildOne();
        buildingRef.current = false;
        if (!aliveRef.current) return;
        if (made) setItems(prev => prev.length < total ? [...prev, made] : prev);
        else { setNoMore(true); if (items.length === 0) setErr('The AI could not prepare questions for these words. Try other words (phrasal verbs, idioms and chunks work best).'); }
    }

    const cur = items[idx];
    const number = FIRST_NUMBER + idx;
    const lastIndex = noMore ? items.length - 1 : total - 1;

    async function check(given) {
        const text = given !== undefined ? given : answer;
        if (!cur || marking || result) return;
        setMarking(true);
        let r = markByRules(cur.it, text);
        if (!r) {
            try { r = cleanMark(await aiAsk(markPrompt(cur.it, text.trim()))); } catch (e) { console.warn('[Key Word] marking failed', e); }
            if (!r) { setMarking(false); setErr('The AI could not mark your answer. Try again in a moment.'); return; }
        }
        setErr('');
        const change = await onRecord(cur.w, evidenceForMarks(r.marks), { marks: r.marks });
        setScores(prev => [...prev, { n: number, w: cur.w, marks: r.marks }]);
        setResult({ ...r, change: change || '' });
        setMarking(false);
    }
    function next() {
        setAnswer(''); setResult(null); setErr('');
        if (idx >= lastIndex) setFinished(true);
        else setIdx(idx + 1);
    }

    if (finished) {
        const got = scores.reduce((s, x) => s + x.marks, 0);
        return (
            <div className="w-full max-w-2xl mx-auto space-y-4 text-center">
                <div className="text-6xl">🔑</div>
                <h2 className="text-2xl font-black text-white">Part 4 · {got} / {scores.length * 2}</h2>
                <div className="text-left rounded-2xl bg-slate-800/60 border border-white/10 divide-y divide-white/5">
                    {scores.map(s => (
                        <div key={s.n} className="px-4 py-2 text-sm flex gap-3"><span className="font-black text-slate-300 w-6">{s.n}</span><span className="flex-1 font-bold text-white">{s.w.vocabulary}</span><span className={s.marks === 2 ? 'text-green-300' : s.marks === 1 ? 'text-yellow-300' : 'text-red-300'}>{s.marks}/2</span></div>
                    ))}
                </div>
                <button onClick={onClose} className="w-full py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black uppercase">Close</button>
            </div>
        );
    }

    return (
        <div className="w-full max-w-2xl mx-auto">
            <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                    <h2 className="text-2xl sm:text-3xl font-black main-gradient">🔑 Key Word</h2>
                    <p className="text-sm text-slate-300 mt-1">C1 Advanced · Use of English Part 4 · Question {cur ? number : FIRST_NUMBER + idx} of {FIRST_NUMBER}–{FIRST_NUMBER + total - 1}</p>
                </div>
                <button onClick={onClose} title="Close" className="text-slate-400 hover:text-white text-3xl leading-none px-1">×</button>
            </div>
            <p className="text-sm text-slate-300 mb-4 leading-snug">{RUBRIC}</p>

            {!cur ? (
                <div className="p-8 rounded-3xl bg-slate-900 border border-white/10 text-center text-slate-300">
                    {err ? <><p className="text-orange-300">{err}</p><button onClick={onClose} className="mt-4 px-6 py-3 rounded-xl bg-slate-700 text-white font-bold">Close</button></>
                        : <span className="animate-pulse">Preparing question {FIRST_NUMBER + idx}… (writing it and checking it has one clear answer)</span>}
                </div>
            ) : (
                <>
                    <div className="rounded-3xl p-5 sm:p-7 bg-white text-slate-900 shadow-2xl">
                        <div className="flex gap-3">
                            <span className="font-black text-lg">{number}</span>
                            <div className="flex-1 space-y-4 text-lg leading-relaxed">
                                <p>{cur.it.first}</p>
                                <p className="text-center font-black tracking-wide text-xl">{cur.it.key}</p>
                                <p>{cur.it.before} <span className="inline-block min-w-[7rem] border-b-2 border-dotted border-slate-500 px-1 font-bold text-indigo-700">{result ? answer.trim() || '—' : answer.trim() ? answer.trim() : '\u00a0'}</span> {cur.it.after}</p>
                            </div>
                        </div>
                    </div>

                    {!result && (
                        <>
                            <input ref={inputRef} value={answer} onChange={e => setAnswer(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter' && answer.trim()) { e.preventDefault(); check(); } }}
                                autoCapitalize="none" autoCorrect="off" spellCheck={false}
                                placeholder="Write the missing words"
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
                                <div className="font-black text-lg">{result.marks}/2 marks</div>
                                {result.parts.length > 0 && result.parts.map((p, k) => (
                                    <div key={k} className="text-sm mt-1">{p.ok ? '✔' : '✘'} <b>{p.part}</b>{p.note ? ` — ${p.note}` : ''}</div>
                                ))}
                                {result.note && <div className="text-sm mt-1">{result.note}</div>}
                            </div>
                            <div className="p-4 rounded-2xl bg-slate-800/70 border border-white/10 text-sm space-y-1.5">
                                <div className="text-teal-200">✅ <b>Answer:</b> {cur.it.answer} <span className="text-slate-400">({cur.it.parts[0]} | {cur.it.parts[1]})</span></div>
                                {(cur.it.alternatives || []).length > 0 && <div className="text-slate-300">Also accepted: {cur.it.alternatives.join(' · ')}</div>}
                                {cur.it.explanation && <div className="text-slate-300">💡 {cur.it.explanation}</div>}
                                <div className="text-slate-300 flex items-center gap-2 flex-wrap">🎯 Your word: <b className="text-white">{cur.w.vocabulary}</b>
                                    {onEdit && <button onClick={() => onEdit(cur.w)} title="Edit this word" className="px-2 py-0.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs">✏️</button>}</div>
                                {result.change && <div className="text-xs font-bold text-teal-200">{result.change}</div>}
                            </div>
                            <button autoFocus onClick={next} disabled={idx < lastIndex && !items[idx + 1] && !noMore}
                                className="w-full py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black uppercase text-lg disabled:opacity-60">
                                {idx >= lastIndex ? 'See score ▶' : items[idx + 1] ? 'Next ▶' : 'Preparing next…'}
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
