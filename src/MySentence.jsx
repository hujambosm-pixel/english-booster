// 🆕 V17.02: 💬 My Sentence — answer a personal question with your own sentence using the target item
import React, { useState, useEffect, useRef } from 'react';
import { typoOfItem, situationPrompt, leakReviewPrompt, meaningPrompt, judgeSentencePrompt, cleanJudgement, leaksMeaning, answerUsesItem, evidenceFor, synonymList } from './mySentence.js';

const VERDICT = {
    correct: { icon: '✅', label: 'Used correctly · sounds natural', cls: 'border-green-500/50 bg-green-900/20 text-green-200' },
    awkward: { icon: '🟡', label: 'Right meaning, but awkward', cls: 'border-yellow-500/50 bg-yellow-900/20 text-yellow-100' },
    wrong: { icon: '❌', label: 'Not used correctly', cls: 'border-red-500/50 bg-red-900/20 text-red-200' }
};

export default function MySentence({ words, aiAsk, aboutMe, inSession, onRecord, onWordChange, onClose, onEdit, onDictionary, renderMistakes }) {
    const [idx, setIdx] = useState(0);
    const [question, setQuestion] = useState('');
    const [qLoading, setQLoading] = useState(false);
    const [answer, setAnswer] = useState('');
    const [hint, setHint] = useState(null);          // { synonyms, meaning, loading }
    const [attempt, setAttempt] = useState(1);
    const [dontKnow, setDontKnow] = useState(false);
    const [checking, setChecking] = useState(false);
    const [result, setResult] = useState(null);      // { verdict, note, better, other, recorded }
    const [warn, setWarn] = useState('');
    const [listening, setListening] = useState(false);
    const [results, setResults] = useState([]);
    const [finished, setFinished] = useState(false);
    const [memoryNote, setMemoryNote] = useState(''); // V17.03: memory change of an "I don't know it"
    const [wrongChange, setWrongChange] = useState('');
    const recRef = useRef(null);
    const qTokenRef = useRef(0);
    const meaningRef = useRef({ id: null, text: '' });
    const inputRef = useRef(null);
    const w = words[idx];
    const canListen = typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);

    useEffect(() => { if (w) { onWordChange && onWordChange(w); newQuestion(); } return () => stopListening(); }, [idx]);
    useEffect(() => () => onWordChange && onWordChange(null), []);

    async function newQuestion() {
        const token = ++qTokenRef.current;
        setQLoading(true); setQuestion(''); setWarn('');
        const avoid = synonymList(w).slice(0, 8);
        let q = '', fallback = '', why = '';
        try {
            // V17.05: the meaning is fetched first so the question can't use its words
            if (meaningRef.current.id !== w.id) {
                const m = await aiAsk(meaningPrompt(w)).catch(() => null);
                meaningRef.current = { id: w.id, text: String((m && m.meaning) || '').trim() };
            }
            const meaning = meaningRef.current.text;
            for (let tryNo = 0; tryNo < 4; tryNo++) {
                const r = await aiAsk(situationPrompt(w, aboutMe, tryNo ? [...avoid, w.vocabulary] : avoid, meaning));
                const cand = String((r && r.question) || '').trim();
                if (!cand) continue;
                const leak = leaksMeaning(cand, w, meaning);
                if (leak) { console.log('[My Sentence] question uses "' + leak + '", asking again:', cand); continue; }
                fallback = fallback || cand;
                const rev = await aiAsk(leakReviewPrompt(w, cand, meaning)).catch(() => null);
                if (rev && rev.gives_away === true) { console.log('[My Sentence] the reviewer says it gives the meaning away (' + (rev.words || '') + '):', cand); continue; }
                q = cand; break;
            }
        } catch (e) { console.warn('[My Sentence] question failed', e); why = e.message || ''; }
        if (!q && fallback) q = fallback;
        if (token !== qTokenRef.current) return;
        setQuestion(q || '');
        if (!q) setWarn(`The AI could not prepare a question${why ? ` (${why})` : ''}. Wait a moment and try 🔄 Another question, or skip this word.`);
        setQLoading(false);
        setTimeout(() => inputRef.current && inputRef.current.focus(), 50);
    }

    async function showHint() {
        if (hint) return;
        const syns = synonymList(w);
        if (meaningRef.current.id === w.id && meaningRef.current.text) { setHint({ synonyms: syns, meaning: meaningRef.current.text, loading: false }); return; }
        setHint({ synonyms: syns, meaning: '', loading: true });
        try {
            const r = await aiAsk(meaningPrompt(w));
            setHint({ synonyms: syns, meaning: String((r && r.meaning) || '').trim(), loading: false });
        } catch (e) { setHint({ synonyms: syns, meaning: '', loading: false }); }
    }

    function toggleListen() {
        if (listening) { stopListening(); return; }
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return;
        const rec = new SR();
        rec.lang = 'en-GB'; rec.continuous = true; rec.interimResults = false;
        const startText = answer ? answer.trim() + ' ' : '';
        let said = '';
        rec.onresult = e => {
            said = Array.from(e.results).filter(r => r.isFinal).map(r => r[0].transcript).join(' ');
            setAnswer((startText + said).replace(/\s+/g, ' '));
        };
        rec.onend = () => { setListening(false); recRef.current = null; };
        rec.onerror = () => { setListening(false); recRef.current = null; };
        recRef.current = rec;
        try { rec.start(); setListening(true); } catch (e) { setListening(false); }
    }
    function stopListening() {
        if (recRef.current) { try { recRef.current.stop(); } catch (e) {} recRef.current = null; }
        setListening(false);
    }

    async function iDontKnow() {
        setDontKnow(true);
        await showHint();
        // counts as a failed production now; the sentence they write afterwards is practice only
        const res = { verdict: 'unknown', note: "You didn't know it yet — now write a sentence of your own with it.", recorded: true };
        const change = await onRecord(w, { success: false, weight: 1 }, { verdict: 'unknown', good: false, note: res.note });
        setMemoryNote(change || '');
        setResults(prev => [...prev, { id: w.id, vocabulary: w.vocabulary, verdict: 'unknown' }]);
        setTimeout(() => inputRef.current && inputRef.current.focus(), 50);
    }

    async function check() {
        const text = answer.trim();
        if (!text || checking) return;
        stopListening();
        if (!answerUsesItem(w, text)) {
            setWarn(`"${w.vocabulary}" isn't in your answer yet. Use it (any form) and check again.`);
            return;
        }
        const slip = typoOfItem(w, text); // V17.10: small spelling slip in the target — accepted, but pointed out
        setWarn(slip && !new RegExp(`\\b${w.vocabulary}`, 'i').test(text) ? `Spelling: "${slip}" — the word is "${w.vocabulary}" (accepted, checking…)` : ''); setChecking(true);
        try {
            const j = cleanJudgement(w, await aiAsk(judgeSentencePrompt(w, question, text)));
            if (!j) throw new Error('bad judgement');
            let recorded = false, change = dontKnow ? memoryNote : '';
            if (!dontKnow) {
                // a wrong first attempt is only recorded once the retry is used up or refused
                if (j.verdict !== 'wrong' || attempt > 1) {
                    const ev = evidenceFor({ verdict: j.verdict, hintUsed: !!hint, attempt, dontKnow });
                    change = await onRecord(w, ev, { verdict: j.verdict, good: ev.success, note: j.note });
                    recorded = true;
                    setResults(prev => [...prev, { id: w.id, vocabulary: w.vocabulary, verdict: j.verdict }]);
                }
            }
            setResult({ ...j, recorded, change: change || '' });
        } catch (e) {
            console.warn('[My Sentence] judge failed', e);
            setWarn(`The AI could not check your answer${e && e.message && e.message !== 'bad judgement' ? ` (${e.message})` : ''}. Wait a moment and press Check again.`);
        }
        setChecking(false);
    }

    function retry() {
        setAttempt(2); setResult(null); setWarn('');
        setTimeout(() => inputRef.current && inputRef.current.focus(), 50);
    }
    async function acceptWrong() {
        // they don't want a second go: record the failed attempt now
        const change = await onRecord(w, { success: false, weight: 1 }, { verdict: 'wrong', good: false, note: result.note });
        setResults(prev => [...prev, { id: w.id, vocabulary: w.vocabulary, verdict: 'wrong' }]);
        if (change) { setWrongChange(change); setResult(r => ({ ...r, recorded: true, change })); return; }
        next();
    }
    function next() {
        setAnswer(''); setHint(null); setAttempt(1); setDontKnow(false); setResult(null); setWarn(''); setMemoryNote(''); setWrongChange('');
        if (idx + 1 < words.length) setIdx(idx + 1);
        else if (inSession) onClose();
        else setFinished(true);
    }

    const pendingWrong = result && result.verdict === 'wrong' && !result.recorded && !dontKnow;
    const left = words.length - idx - 1;

    if (finished) {
        const good = results.filter(r => r.verdict === 'correct' || r.verdict === 'awkward').length;
        return (
            <div className="w-full max-w-2xl mx-auto space-y-4 text-center">
                <div className="text-6xl">🎉</div>
                <h2 className="text-2xl font-black text-white">My Sentence done</h2>
                <p className="text-slate-300">{good} of {results.length} words used well</p>
                <div className="text-left rounded-2xl bg-slate-800/60 border border-white/10 divide-y divide-white/5">
                    {results.map((r, k) => (
                        <div key={k} className="px-4 py-2 text-sm flex gap-2"><span>{r.verdict === 'unknown' ? '❓' : VERDICT[r.verdict].icon}</span><span className="font-bold text-white">{r.vocabulary}</span></div>
                    ))}
                </div>
                <button onClick={onClose} className="w-full py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black uppercase">Close</button>
            </div>
        );
    }
    if (!w) return null;

    return (
        <div className="w-full max-w-2xl mx-auto">
            {/* header */}
            <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                    <h2 className="text-2xl sm:text-3xl font-black main-gradient">💬 My Sentence</h2>
                    <p className="text-sm text-slate-300 mt-1">Word {idx + 1}/{words.length}{left > 0 ? ` · ${left} left` : ' · last one'}</p>
                </div>
                <div className="flex items-center gap-2">
                    {!inSession && onDictionary && <button onClick={() => onDictionary(w.vocabulary)} title="Dictionary" className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm">📖</button>}
                    {!inSession && onEdit && <button onClick={() => onEdit(w)} title="Edit this word" className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm">✏️</button>}
                    {!inSession && <button onClick={() => { stopListening(); onClose(); }} title="Close" className="text-slate-400 hover:text-white text-3xl leading-none px-1">×</button>}
                </div>
            </div>

            {/* target + question */}
            <div className="rounded-3xl p-5 sm:p-7 mb-4 bg-gradient-to-br from-teal-700 to-indigo-700 shadow-2xl">
                <div className="flex items-baseline gap-3 flex-wrap">
                    <span className="text-xs font-black uppercase tracking-widest text-white/70">🎯 Use</span>
                    <span className="text-2xl sm:text-3xl font-black text-white">{w.vocabulary}</span>
                    {w.family && <span className="text-xs font-bold text-white/70">({w.family})</span>}
                </div>
                <div className="mt-4 text-lg text-white leading-snug min-h-[3rem]">
                    {qLoading ? <span className="text-white/70 animate-pulse">Preparing your question…</span> : question ? <>💬 {question}</> : null}
                </div>
                {!result && (
                    <button onClick={newQuestion} disabled={qLoading || checking} className="mt-3 text-xs font-bold text-white/80 hover:text-white disabled:opacity-40">🔄 Another question</button>
                )}
            </div>

            {/* hint */}
            {hint && (
                <div className="mb-4 p-3 rounded-2xl bg-yellow-900/25 border border-yellow-500/40 text-sm text-yellow-100">
                    <div className="font-black mb-1">💡 {dontKnow ? 'Meaning' : 'Hint'}</div>
                    {hint.loading ? <span className="animate-pulse">Looking it up…</span> : <>
                        {hint.meaning && <div>{hint.meaning}</div>}
                        {hint.synonyms.length > 0 && <div className="text-yellow-200/80 mt-1">≈ {hint.synonyms.slice(0, 4).join(', ')}</div>}
                        {dontKnow && w.context && <div className="italic text-yellow-200/80 mt-1">e.g. {w.context}</div>}
                    </>}
                </div>
            )}

            {/* answer */}
            {!result && (
                <>
                    <div className="relative">
                        <textarea ref={inputRef} value={answer} onChange={e => setAnswer(e.target.value)} rows={3}
                            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check(); } }}
                            placeholder={attempt > 1 ? 'Try again — 1 or 2 sentences of your own…' : 'Answer with 1 or 2 sentences of your own…'}
                            className="w-full p-4 pr-14 rounded-2xl bg-slate-900 border border-white/10 text-white text-base focus:border-teal-400 outline-none resize-none" />
                        {canListen && (
                            <button onClick={toggleListen} title={listening ? 'Stop dictation' : 'Dictate your answer'}
                                className={`absolute right-3 top-3 w-10 h-10 rounded-full text-lg ${listening ? 'bg-red-600 animate-pulse' : 'bg-slate-700 hover:bg-slate-600'}`}>🎤</button>
                        )}
                    </div>
                    {attempt > 1 && <p className="text-xs text-orange-300 mt-1">Second attempt — if it's right now, it counts as a weaker success.</p>}
                    {warn && <p className="text-sm text-orange-300 mt-2">{warn}</p>}
                    <div className="grid grid-cols-3 gap-2 mt-3">
                        <button onClick={showHint} disabled={!!hint || dontKnow} title="Shows the meaning. A correct answer then counts a bit less." className="py-3 rounded-xl font-black text-sm bg-yellow-600/80 hover:bg-yellow-500 text-white disabled:opacity-40">💡 Hint</button>
                        <button onClick={iDontKnow} disabled={dontKnow || attempt > 1} title="Shows the meaning and an example. Counts as not known yet; then you still write a sentence for practice." className="py-3 rounded-xl font-black text-sm bg-slate-700 hover:bg-slate-600 text-white disabled:opacity-40">❓ I don't know it</button>
                        <button onClick={check} disabled={!answer.trim() || checking || qLoading || !question} className="py-3 rounded-xl font-black text-sm bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-40">{checking ? 'Checking…' : 'Check ▶'}</button>
                    </div>
                    {warn && !question && !qLoading && <button onClick={next} className="mt-3 w-full text-sm font-bold text-slate-400 hover:text-white">Skip this word →</button>}
                </>
            )}

            {/* result */}
            {result && (
                <div className="space-y-3">
                    <div className={`p-4 rounded-2xl border ${VERDICT[result.verdict].cls}`}>
                        <div className="font-black">{VERDICT[result.verdict].icon} {VERDICT[result.verdict].label}{dontKnow ? ' · practice only' : ''}</div>
                        {result.note && <div className="text-sm mt-1">{result.note}</div>}
                        {result.change && <div className="text-xs font-bold text-teal-200 mt-2">{result.change}{dontKnow ? ' (from "I don\'t know it")' : ''}</div>}
                    </div>
                    <div className="p-4 rounded-2xl bg-slate-800/70 border border-white/10 text-sm space-y-2">
                        <div className="text-slate-300">✍️ <span className="italic">“{answer.trim()}”</span></div>
                        {result.better && !pendingWrong && <div className="text-teal-200">✨ <b>Better:</b> {result.better}</div>}
                        {result.other.length > 0 && <div className="text-slate-300">📝 <b>Other notes</b> <span className="text-slate-400">(don't count):</span> {result.other.join(' · ')}</div>}
                    </div>
                    {renderMistakes && !pendingWrong && <div key={w.id + '|' + attempt}>{renderMistakes({ text: answer.trim(), context: question, target: w.vocabulary, wordId: w.id })}</div>}
                    {pendingWrong ? (
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={acceptWrong} className="py-4 rounded-2xl bg-slate-700 hover:bg-slate-600 text-white font-black">Next word →</button>
                            <button autoFocus onClick={retry} className="py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black">↻ Try again</button>
                        </div>
                    ) : (
                        <button autoFocus onClick={next} className="w-full py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black uppercase text-lg">{idx + 1 < words.length ? 'Next ▶' : inSession ? 'Finish step ▶' : 'Finish ▶'}</button>
                    )}
                </div>
            )}
        </div>
    );
}
