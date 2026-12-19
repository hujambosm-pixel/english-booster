// 🆕 V17.13: external AI review — a verdict per synonym (keep / remove / add) with a reason, never a rewrite.
// What the learner already has is kept unless there is a clear reason; every change can be ticked one by one.

export const REVIEW_FIELDS_V2 = ['synonyms', 'context', 'family'];

export function reviewInstructions(families) {
    return `You are an expert lexicographer reviewing a C1 learner's vocabulary records. Your job is to JUDGE what they already have and improve it only where there is a clear reason — not to rewrite it.

For each record you get: id, vocabulary, family, synonyms (comma-separated) and context (an example sentence that shows which SENSE of the word the learner is studying).

━━━ SYNONYMS: EXACT SYNONYMS ━━━
A synonym is valid if it means EXACTLY the same as the vocabulary item IN THE SENSE SHOWN BY THE CONTEXT, even if it would not fit word-for-word in that sentence.
✗ Not valid: related words, broader or narrower words, words for a different sense, approximate paraphrases.
• KEEP every current synonym that is valid. Keeping is the default.
• REMOVE a current synonym only if it is clearly not an exact synonym in this sense, and say why.
• ADD a synonym only if it is an exact synonym that is clearly missing and common enough to be useful; say why.
• Never remove all synonyms unless you add valid ones.

━━━ CONTEXT ━━━
Change the context sentence ONLY if it has a real problem: "unnatural" (a native speaker would not say it), "wrong sense", "grammar", or "missing word" (the item is not in it). Style preferences are NOT a reason.

━━━ FAMILY ━━━
Change it only if it is wrong. Must be exactly one of: ${families.join(', ')}.

━━━ WHAT TO RETURN ━━━
A JSON array with ONLY the records where you propose at least one change. Each entry:
{"id": "...",
 "remove": [{"term": "banish", "why": "max 15 words"}],
 "add": [{"term": "cold-shoulder", "why": "max 15 words"}],
 "context": {"new": "the corrected sentence", "problem": "unnatural|wrong sense|grammar|missing word", "why": "max 15 words"},
 "family": {"new": "Verb", "why": "max 15 words"}}
Leave out any key you don't use. Do not include records that are fine.
If nothing needs changing, return exactly: []
Copy every "id" EXACTLY, character by character. Give ONE answer only: a single JSON array, no second "corrected" version.

The records are in the JSON array at the end of this message — read every one.

`;
}

