// 🆕 V17.16: two-column synonym editor — left: current words and suggestions left out; right: what will be saved.
// Click (or drag) a word to move it. Every word shows what both AIs think of it.
import React, { useState } from 'react';

const low = s => String(s || '').toLowerCase().trim();

/**
 * props:
 *  current: string[]            the word's synonyms now
 *  suggestions: {term, why}[]   additions proposed by the first AI (external AI, or the app's fill)
 *  removals: {term, why}[]      current synonyms the first AI wants removed
 *  verdicts: Map(term → {exact, why})  second opinion
 *  by: string                   who gave the second opinion ("Groq")
 *  source: string               who made the proposal ("External AI", "AI fill")
 *  dict: Set(lowercase terms)   listed in the dictionary
 *  final: string[]; onChange(final)
 */
export default function SynonymMerge({ current, suggestions = [], removals = [], verdicts = new Map(), by = 'Groq', source = 'External AI', dict = new Set(), final, onChange }) {
    const [drag, setDrag] = useState(null);
    const inFinal = t => final.some(f => low(f) === low(t));
    const removalOf = t => removals.find(r => low(r.term) === low(t));
    const suggestionOf = t => suggestions.find(s => low(s.term) === low(t));
    const isNew = t => !current.some(c => low(c) === low(t));

    const left = [...current.filter(c => !inFinal(c)), ...suggestions.map(s => s.term).filter(t => !inFinal(t) && isNew(t))];
    const move = t => onChange(inFinal(t) ? final.filter(f => low(f) !== low(t)) : [...final, t]);

    // what each word's status means, in plain words
    const status = t => {
        const v = verdicts.get(low(t));
        const proposedOut = !!removalOf(t), proposedIn = !!suggestionOf(t) && isNew(t);
        if (proposedOut) {
            if (v && v.exact === false) return { tone: 'red', text: `✗ both AIs: not exact` };
            if (v && v.exact === true) return { tone: 'amber', text: `⚠ ${by} says it IS exact` };
            return { tone: 'amber', text: `⚠ only ${source} says not exact` };
        }
        if (proposedIn) {
            if (v && v.exact === true) return { tone: 'green', text: `✓ both AIs: exact` };
            if (v && v.exact === false) return { tone: 'amber', text: `⚠ ${by} says NOT exact` };
            return { tone: 'amber', text: `only ${source}` };
        }
        if (v && v.exact === false) return { tone: 'amber', text: `⚠ ${by} doubts it` };
        return null;
    };
    const toneCls = { red: 'text-red-300', amber: 'text-amber-300', green: 'text-green-300' };

    const chip = (t, side) => {
        const st = status(t);
        const added = isNew(t);
        return (
            <button type="button" key={side + t} draggable onDragStart={() => setDrag(t)} onClick={() => move(t)}
                title={side === 'left' ? 'Click to add it to the final list' : 'Click to leave it out'}
                className={`group text-left px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${side === 'right' ? 'bg-teal-900/30 border-teal-500/40 hover:border-teal-300' : 'bg-slate-900/60 border-white/10 hover:border-white/30'}`}>
                <span className={`font-bold ${side === 'left' && !added ? 'text-slate-400 line-through decoration-red-400/70' : added ? 'text-green-200' : 'text-white'}`}>{added ? '+ ' : ''}{t}</span>
                {dict.has(low(t)) && <span title="Also in the dictionary"> 📖</span>}
                {st && <span className={`block text-[10px] font-bold ${toneCls[st.tone]}`}>{st.text}</span>}
            </button>
        );
    };
    const column = (title, hint, items, side) => (
        <div onDragOver={e => e.preventDefault()} onDrop={() => { if (drag && (side === 'right') !== inFinal(drag)) move(drag); setDrag(null); }}
            className={`flex-1 min-w-0 p-2 rounded-xl border ${side === 'right' ? 'border-teal-500/40 bg-teal-950/20' : 'border-white/10 bg-slate-950/30'}`}>
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">{title} <span className="normal-case tracking-normal font-normal text-slate-500">{hint}</span></div>
            <div className="flex flex-wrap gap-1.5 min-h-[34px]">{items.length ? items.map(t => chip(t, side)) : <span className="text-[11px] text-slate-500 italic">{side === 'right' ? 'no synonyms' : 'nothing left out'}</span>}</div>
        </div>
    );
    // reasons, in one place under the columns
    const notes = [...current, ...suggestions.map(s => s.term).filter(isNew)].map(t => {
        const ext = removalOf(t) || (isNew(t) && suggestionOf(t)), v = verdicts.get(low(t));
        if (!ext && !(v && v.why && v.exact === false)) return null;
        return { t, ext: ext && ext.why, app: v && v.why };
    }).filter(Boolean);

    return (
        <div>
            <div className="flex flex-col sm:flex-row gap-2">
                {column('Left out', '· click to add', left, 'left')}
                {column('Final', '· saved · click to remove', final, 'right')}
            </div>
            {notes.length > 0 && (
                <div className="mt-2 space-y-0.5 text-[11px] text-slate-400">
                    {notes.map(n => <div key={n.t}><b className="text-slate-200">{n.t}</b>{n.ext ? <> · {source}: {n.ext}</> : null}{n.app ? <> · {by}: {n.app}</> : null}</div>)}
                </div>
            )}
        </div>
    );
}
