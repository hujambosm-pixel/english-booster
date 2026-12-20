// V16.7: one process to fill and check a word's data, used by ✨ (guided), the batch filler and
// the background check. Sources:
//   meanings + part of speech  → Wiktionary REST API (no key)
//   dictionary synonyms        → Free Dictionary API (no key, Wiktionary-based)
//   frequency of single words  → bundled wordfreq list (no network)
//   frequency of expressions   → AI estimate (flagged as such)
//   context, final synonyms    → AI, then checked by a second AI pass against the chosen meaning

export const FAMILIES = ['Noun', 'Adjective', 'Adverb', 'Verb', 'Phrasal Verb', 'Preposition', 'Idiom', 'Chunk'];

const cache = new Map();

function stripHtml(html) {
    return String(html || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}

async function getJson(url) {
    try {
        const r = await fetch(url, { headers: { Accept: 'application/json' } });
        if (!r.ok) return null;
        return await r.json();
    } catch (e) { return null; }
}

/** Meanings from Wiktionary (+ synonyms from Free Dictionary where available). */
export async function lookupMeanings(term, depth = 0) {
    const key = String(term || '').trim().toLowerCase();
    if (!key) return [];
    if (cache.has(key)) return cache.get(key);
    const [wik, fd] = await Promise.all([
        getJson(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(key.replace(/ /g, '_'))}`),
        key.includes(' ') ? null : getJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`)
    ]);
    const senses = [];
    for (const entry of (wik && wik.en) || []) {
        for (const d of entry.definitions || []) {
            const def = stripHtml(d.definition);
            if (!def || def.length < 3) continue;
            senses.push({ pos: entry.partOfSpeech || '', definition: def, synonyms: [], source: 'Wiktionary' });
        }
    }
    // attach Free Dictionary synonyms to the sense with the same part of speech and closest wording
    const words = s => new Set(s.toLowerCase().match(/[a-z]{4,}/g) || []);
    for (const entry of Array.isArray(fd) ? fd : []) {
        for (const m of entry.meanings || []) {
            for (const d of m.definitions || []) {
                const syns = [...(d.synonyms || []), ...(m.synonyms || [])].filter(Boolean);
                if (!syns.length) continue;
                const w = words(d.definition || '');
                let best = null, score = -1;
                for (const s of senses) {
                    if (s.pos.toLowerCase() !== String(m.partOfSpeech || '').toLowerCase()) continue;
                    const ov = [...words(s.definition)].filter(x => w.has(x)).length;
                    if (ov > score) { score = ov; best = s; }
                }
                if (best) best.synonyms = [...new Set([...best.synonyms, ...syns])].slice(0, 8);
                else if (!senses.length) senses.push({ pos: m.partOfSpeech || '', definition: d.definition, synonyms: syns.slice(0, 8), source: 'Free Dictionary' });
            }
        }
    }
    // 🆕 V17.18: "Alternative form/spelling of X" → use X's meanings instead (one level only)
    const ALT = /^(?:an?\s+)?(?:alternative|alternate|variant|less common|rare|dated|obsolete|archaic)?\s*(?:form|spelling)\s+of\s+["“]?([^"”.;(]+?)["”]?\s*\.?$/i;
    let expanded = senses;
    if (!depth) {
        const targets = [...new Set(senses.map(s => (s.definition.match(ALT) || [])[1]).filter(Boolean).map(x => x.trim().toLowerCase()).filter(x => x && x !== key))];
        if (targets.length) {
            const extra = [];
            for (const t of targets.slice(0, 2)) extra.push(...(await lookupMeanings(t, 1)).map(s => ({ ...s, synonyms: [...s.synonyms] })));
            const own = senses.filter(s => !ALT.test(s.definition));
            if (extra.length) expanded = [...own, ...extra];
        }
    }
    const out = expanded.slice(0, 10);
    cache.set(key, out);
    return out;
}

let zipfMap = null;
async function loadZipf() {
    if (zipfMap) return zipfMap;
    const { ZIPF10 } = await import('./wordFrequencyData.js'); // separate chunk, loaded only when needed
    zipfMap = new Map();
    for (const [z, list] of Object.entries(ZIPF10)) for (const w of list.split(' ')) zipfMap.set(w, Number(z) / 10);
    return zipfMap;
}

export function levelFromZipf(z) {
    if (z >= 4.5) return 'very common';
    if (z >= 3.3) return 'common';
    if (z >= 2.0) return 'uncommon';
    return 'rare';
}

/** Measured frequency for a single word, or null for expressions (they need an AI estimate). */
export async function measuredFrequency(term) {
    const t = String(term || '').trim().toLowerCase();
    if (!t || /\s/.test(t)) return null;
    const map = await loadZipf();
    const z = map.get(t);
    return { level: levelFromZipf(z == null ? 1.9 : z), zipf: z == null ? null : z, source: 'measured' };
}

function sensesText(senses) {
    return senses.map((s, i) => `${i + 1}. (${s.pos}) ${s.definition}${s.synonyms.length ? ` — dictionary synonyms: ${s.synonyms.join(', ')}` : ''}`).join('\n');
}

/** Prompt: pick the meaning (only used when the app has to choose by itself). */
export function pickSensePrompt(term, senses, existing) {
    return `Word or expression: "${term}"
${existing.context ? `Existing example sentence: "${existing.context}"\n` : ''}${existing.synonyms ? `Existing synonyms: ${existing.synonyms}\n` : ''}
Dictionary meanings:
${sensesText(senses)}

Which meaning should a C1 learner study? If an existing example sentence is given, choose the meaning it uses. Otherwise choose the most common, useful meaning.
Reply ONLY with JSON: {"sense": <number>, "confidence": "high"|"low"}`;
}

/** 🆕 V17.17: group near-identical dictionary meanings, hide grammatical/technical/rare ones,
 *  and say whether the example sentence settles the meaning. */
export function senseGroupPrompt(term, senses, existing) {
    return `Word or expression: "${term}"
${existing && existing.context ? `Learner's example sentence: "${existing.context}"\n` : ''}
Dictionary meanings:
${sensesText(senses)}

A C1 learner must choose which meaning to study. Simplify this list:
1. GROUP meanings that are practically the same for a learner (e.g. "a beating, especially a severe one" and "a heavy defeat" are one meaning). Keep meanings apart only when they are really different (noun vs verb, or clearly different senses).
2. HIDE meanings a learner would not study: grammatical entries ("present participle of…", "plural of…"), technical/jargon senses, and rare, dated or dialect senses.
3. For each group write a short, clear label (max 10 words).
4. If an example sentence is given and it clearly uses one group, give that group as "pick" and "clear": true. Otherwise pick the most common useful group and "clear": false.
Reply ONLY with JSON: {"groups":[{"senses":[<numbers>],"label":"..."}],"hidden":[<numbers>],"pick":<group number from 1>,"clear":true|false}`;
}

/** Turn the AI's grouping into merged meanings (one sense object per group). */
export function applySenseGroups(senses, raw) {
    const n = senses.length;
    const valid = x => Number.isInteger(x) && x >= 1 && x <= n;
    const used = new Set();
    const groups = [];
    for (const g of (raw && Array.isArray(raw.groups) ? raw.groups : [])) {
        const ids = (Array.isArray(g.senses) ? g.senses : []).map(Number).filter(x => valid(x) && !used.has(x));
        if (!ids.length) continue;
        ids.forEach(x => used.add(x));
        const members = ids.map(x => senses[x - 1]);
        const syn = [];
        members.forEach(m => (m.synonyms || []).forEach(t => { if (!syn.some(y => y.toLowerCase() === t.toLowerCase())) syn.push(t); }));
        groups.push({ pos: members[0].pos, definition: String(g.label || members[0].definition).trim(), synonyms: syn, members });
    }
    if (!groups.length) return null;
    const hidden = senses.filter((_, i) => !used.has(i + 1));
    const pick = Math.max(0, Math.min(groups.length - 1, (Number(raw.pick) || 1) - 1));
    return { groups, hidden, pick, clear: raw.clear === true };
}

/** Prompt: generate the fields for ONE chosen meaning. */
export function generatePrompt(term, sense, existing) {
    return `You are an expert British English lexicographer writing a vocabulary card for a C1 learner.
Word or expression: "${term}"
${sense ? `MEANING TO USE (from the dictionary): (${sense.pos}) ${sense.definition}
${sense.synonyms.length ? `Dictionary synonyms for this meaning: ${sense.synonyms.join(', ')}` : 'The dictionary gives no synonyms for this meaning.'}` : 'No dictionary entry was found: use the most common meaning.'}
${existing.context ? `Current example sentence (keep it if it is correct for this meaning): "${existing.context}"` : ''}

Rules:
- "family": exactly one of ${FAMILIES.join(', ')}. Multi-word verbs like "put off" are "Phrasal Verb"; fixed figurative expressions are "Idiom"; other useful multi-word phrases are "Chunk".
- "synonyms": 2–5 EXACT synonyms for THIS meaning only (interchangeable in the example sentence). Prefer the dictionary synonyms when they fit. Comma-separated terms only, no notes, never the word itself. Empty string if none is exact.
- "context": one natural British English sentence (12–25 words) that uses "${term}" with THIS meaning, so a reader can infer the meaning.
- "usage": how frequent the expression is in real English: very common, common, uncommon or rare.
Reply ONLY with JSON: {"family": "...", "synonyms": "...", "context": "...", "usage": "..."}`;
}

/** Prompt: independent check of a word's data against the dictionary meaning. */
export function checkPrompt(term, sense, data) {
    return `You are a strict English lexicographer checking a learner's vocabulary card. Do not rewrite it unless something is wrong.
Word or expression: "${term}"
${sense ? `Intended meaning (dictionary): (${sense.pos}) ${sense.definition}${sense.synonyms.length ? `\nDictionary synonyms: ${sense.synonyms.join(', ')}` : ''}` : 'No dictionary entry available: judge with your own knowledge.'}
Card:
- family: ${data.family || '(empty)'}
- synonyms: ${data.synonyms || '(empty)'}
- context: ${data.context || '(empty)'}

Check: (1) is the family right for this meaning? (2) is EACH synonym an exact synonym of THIS meaning (not of another meaning)? (3) does the context use the word with this meaning, naturally and correctly?
In "problem", explain in one short, specific sentence WHY it is wrong (e.g. "it is a fixed figurative phrase, so Idiom, not Chunk"), never just "incorrect".
Only talk about terms that literally appear on the card above. Never suggest a synonym that is already in the list. If everything is fine, return "ok": true and an empty "issues" list.
Reply ONLY with JSON: {"ok": true|false, "issues": [{"field": "family|synonyms|context", "problem": "short", "suggestion": "corrected value"}], "bad_synonyms": ["..."]}`;
}

export function cleanSynonyms(list, term) {
    const t = String(term || '').toLowerCase();
    return [...new Set(String(list || '').split(/[,;]/).map(s => s.trim()).filter(s => s && s.length < 40 && !/[:.]/.test(s) && s.toLowerCase() !== t))].join(', ');
}

/**
 * Full fill for one word. `ask(prompt, json)` is the app's AI call (Groq first, Gemini fallback).
 * `chooseSense(senses)` is optional: when given (guided ✨), the learner picks; otherwise the AI does.
 */
export async function enrichWord(term, existing, ask, { senseIndex = null, senseObj = null, keep = [] } = {}) {
    const senses = await lookupMeanings(term);
    let sense = null, senseConfidence = 'none';
    if (senseObj) { sense = senseObj; senseConfidence = 'user'; }
    else if (senses.length === 1) { sense = senses[0]; senseConfidence = 'high'; }
    else if (senses.length > 1) {
        if (senseIndex != null) { sense = senses[senseIndex]; senseConfidence = 'user'; }
        else {
            const pick = await ask(pickSensePrompt(term, senses, existing), true).catch(() => null);
            const i = Math.max(0, Math.min(senses.length - 1, (Number(pick && pick.sense) || 1) - 1));
            sense = senses[i];
            senseConfidence = (pick && pick.confidence) === 'high' ? 'high' : 'low';
        }
    }
    const gen = await ask(generatePrompt(term, sense, existing), true);
    const data = {
        family: FAMILIES.includes(gen && gen.family) ? gen.family : (existing.family || ''),
        synonyms: cleanSynonyms(gen && gen.synonyms, term),
        context: String((gen && gen.context) || '').trim()
    };
    const freq = await measuredFrequency(term);
    let usage = freq ? freq.level : (['very common', 'common', 'uncommon', 'rare'].includes(gen && gen.usage) ? gen.usage : null);
    // V16.9: fields that are fine stay as they are; the AI text is only offered as an alternative
    const proposals = { ...data, usage_level: usage };
    const kept = [];
    for (const k of keep) {
        if (k === 'usage_level') { if (!freq && existing.usage_level) { usage = existing.usage_level; kept.push(k); } continue; }
        if (existing[k] && String(existing[k]).trim()) { data[k] = String(existing[k]).trim(); kept.push(k); }
    }
    let check = await checkData(term, sense, data, ask);
    let removed = [];
    if (check.bad_synonyms.length) {
        const bad = new Set(check.bad_synonyms.map(s => s.toLowerCase()));
        const list = data.synonyms.split(', ').filter(Boolean);
        removed = list.filter(s => bad.has(s.toLowerCase()));
        data.synonyms = list.filter(s => !bad.has(s.toLowerCase())).join(', ');
        // V16.8: check the card again AS IT IS NOW, so the message never talks about removed words
        if (removed.length) check = await checkData(term, sense, data, ask);
    }
    check.removed = removed;
    return {
        senses, sense, senseConfidence,
        data: { ...data, usage_level: usage },
        proposals, kept,
        sources: {
            meaning: sense ? sense.source : 'AI (not in dictionary)',
            family: kept.includes('family') ? 'yours, checked' : sense ? `${sense.source} + AI` : 'AI',
            synonyms: kept.includes('synonyms') ? 'yours, checked' : (sense && sense.synonyms.length) ? 'dictionary + AI, checked' : 'AI, checked',
            usage_level: freq ? `measured${freq.zipf != null ? ` (Zipf ${freq.zipf})` : ' (not in top 100k words)'}` : kept.includes('usage_level') ? 'yours (AI can only estimate phrases)' : 'AI estimate',
            context: kept.includes('context') ? 'yours, checked' : 'AI, checked'
        },
        check,
        // auto-checked only when the AI was sure of the meaning and the check found nothing
        status: check.ok && senseConfidence !== 'low' ? 'auto' : 'review'
    };
}

/** Check existing data (background verification). */
export async function checkData(term, sense, data, ask) {
    const res = await ask(checkPrompt(term, sense, data), true).catch(() => null);
    if (!res || typeof res.ok !== 'boolean') return { ok: false, issues: [{ field: 'all', problem: 'check failed', suggestion: '' }], bad_synonyms: [] };
    // V16.8: keep only what is really on the card — no invented terms, no suggesting what is already there
    const syns = String(data.synonyms || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
    const card = [data.family, data.synonyms, data.context].join(' | ').toLowerCase();
    const bad = (Array.isArray(res.bad_synonyms) ? res.bad_synonyms : []).filter(b => syns.includes(String(b).trim().toLowerCase()));
    const quoted = t => (String(t || '').match(/["'‘“]([^"'’”]{2,40})["'’”]/g) || []).map(q => q.slice(1, -1).toLowerCase());
    const issues = (Array.isArray(res.issues) ? res.issues : []).filter(i => i && i.field).filter(i => {
        // a problem that quotes a term the card doesn't contain is invented → drop it
        if (quoted(i.problem).some(q => !card.includes(q))) return false;
        if (i.field === 'synonyms' && i.suggestion) {
            const sug = String(i.suggestion).split(/,| or /).map(x => x.replace(/["'“”‘’]/g, '').trim().toLowerCase()).filter(Boolean);
            if (sug.length && sug.every(x => syns.includes(x)) && !bad.length) return false; // suggests what is already there
        }
        return true;
    });
    const ok = res.ok || (issues.length === 0 && bad.length === 0);
    return { ok, issues, bad_synonyms: bad };
}

/** Background check of a stored word: finds its meaning from its own context, then checks it. */
export async function verifyStoredWord(w, ask) {
    const senses = await lookupMeanings(w.vocabulary);
    let sense = senses[0] || null;
    if (senses.length > 1) {
        const pick = await ask(pickSensePrompt(w.vocabulary, senses, w), true).catch(() => null);
        sense = senses[Math.max(0, Math.min(senses.length - 1, (Number(pick && pick.sense) || 1) - 1))];
    }
    const check = await checkData(w.vocabulary, sense, w, ask);
    const freq = await measuredFrequency(w.vocabulary);
    // the measured frequency always wins for single words: fixed silently, never a reason to review
    const usageFix = freq && w.usage_level !== freq.level ? freq.level : null;
    return { status: check.ok ? 'auto' : 'review', issues: check.issues, sense, freq, usageFix };
}