export const splitSyn = s => String(s || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
const same = (a, b) => a.toLowerCase().replace(/\s+/g, ' ') === b.toLowerCase().replace(/\s+/g, ' ');

/**
 * Turn the pasted answer into per-word proposals: [{ id, word, record, ops: [{ key, type, term|next, why, problem }] }], plus skipped.
 * The old format ({"synonyms": "a, b"}) is still read, as a difference against what the word has.
 */
export function parseProposals(parsed, byId, families) {
    const items = [], skipped = [];
    for (const entry of parsed) {
        if (!entry || typeof entry !== 'object') { skipped.push({ id: '—', reason: 'not an object' }); continue; }
        const id = entry.id != null ? String(entry.id) : '';
        const rec = byId.get(id);
        if (!rec) { skipped.push({ id: id || '—', reason: 'id not found in the database' }); continue; }
        const current = splitSyn(rec.synonyms);
        const ops = [];
        const push = op => ops.push({ ...op, key: `${id}::${op.type}::${op.term || op.next || ''}` });
        // new format
        for (const r of Array.isArray(entry.remove) ? entry.remove : []) {
            const term = String((r && r.term) || r || '').trim();
            const hit = current.find(c => same(c, term));
            if (hit) push({ type: 'remove', term: hit, why: String(r.why || '').trim() });
        }
        for (const a of Array.isArray(entry.add) ? entry.add : []) {
            const term = String((a && a.term) || a || '').trim();
            if (!term || same(term, rec.vocabulary) || current.some(c => same(c, term))) continue;
            push({ type: 'add', term, why: String(a.why || '').trim() });
        }
        if (entry.context && typeof entry.context === 'object' && String(entry.context.new || '').trim() && String(entry.context.new).trim() !== String(rec.context || '').trim()) {
            push({ type: 'context', next: String(entry.context.new).trim(), problem: String(entry.context.problem || '').trim(), why: String(entry.context.why || '').trim() });
        }
        if (entry.family && typeof entry.family === 'object' && families.includes(String(entry.family.new || '').trim()) && entry.family.new !== rec.family) {
            push({ type: 'family', next: String(entry.family.new).trim(), why: String(entry.family.why || '').trim() });
        }
        // old format: a whole field → only the differences, without reasons
        if (typeof entry.synonyms === 'string') {
            const next = splitSyn(entry.synonyms);
            if (next.length) {
                for (const c of current) if (!next.some(n => same(n, c))) push({ type: 'remove', term: c, why: '(no reason given)' });
                for (const n of next) if (!current.some(c => same(n, c)) && !same(n, rec.vocabulary)) push({ type: 'add', term: n, why: '(no reason given)' });
            } else skipped.push({ id, word: rec.vocabulary, reason: 'the AI proposed deleting ALL synonyms without new ones — not applied' });
        }
        if (typeof entry.context === 'string' && entry.context.trim() && entry.context.trim() !== String(rec.context || '').trim()) push({ type: 'context', next: entry.context.trim(), why: '(no reason given)' });
        if (typeof entry.family === 'string' && families.includes(entry.family.trim()) && entry.family.trim() !== rec.family) push({ type: 'family', next: entry.family.trim(), why: '(no reason given)' });

        // safety: never leave a word without synonyms
        const removes = ops.filter(o => o.type === 'remove').length, adds = ops.filter(o => o.type === 'add').length;
        if (current.length && removes >= current.length && !adds) {
            skipped.push({ id, word: rec.vocabulary, reason: 'would remove every synonym without adding any — removals not applied' });
            for (let i = ops.length - 1; i >= 0; i--) if (ops[i].type === 'remove') ops.splice(i, 1);
        }
        if (ops.length) items.push({ id, word: rec.vocabulary, record: rec, ops });
        else if (!skipped.some(s => s.id === id)) skipped.push({ id, word: rec.vocabulary, reason: 'nothing to change' });
    }
    return { items, skipped };
}

/** A second opinion from the app's own AI on every proposed change. */
export function secondOpinionPrompt(items) {
    const lines = items.map(it => {
        const r = it.record;
        const ops = it.ops.map(o => o.type === 'remove' ? `  [${o.key}] REMOVE synonym "${o.term}" — reason given: ${o.why || '—'}`
            : o.type === 'add' ? `  [${o.key}] ADD synonym "${o.term}" — reason given: ${o.why || '—'}`
            : o.type === 'context' ? `  [${o.key}] REPLACE example with "${o.next}" — problem: ${o.problem || '—'}; ${o.why || ''}`
            : `  [${o.key}] CHANGE family to ${o.next} — ${o.why || ''}`).join('\n');
        return `WORD: "${r.vocabulary}" (${r.family || '?'})\n  sense shown by the example: "${r.context || '—'}"\n  current synonyms: ${r.synonyms || '—'}\n${ops}`;
    }).join('\n\n');
    return `You are a second, independent expert lexicographer. Another AI proposed changes to a C1 learner's vocabulary records. For EACH proposed change, say whether you agree.
Criteria: synonyms must be EXACT synonyms in the sense shown by the example (they need not fit word-for-word in the sentence); keep what is valid; a new example sentence is only justified by a real problem (unnatural, wrong sense, grammar, missing word), not style.

${lines}

Reply ONLY with JSON: {"verdicts": [{"key": "the [key] exactly as given", "agree": true|false, "why": "max 15 words"}]}`;
}

/** The record's new fields after the chosen changes (everything else stays as it was). */
export function applyOps(record, ops) {
    const out = {};
    const removes = ops.filter(o => o.type === 'remove').map(o => o.term);
    const adds = ops.filter(o => o.type === 'add').map(o => o.term);
    if (removes.length || adds.length) {
        const kept = splitSyn(record.synonyms).filter(c => !removes.some(r => same(r, c)));
        out.synonyms = [...kept, ...adds.filter(a => !kept.some(k => same(k, a)))].join(', ');
    }
    const ctx = ops.find(o => o.type === 'context'); if (ctx) out.context = ctx.next;
    const fam = ops.find(o => o.type === 'family'); if (fam) out.family = fam.next;
    return out;
}

/**
 * V17.14: the answer to use from what was pasted. External AIs sometimes give two answers
 * ("I made a mistake, use this corrected version"): the LAST JSON array is the one that counts.
 */
export function lastJsonArray(text, parseLoose) {
    const t = String(text || '');
    const fenced = [...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m => m[1].trim()).filter(Boolean);
    const candidates = [];
    for (const block of fenced) { try { const v = parseLoose(block); if (Array.isArray(v)) candidates.push(v); } catch (e) {} }
    if (!candidates.length) {
        // no fences: try every top-level [...] from the end
        const starts = [...t.matchAll(/(^|\n)\s*\[/g)].map(m => m.index + m[0].length - 1);
        for (let i = starts.length - 1; i >= 0 && !candidates.length; i--) {
            try { const v = parseLoose(t.slice(starts[i])); if (Array.isArray(v)) candidates.push(v); } catch (e) {}
        }
    }
    if (!candidates.length) return { parsed: parseLoose(t), answers: 1 };
    return { parsed: candidates[candidates.length - 1], answers: candidates.length };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** V17.14: ids that can be looked up (a mistyped id is reported, not sent to the database). */
export function validId(id) { const s = String(id || '').trim(); return UUID.test(s) || /^\d+$/.test(s); }

// ---------------------------------------------------------------------------
// 🆕 V17.16: second opinion asked per TERM ("is X an exact synonym here? yes/no"), so it can't be misread,
// and the data for the two-column editor.

/** words: [{ key, vocabulary, family, context, terms: [..], newContext?, newFamily? }] */
export function termCheckPrompt(words) {
    const body = words.map(w => `[${w.key}] "${w.vocabulary}" (${w.family || '?'}) — sense shown by: "${w.context || '—'}"
   terms: ${w.terms.map(t => `"${t}"`).join(', ') || '—'}${w.newContext ? `\n   proposed new example: "${w.newContext}"` : ''}${w.newFamily ? `\n   proposed family: ${w.newFamily}` : ''}`).join('\n\n');
    return `You are an expert lexicographer. For each word, judge EVERY listed term on its own: is it an EXACT synonym of the word IN THE SENSE SHOWN by the example? (It does not need to fit word-for-word in that sentence. Related, broader, narrower or other-sense words are NOT exact.)
If a new example or family is proposed, say whether it is correct and at least as good.

${body}

Reply ONLY with JSON: {"words": [{"key": "the [key] as given", "terms": [{"term": "...", "exact": true|false, "why": "max 12 words"}], "context_ok": true|false|null, "context_why": "...", "family_ok": true|false|null}]}`;
}

/** Map of lowercase term → { exact, why } from one word's verdict. */
export function termVerdicts(v) {
    const m = new Map();
    for (const t of (v && v.terms) || []) if (t && t.term) m.set(String(t.term).toLowerCase().trim(), { exact: t.exact === true ? true : t.exact === false ? false : null, why: String(t.why || '') });
    return m;
}

/**
 * Starting point of the "Final" column: current minus what BOTH sources reject, plus additions the app's AI confirms.
 * Without a second opinion, nothing is removed and proposed additions are added.
 */
export function initialFinal(current, removes, adds, verdicts, haveOpinion) {
    const rm = new Set(removes.map(r => r.toLowerCase()));
    const out = current.filter(c => {
        if (!rm.has(c.toLowerCase())) return true;
        const v = verdicts.get(c.toLowerCase());
        return !(haveOpinion && v && v.exact === false);
    });
    for (const a of adds) {
        const v = verdicts.get(a.toLowerCase());
        if (!haveOpinion || (v && v.exact === true)) if (!out.some(o => o.toLowerCase() === a.toLowerCase())) out.push(a);
    }
    return out;
}
