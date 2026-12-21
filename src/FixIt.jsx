// 🆕 V17.08: 🩹 Fix it — practise the saved mistakes until they are mastered (spaced review)
import React, { useState, useEffect, useRef } from 'react';
import { fixFormat, gapTaskPrompt, cleanGap, fixSnippet, quickFixCheck, judgeFixPrompt, mistakeAfterResult, dueQuery, MASTERED_DAYS, EXERCISE_LABEL } from './mistakes.js';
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

export default function FixIt({ supabase, aiAsk, inSession, onClose, limit = SESSION, onlyIds = null }) {
    const [rows, setRows] = useState(null);
    const [extra, setExtra] = useState(false);     // practising beyond what's due
    const [idx, setIdx] = useState(0);
    const [task, setTask] = useState('');
    const [gap, setGap] = useState(null);          // 🆕 V17.19: { before, after, base, answers }
    const [snip, setSnip] = useState({ pre: '', text: '', post: '' });
    const [retype, setRetype] = useState('');      // after a miss: type the correct form once
    const [retypeOk, setRetypeOk] = useState(true);
    const [mode, setMode] = useState('own');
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
        // 🆕 V17.20: ▶ on one mistake practises just that one; otherwise 🔴 critical first, then the most repeated
        const build = withPriority => {
            if (onlyIds && onlyIds.length) return supabase.from('mistakes').select('*').in('id', onlyIds);
            let q = anyway ? supabase.from('mistakes').select('*').is('deleted_at', null).is('mastered_at', null) : dueQuery(supabase);
            if (withPriority) q = q.order('priority', { ascending: false, nullsFirst: false });
            return (anyway ? q.order('due', { ascending: true, nullsFirst: true }) : q.order('count', { ascending: false }).order('due', { ascending: true, nullsFirst: true })).limit(limit);
        };
        let { data, error } = await build(true);
        if (error && /priority/.test(error.message || '')) ({ data, error } = await build(false));
        if (error) { setErr(error.message); setRows([]); return; }
        formatsRef.current = (data || []).map(fixFormat);
        setRows(data || []); setIdx(0); setLoadId(n => n + 1);
    }
    const cur = rows && rows[idx];
    const format = mode;
    const focus = () => setTimeout(() => inputRef.current && inputRef.current.focus(), 60);

    useEffect(() => {
        if (!cur) return;
        setResult(null); setErr(''); setRetype(''); setRetypeOk(true); setGap(null);
        const startOwn = () => {
            const sn = fixSnippet(cur.sentence, cur.wrong);
            setMode('own'); setSnip(sn); setAnswer(sn.text); setTask(cur.sentence); focus();
        };
        if ((formatsRef.current[idx] || 'own') === 'gap') {
            setMode('gap'); setLoadingTask(true); setAnswer(''); setTask('');
            aiAsk(gapTaskPrompt(cur)).then(r => {
                const g = cleanGap(r);
                if (g) { setGap(g); setTask(`${g.before} ___ ${g.after}${g.base ? ` (${g.base})` : ''}`); focus(); }
                else if (cur.sentence) startOwn(); else setErr('The AI could not prepare a gap. Skip it or try later.');
            }).catch(() => { if (cur.sentence) startOwn(); else setErr('The AI could not prepare a gap. Skip it or try later.'); })
              .finally(() => setLoadingTask(false));
        } else startOwn();
    }, [idx, loadId]);
    // the whole sentence the learner ends up with (snippet edits are put back in place)
    const fullAnswer = () => format === 'own' ? [snip.pre, answer.trim(), snip.post].filter(Boolean).join(' ') : answer.trim();

    async function check() {
        if (!cur || checking || !answer.trim()) return;
        if (format === 'own' && answer.trim() === String(snip.text).trim()) { setErr('You haven\'t changed anything yet — find the mistake and fix it.'); return; }
        setChecking(true); setErr('');
        try {
            // 🆕 V17.19: code first (instant); the AI only when the answer is different from the expected fix
            let r = quickFixCheck(cur, format, answer, gap) ? { verdict: 'correct', note: '', other: '' } : null;
            if (!r) r = await aiAsk(judgeFixPrompt(cur, format, task, fullAnswer()));
            const verdict = ['correct', 'partial', 'wrong', 'not_used'].includes(r && r.verdict) ? r.verdict : null;
            if (!verdict) throw new Error('no verdict');
            let patch = null;
            if (verdict !== 'not_used') {
                patch = mistakeAfterResult(cur, verdict);
                await supabase.from('mistakes').update(patch).eq('id', cur.id);
                setRows(prev => prev.map((x, i) => i === idx ? { ...x, ...patch } : x));
                setResults(prev => [...prev, { id: cur.id, pattern: cur.pattern, verdict, mastered: !!patch.mastered_at }]);
            }
            setResult({ verdict, note: String(r.note || ''), other: String(r.other || ''), patch, said: answer.trim() });
            if (verdict === 'wrong' || verdict === 'partial') { setRetypeOk(false); setRetype(''); setTimeout(() => { const el = document.getElementById('fix-retype'); if (el) el.focus(); }, 80); }
            const kind = verdict === 'correct' ? 'good' : verdict === 'partial' ? 'half' : verdict === 'wrong' ? 'bad' : '';
            if (kind) { setFx(kind); tone(kind); setTimeout(() => setFx(''), 900); }
            if (patch && patch.mastered_at) confetti(60); else if (verdict === 'correct') confetti(25);
        } catch (e) { console.warn('[Fix it] check failed', e); setErr(`The AI could not check it${e && e.message && e.message !== 'no verdict' ? ` (${e.message})` : ''}. Wait a moment and try again.`); }
        setChecking(false);
    }
    function next() {
        if (idx + 1 < rows.length) setIdx(idx + 1);
        else if (results.length) {
            // V17.23: no summary screen — every answer already showed its result, so Finish closes straight away
            if (results.filter(r => r.verdict === 'correct').length / results.length >= 0.65) tone('done');
            onClose();
        } else setFinished(true); // skipped them all: offer to start again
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

    if (finished && !results.length) return (
        <div className="w-full max-w-2xl mx-auto space-y-4 text-center">
            {header}
            <p className="text-slate-200">You skipped all of them. They stay in the list for next time.</p>
            <div className="grid grid-cols-2 gap-2">
                <button onClick={() => { setFinished(false); setIdx(0); setLoadId(n => n + 1); }} className="py-4 rounded-2xl bg-slate-700 hover:bg-slate-600 text-white font-black">↺ Start again</button>
                <button onClick={onClose} className="py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black">{inSession ? 'Continue ▶' : 'Close'}</button>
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
                    {format === 'gap' ? '✕ Fill the gap' : cur.kind === 'natural' ? '💡 Make it sound natural' : '✕ Fix your sentence'} · {cur.category}{cur.count > 1 ? ` · made ${cur.count}×` : ''}
                </div>
                {format === 'gap' ? (
                    loadingTask ? <div className="mt-3 animate-pulse text-white/80">Preparing a new sentence…</div> : gap && <>
                        <div className="text-xs text-white/70 mt-2">Review · you once wrote “{cur.wrong}”{cur.exercise ? ` in ${EXERCISE_LABEL[cur.exercise] || cur.exercise}` : ''}</div>
                        <div className="mt-2 text-lg sm:text-xl text-white leading-relaxed">
                            {gap.before}{' '}
                            {result
                                ? <b className={result.verdict === 'correct' ? 'text-green-200' : 'text-red-200 line-through'}>{result.said}</b>
                                : <input ref={inputRef} value={answer} onChange={e => setAnswer(e.target.value)} autoComplete="off" spellCheck={false}
                                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); check(); } }}
                                    style={{ width: `${Math.max(7, (answer.length || 0) + 2)}ch` }}
                                    className="max-w-full inline-block bg-black/30 border-0 border-b-[3px] border-white rounded-t-md px-2 py-0.5 text-white font-black text-center outline-none focus:bg-black/50" />}
                            {' '}{gap.after}
                        </div>
                        {gap.base && <div className="text-sm text-white/80 mt-2">({gap.base}) · use the word in brackets in the right form</div>}
                    </>
                ) : <>
                    <div className="text-xs text-white/75 mt-2">
                        {cur.context && /^Tutor: /.test(cur.context) ? <>{EXERCISE_LABEL[cur.exercise] || cur.exercise} · the tutor asked: <i>«{cur.context.replace(/^Tutor: /, '')}»</i></>
                            : cur.context ? <>From {EXERCISE_LABEL[cur.exercise] || cur.exercise} · <i>«{cur.context}»</i></> : <>From {EXERCISE_LABEL[cur.exercise] || cur.exercise}</>}
                    </div>
                    {(snip.pre || snip.post) && <div className="text-xs text-white/60 mt-1">Only the part with the mistake</div>}
                    <div className="text-sm text-white/90 mt-3">There is <b>1 {cur.kind === 'natural' ? 'part that doesn\'t sound natural' : 'mistake'}</b>. Change only what is wrong:</div>
                    {!result ? (
                        <div className="mt-2 flex items-start gap-1 text-white">
                            {snip.pre && <span className="pt-3 text-white/60">…</span>}
                            <textarea ref={inputRef} value={answer} rows={1} spellCheck={false}
                                onChange={e => { setAnswer(e.target.value); e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }}
                                onFocus={e => { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; const n = e.target.value.length; e.target.setSelectionRange(n, n); }}
                                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check(); } }}
                                className="flex-1 w-full p-3 rounded-xl bg-black/30 border-2 border-white/35 focus:border-white text-white text-lg leading-snug outline-none resize-none overflow-hidden" />
                            {snip.post && <span className="pt-3 text-white/60">…</span>}
                        </div>
                    ) : <div className="mt-2 text-lg text-white/90 italic">{snip.pre ? '… ' : ''}{result.said}{snip.post ? ' …' : ''}</div>}
                </>}
            </div>

            {!result && (
                <>
                    {err && <p className="text-sm text-orange-300 mb-2">{err}</p>}
                    <div className="grid grid-cols-3 gap-2">
                        <button onClick={next} className="py-4 rounded-2xl font-black text-sm bg-slate-700 hover:bg-slate-600 text-white">Skip</button>
                        <button onClick={check} disabled={!answer.trim() || checking || loadingTask} className="col-span-2 py-4 rounded-2xl font-black text-sm uppercase bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-40">{checking ? 'Checking…' : 'Check ▶'}</button>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2 text-center">Enter = Check</p>
                </>
            )}

            {result && (
                <div className="space-y-3">
                    <div className={`p-4 rounded-2xl border ${VERDICT[result.verdict].cls}`}>
                        <div className="font-black text-lg">{VERDICT[result.verdict].icon} {result.verdict === 'wrong' || result.verdict === 'partial' ? `${VERDICT[result.verdict].label} — here it is` : VERDICT[result.verdict].label}</div>
                        {(result.verdict === 'wrong' || result.verdict === 'partial') && <div className="text-xs mt-1 opacity-80">You: <span className="text-red-200">{result.said}</span></div>}
                        {result.verdict !== 'not_used' && <div className="text-base mt-2 leading-relaxed text-white">
                            {format === 'gap'
                                ? <>{gap.before} <span className="line-through text-red-300">{cur.wrong}</span> <b className="text-green-300">{result.verdict === 'correct' ? result.said : gap.answers[0]}</b> {gap.after}</>
                                : <>{snip.pre ? '… ' : ''}{(() => { const s = String(snip.text || cur.sentence), k = s.toLowerCase().indexOf(String(cur.wrong).toLowerCase());
                                    return k < 0 ? <><span className="line-through text-red-300">{cur.wrong}</span> → <b className="text-green-300">{cur.correct}</b></>
                                        : <>{s.slice(0, k)}<span className="line-through text-red-300">{s.slice(k, k + cur.wrong.length)}</span> <b className="text-green-300">{cur.correct}</b>{s.slice(k + cur.wrong.length)}</>; })()}{snip.post ? ' …' : ''}</>}
                        </div>}
                        {result.note && <div className="text-sm mt-2 opacity-90">{result.note}</div>}
                        {result.verdict !== 'not_used' && <div className="text-xs mt-2 text-slate-300">{cur.pattern}{result.patch && <> · <b className="text-teal-200">{result.patch.mastered_at ? '🏆 Mastered!' : `🔁 Comes back ${inDays(result.patch.due)}`}</b></>}</div>}
                        {result.other && <div className="text-slate-400 text-xs mt-1">📝 Other notes (don't count): {result.other}</div>}
                        {!retypeOk && <div className="mt-3">
                            <div className="text-sm">Type the correct part once to fix it in your memory:</div>
                            <input id="fix-retype" value={retype} autoComplete="off" spellCheck={false} placeholder={format === 'gap' ? gap.answers[0] : cur.correct}
                                onChange={e => { setRetype(e.target.value); const want = String(format === 'gap' ? gap.answers[0] : cur.correct).toLowerCase().trim(); if (e.target.value.toLowerCase().trim() === want) { setRetypeOk(true); tone('tap'); } }}
                                onKeyDown={e => { if (e.key === 'Enter' && retypeOk) next(); }}
                                className="mt-2 w-full sm:w-auto min-w-[14rem] bg-black/30 border-0 border-b-[3px] border-white/70 rounded-t-md px-2 py-1 text-white font-bold outline-none" />
                        </div>}
                    </div>
                    {result.verdict === 'not_used' ? (
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={next} className="py-4 rounded-2xl bg-slate-700 hover:bg-slate-600 text-white font-black">Skip</button>
                            <button autoFocus onClick={() => { setResult(null); focus(); }} className="py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black">↻ Try again</button>
                        </div>
                    ) : (
                        <button autoFocus disabled={!retypeOk} onClick={next} className="disabled:opacity-40 w-full py-4 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-black uppercase text-lg">{idx + 1 < rows.length ? 'Next ▶' : 'Finish ▶'}</button>
                    )}
                </div>
            )}
        </div>
    );
}
