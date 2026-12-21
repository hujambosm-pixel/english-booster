// 🆕 V17.07: "🩹 For My mistakes" — shown under the correction of a vocabulary exercise. The learner decides what is kept.
import React, { useState, useEffect } from 'react';
import { extractPrompt, filterItems, assignTurns, dialogueText, saveMistakes, knownCounts, patternKey, undoSave } from './mistakes.js';

export default function MistakesPanel({ supabase, aiAsk, text, context, exercise, target, wordId, state, autoSave, withContext, withPriority, voice, turns }) {
    const [phase, setPhase] = useState('loading'); // loading | ready | saved | none | error
    const [items, setItems] = useState([]);
    const [slips, setSlips] = useState([]);
    const [showSlips, setShowSlips] = useState(false);
    const [known, setKnown] = useState({});
    const [savedMsg, setSavedMsg] = useState('');
    const [autoUndo, setAutoUndo] = useState(null);   // V17.11
    const [expanded, setExpanded] = useState(!autoSave);

    useEffect(() => {
        if (state !== 'ready' || !String(text || '').trim()) return;
        let alive = true;
        (async () => {
            try {
                // V17.21: Talk sends question/answer pairs, so each mistake keeps its own question and sentence
                const useTurns = Array.isArray(turns) && turns.length > 0;
                const raw = await aiAsk(extractPrompt({ text, context, exercise, target, voice, dialogue: useTurns ? dialogueText(turns) : null }));
                let { candidates, slips: sl } = filterItems(raw, text, target, voice);
                if (useTurns) { const ri = (raw && raw.items) || []; candidates = assignTurns(candidates, turns, ri); sl = assignTurns(sl, turns, ri); }
                if (!alive) return;
                const kn = await knownCounts(supabase, [...candidates, ...sl]);
                if (!alive) return;
                setKnown(kn); setSlips(sl);
                let list = candidates;
                if (autoSave) {
                    const auto = list.filter(i => i.checked && i.kind === 'error');
                    if (auto.length) {
                        const r = await saveMistakes(supabase, auto, { sentence: text, exercise, context, withContext, withPriority });
                        setAutoUndo(r.undo);
                        setSavedMsg(`🩹 ${auto.length} saved to My mistakes: ${auto.map(a => a.pattern).join(' · ')}${r.repeated ? ` (${r.repeated} already there, counted again)` : ''}`);
                        list = list.map(i => auto.includes(i) ? { ...i, saved: true } : i);
                    }
                }
                if (!alive) return;
                setItems(list);
                setPhase(list.length || sl.length ? 'ready' : 'none');
            } catch (e) { console.warn('[My mistakes] check failed', e); if (alive) setPhase('error'); }
        })();
        return () => { alive = false; };
    }, [text, state]);

    if (state === 'missing') return <p className="text-xs text-slate-400 mt-3">🩹 My mistakes isn't set up yet — open the 🩹 My mistakes view to create it.</p>;
    if (state !== 'ready' || !String(text || '').trim()) return null;

    const toggle = (list, setList, i) => setList(list.map((x, k) => k === i ? { ...x, checked: !x.checked } : x));
    const pending = [...items, ...slips].filter(i => i.checked && !i.saved);
    async function save() {
        try {
            const r = await saveMistakes(supabase, pending, { sentence: text, exercise, context, withContext, withPriority });
            setItems(prev => prev.map(i => i.checked ? { ...i, saved: true } : i));
            setSlips(prev => prev.map(i => i.checked ? { ...i, saved: true } : i));
            setSavedMsg(`✅ Saved: ${r.added} new${r.repeated ? `, ${r.repeated} already in your list (counted again)` : ''}.`);
            setPhase('saved');
        } catch (e) { setSavedMsg('❌ ' + (e.message || e)); }
    }
    const row = (it, i, list, setList) => {
        const n = known[it.kind + '|' + patternKey(it.pattern)];
        return (
            <label key={i} className={`flex items-start gap-2 p-2 rounded-lg ${it.saved ? 'opacity-60' : 'hover:bg-white/5 cursor-pointer'}`}>
                <input type="checkbox" checked={!!it.checked || !!it.saved} disabled={!!it.saved} onChange={() => toggle(list, setList, i)} className="mt-1" />
                <span className="flex-1 text-sm">
                    <span>{it.kind === 'natural' ? '💡' : '❌'} </span><b className="text-white">{it.pattern}</b>
                    <span className="text-xs text-slate-400"> · {it.category}{!it.clear ? ' · doubtful' : ''}</span>
                    <span className="block text-xs mt-0.5"><span className="line-through text-red-300/80">{it.wrong}</span> → <b className="text-green-300">{it.correct}</b></span>
                    {n ? <span className="text-xs text-orange-300"> · ↺ already in your list ×{n}</span> : null}
                    {it.saved && <span className="text-xs text-green-300"> · saved</span>}
                    {it.explanation && <span className="block text-xs text-slate-300 mt-0.5">{it.explanation}</span>}
                </span>
            </label>
        );
    };

    // V17.11: automatic mode stays out of the way — one line, with Undo and the rest on demand
    if (autoSave && !expanded) {
        if (phase === 'loading') return null; // V17.22: works in the background
        const rest = items.filter(i => !i.saved).length;
        if (!savedMsg && !rest) return null;
        return (
            <div className="mt-3 px-3 py-2 rounded-xl bg-slate-900/70 border border-orange-400/20 text-xs text-slate-300 flex flex-wrap items-center gap-2 text-left">
                <span className="flex-1">{savedMsg || '🩹 Nothing new for My mistakes.'}</span>
                {autoUndo && autoUndo.length > 0 && <button onClick={async () => { await undoSave(supabase, autoUndo); setAutoUndo(null); setSavedMsg('↩ Undone — nothing saved.'); setItems(prev => prev.map(i => ({ ...i, saved: false, checked: false }))); }} className="font-bold text-orange-300 hover:text-white">↩ Undo</button>}
                {rest > 0 && <button onClick={() => setExpanded(true)} title="💡 more natural and doubtful items are never saved on their own" className="font-bold text-slate-200 hover:text-white">{rest} suggestion{rest === 1 ? '' : 's'} ▸</button>}
            </div>
        );
    }

    return (
        <div className="mt-4 p-4 rounded-2xl bg-slate-900/70 border border-orange-400/30 text-left">
            <div className="flex items-center justify-between gap-2 mb-1">
                <h4 className="font-black text-orange-200 text-sm">🩹 For My mistakes</h4>
                {phase === 'loading' && <span className="text-xs text-slate-400 animate-pulse">checking your English…</span>}
            </div>
            {phase === 'none' && <p className="text-sm text-green-300">Nothing to note — well done.</p>}
            {phase === 'error' && <p className="text-xs text-slate-400">The check couldn't run this time.</p>}
            {(phase === 'ready' || phase === 'saved') && (
                <>
                    {items.length > 0 && <p className="text-xs text-slate-400 mb-1">❌ = wrong · 💡 = correct but not natural. Tick what you want to keep practising.</p>}
                    <div className="space-y-0.5">{items.map((it, i) => row(it, i, items, setItems))}</div>
                    {slips.length > 0 && (
                        <div className="mt-1">
                            <button type="button" onClick={() => setShowSlips(v => !v)} className="text-xs text-slate-400 hover:text-white">{showSlips ? '▾' : '▸'} {slips.length} slip{slips.length === 1 ? '' : 's'} ignored (typing mistakes) — see them</button>
                            {showSlips && <div className="space-y-0.5 mt-1">{slips.map((it, i) => row(it, i, slips, setSlips))}</div>}
                        </div>
                    )}
                    {savedMsg && <p className="text-xs text-green-300 mt-2">{savedMsg}</p>}
                    {pending.length > 0 && (
                        <button type="button" onClick={save} className="mt-2 w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-black text-sm">Save selected ({pending.length})</button>
                    )}
                </>
            )}
        </div>
    );
}
