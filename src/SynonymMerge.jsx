// V17.16: two-column synonym editor — left: words left out; right: what will be saved.
// 🆕 V17.17: reasons live in each chip's tooltip (ⓘ on touch screens), 🔍 searches the web,
// short status labels that don't suggest which AI "decided".
import React, { useState } from 'react';

const low = s => String(s || '').toLowerCase().trim();

/**
 * props:
 *  current: string[]            the word's synonyms now
 *  suggestions: {term, why}[]   additions in the proposal (external AI in Import, the app's fill in Improve)
 *  removals: {term, why}[]      current synonyms the proposal wants removed
 *  verdicts: Map(term → {exact, why})  the app's per-word check
 *  by: string                   which AI did the app's check ("Groq"), '' if none
 *  source: string               label for the proposal ("Proposal")
 *  term, meaning, context       the word being edited (for the 🔍 search)
 *  dict: Set(lowercase terms)   listed in the dictionary
 *  final: string[]; onChange(final)
 */
export default function SynonymMerge({ current, suggestions = [], removals = [], verdicts = new Map(), by = '', source = 'Proposal', term = '', meaning = '', context = '', dict = new Set(), inVocab = null, onAddWord = null, final, onChange }) {
    const [drag, setDrag] = useState(null);
    const [adding, setAdding] = useState(null);
    const [open, setOpen] = useState(null); // chip whose notes are open (touch screens)
    const inFinal = t => final.some(f => low(f) === low(t));
    const removalOf = t => removals.find(r => low(r.term) === low(t));
    const suggestionOf = t => suggestions.find(s => low(s.term) === low(t));
    const isNew = t => !current.some(c => low(c) === low(t));

    const left = [...current.filter(c => !inFinal(c)), ...suggestions.map(s => s.term).filter(t => !inFinal(t) && isNew(t))];
    const move = t => onChange(inFinal(t) ? final.filter(f => low(f) !== low(t)) : [...final, t]);
    const checkName = by ? `App's check (${by})` : "App's check";

    // short status under the word: what the two opinions say, without "who decided"
    const status = t => {
        const v = verdicts.get(low(t));
        const out = !!removalOf(t), add = !!suggestionOf(t) && isNew(t);
        if (out) {
            if (v && v.exact === false) return { tone: 'red', text: '✗ both: not exact' };
            if (v && v.exact === true) return { tone: 'amber', text: '⚠ AIs disagree' };
            return { tone: 'amber', text: '⚠ not checked' };
        }
        if (add) {
            if (v && v.exact === true) return { tone: 'green', text: '✓ both: exact' };
            if (v && v.exact === false) return { tone: 'amber', text: '⚠ AIs disagree' };
            return { tone: 'amber', text: '⚠ not checked' };
        }
        if (v && v.exact === false) return { tone: 'amber', text: '⚠ AIs disagree' };
        return null;
    };
    // the reasons, one line per AI ("Proposal: …" / "App's check (Groq): …")
    const notesOf = t => {
        const v = verdicts.get(low(t)), out = removalOf(t), add = isNew(t) && suggestionOf(t);
        const lines = [];
        if (out) lines.push(`${source}: remove${out.why ? ` — ${out.why}` : ''}`);
        else if (add) lines.push(`${source}: add${add.why ? ` — ${add.why}` : ''}`);
        if (v) lines.push(`${checkName}: ${v.exact ? 'exact' : 'not exact'}${v.why ? ` — ${v.why}` : ''}`);
        if (dict.has(low(t))) lines.push('📖 Listed in the dictionary');
        return lines;
    };
    const searchUrl = t => {
        const q = `Is "${t}" an exact synonym of "${term}"${meaning ? ` (${meaning})` : context ? ` in "${context}"` : ''}?`;
        return 'https://www.google.com/search?q=' + encodeURIComponent(q);
    };
    // remember which words were missing when first checked, so a fresh add shows 📚✓
    const [missing] = useState(() => new Set());
    if (inVocab) [...current, ...suggestions.map(x => x.term)].forEach(t => { if (inVocab(t) === false) missing.add(low(t)); });
    const notInListAtStart = t => missing.has(low(t));
    const toneCls = { red: 'text-red-300', amber: 'text-amber-300', green: 'text-green-300' };

    const chip = (t, side) => {
        const st = status(t), added = isNew(t), removing = !added && !!removalOf(t), notes = notesOf(t);
        // 🆕 V17.18: + green = proposed addition · − red = proposed removal (struck only when left out)
        const nameCls = added ? 'text-green-200' : removing ? `text-red-300 ${side === 'left' ? 'line-through decoration-red-400' : ''}` : side === 'left' ? 'text-slate-400 line-through decoration-slate-500' : 'text-white';
        const known = inVocab ? inVocab(t) : undefined;
        const tip = [...notes, side === 'left' ? 'Click to add it to the final list' : 'Click to leave it out'].join('\n');
        return (
            <div key={side + t} draggable onDragStart={() => setDrag(t)}
                className={`relative flex items-start gap-1 px-2 py-1.5 rounded-lg border text-xs transition-colors ${side === 'right' ? 'bg-teal-900/30 border-teal-500/40 hover:border-teal-300' : 'bg-slate-900/60 border-white/10 hover:border-white/30'}`}>
                <button type="button" onClick={() => move(t)} title={tip} className="text-left">
                    <span className={`font-bold ${nameCls}`}>{added ? '+ ' : removing ? '− ' : ''}{t}</span>
                    {dict.has(low(t)) && <span> 📖</span>}
                    {st && <span className={`block text-[10px] font-bold ${toneCls[st.tone]}`}>{st.text}</span>}
                </button>
                {notes.length > 0 && <button type="button" onClick={() => setOpen(open === t ? null : t)} title="Why?" className="text-slate-400 hover:text-white leading-none">ⓘ</button>}
                {onAddWord && known === false && <button type="button" disabled={adding === t} onClick={async () => { setAdding(t); await onAddWord(t); setAdding(null); }} title={`"${t}" is not in your vocabulary — click to add it as a new word`} className="leading-none text-[11px] opacity-70 hover:opacity-100 disabled:opacity-30">📚+</button>}
                {onAddWord && known === true && adding === null && notInListAtStart(t) && <span title="Added to your vocabulary" className="leading-none text-[11px]">📚✓</span>}
                <a href={searchUrl(t)} target="_blank" rel="noopener noreferrer" title={`Search the web: is "${t}" an exact synonym of "${term}"?`} className="opacity-60 hover:opacity-100 leading-none">🔍</a>
                {open === t && (
                    <div className="absolute z-20 left-0 top-full mt-1 w-64 p-2 rounded-lg bg-slate-950 border border-white/20 shadow-xl text-[11px] text-slate-200 space-y-1" onClick={() => setOpen(null)}>
                        {notes.map((n, i) => <div key={i}>{n}</div>)}
                    </div>
                )}
            </div>
        );
    };
    const column = (title, hint, items, side) => (
        <div onDragOver={e => e.preventDefault()} onDrop={() => { if (drag && (side === 'right') !== inFinal(drag)) move(drag); setDrag(null); }}
            className={`flex-1 min-w-0 p-2 rounded-xl border ${side === 'right' ? 'border-teal-500/40 bg-teal-950/20' : 'border-white/10 bg-slate-950/30'}`}>
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">{title} <span className="normal-case tracking-normal font-normal text-slate-500">{hint}</span></div>
            <div className="flex flex-wrap gap-1.5 min-h-[34px]">{items.length ? items.map(t => chip(t, side)) : <span className="text-[11px] text-slate-500 italic">{side === 'right' ? 'no synonyms' : 'nothing left out'}</span>}</div>
        </div>
    );

    return (
        <div className="flex flex-col sm:flex-row gap-2">
            {column('Left out', '· click to add', left, 'left')}
            {column('Final', '· saved · click to remove', final, 'right')}
        </div>
    );
}
