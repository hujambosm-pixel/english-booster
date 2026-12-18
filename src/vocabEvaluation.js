// V15.05: post-conversation evaluation for Talk to me (Gemini Live).
//
// Design rule: the voice model NEVER decides whether a word was used. That decision is made
// here, in plain code, against the literal transcript of what the user said. A word that does
// not appear in the user's own turns is "not used" — no AI can override that. Only words that
// DO appear are sent to a text model for a correctness judgement, and that judgement must quote
// a sentence that really exists in the transcript, or it is thrown away.

export const DIFFICULTY_ORDER = ['Passive', 'Emerging', 'Active'];

// Placeholder tokens people write inside expressions ("keep sb in check", "get one's head round")
const PLACEHOLDERS = new Set([
    'sb', 'sth', 'someone', 'somebody', 'something', "one's", "someone's", "somebody's", 'one', 'oneself'
]);

// Irregular verb forms most likely to appear in phrasal verbs, idioms and chunks
const IRREGULAR = {
    be: ['am', 'is', 'are', 'was', 'were', 'been', 'being'],
    bear: ['bears', 'bore', 'borne', 'born', 'bearing'],
    become: ['becomes', 'became', 'becoming'],
    begin: ['begins', 'began', 'begun', 'beginning'],
    bite: ['bites', 'bit', 'bitten', 'biting'],
    blow: ['blows', 'blew', 'blown', 'blowing'],
    break: ['breaks', 'broke', 'broken', 'breaking'],
    bring: ['brings', 'brought', 'bringing'],
    build: ['builds', 'built', 'building'],
    burn: ['burns', 'burnt', 'burned', 'burning'],
    buy: ['buys', 'bought', 'buying'],
    catch: ['catches', 'caught', 'catching'],
    choose: ['chooses', 'chose', 'chosen', 'choosing'],
    come: ['comes', 'came', 'coming'],
    cut: ['cuts', 'cutting'],
    deal: ['deals', 'dealt', 'dealing'],
    do: ['does', 'did', 'done', 'doing'],
    draw: ['draws', 'drew', 'drawn', 'drawing'],
    drive: ['drives', 'drove', 'driven', 'driving'],
    eat: ['eats', 'ate', 'eaten', 'eating'],
    fall: ['falls', 'fell', 'fallen', 'falling'],
    feel: ['feels', 'felt', 'feeling'],
    fight: ['fights', 'fought', 'fighting'],
    find: ['finds', 'found', 'finding'],
    fly: ['flies', 'flew', 'flown', 'flying'],
    forget: ['forgets', 'forgot', 'forgotten', 'forgetting'],
    get: ['gets', 'got', 'gotten', 'getting'],
    give: ['gives', 'gave', 'given', 'giving'],
    go: ['goes', 'went', 'gone', 'going'],
    grow: ['grows', 'grew', 'grown', 'growing'],
    hang: ['hangs', 'hung', 'hanged', 'hanging'],
    have: ['has', 'had', 'having'],
    hear: ['hears', 'heard', 'hearing'],
    hide: ['hides', 'hid', 'hidden', 'hiding'],
    hit: ['hits', 'hitting'],
    hold: ['holds', 'held', 'holding'],
    keep: ['keeps', 'kept', 'keeping'],
    know: ['knows', 'knew', 'known', 'knowing'],
    lay: ['lays', 'laid', 'laying'],
    lead: ['leads', 'led', 'leading'],
    leave: ['leaves', 'left', 'leaving'],
    let: ['lets', 'letting'],
    lie: ['lies', 'lay', 'lain', 'lying', 'lied'],
    lose: ['loses', 'lost', 'losing'],
    make: ['makes', 'made', 'making'],
    mean: ['means', 'meant', 'meaning'],
    meet: ['meets', 'met', 'meeting'],
    pay: ['pays', 'paid', 'paying'],
    put: ['puts', 'putting'],
    read: ['reads', 'reading'],
    ride: ['rides', 'rode', 'ridden', 'riding'],
    ring: ['rings', 'rang', 'rung', 'ringing'],
    rise: ['rises', 'rose', 'risen', 'rising'],
    run: ['runs', 'ran', 'running'],
    say: ['says', 'said', 'saying'],
    see: ['sees', 'saw', 'seen', 'seeing'],
    sell: ['sells', 'sold', 'selling'],
    send: ['sends', 'sent', 'sending'],
    set: ['sets', 'setting'],
    shake: ['shakes', 'shook', 'shaken', 'shaking'],
    shoot: ['shoots', 'shot', 'shooting'],
    show: ['shows', 'showed', 'shown', 'showing'],
    shut: ['shuts', 'shutting'],
    sink: ['sinks', 'sank', 'sunk', 'sinking'],
    sit: ['sits', 'sat', 'sitting'],
    sleep: ['sleeps', 'slept', 'sleeping'],
    speak: ['speaks', 'spoke', 'spoken', 'speaking'],
    spend: ['spends', 'spent', 'spending'],
    spill: ['spills', 'spilt', 'spilled', 'spilling'],
    split: ['splits', 'splitting'],
    stand: ['stands', 'stood', 'standing'],
    stick: ['sticks', 'stuck', 'sticking'],
    strike: ['strikes', 'struck', 'striking'],
    swim: ['swims', 'swam', 'swum', 'swimming'],
    take: ['takes', 'took', 'taken', 'taking'],
    teach: ['teaches', 'taught', 'teaching'],
    tear: ['tears', 'tore', 'torn', 'tearing'],
    tell: ['tells', 'told', 'telling'],
    think: ['thinks', 'thought', 'thinking'],
    throw: ['throws', 'threw', 'thrown', 'throwing'],
    turn: ['turns', 'turned', 'turning'],
    understand: ['understands', 'understood', 'understanding'],
    wake: ['wakes', 'woke', 'woken', 'waking'],
    wear: ['wears', 'wore', 'worn', 'wearing'],
    win: ['wins', 'won', 'winning'],
    write: ['writes', 'wrote', 'written', 'writing']
};

const VOWELS = 'aeiou';

/** Normalise text for matching: lowercase, straight apostrophes, letters/digits/apostrophes only. */
export function normaliseText(text) {
    return (text || '')
        .toLowerCase()
        .replace(/[‘’ʼ`]/g, "'")
        .replace(/[^a-z0-9'\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Every plausible inflected form of one token (verb, noun or adjective forms). */
export function tokenForms(token) {
    const t = token.toLowerCase();
    const forms = new Set([t]);
    if (IRREGULAR[t]) IRREGULAR[t].forEach(f => forms.add(f));
    if (t.length <= 2 || t.includes("'")) return [...forms];

    const last = t[t.length - 1];
    const prev = t[t.length - 2];
    // -s / -es
    if (/(s|x|z|ch|sh|o)$/.test(t)) forms.add(t + 'es');
    else if (last === 'y' && !VOWELS.includes(prev)) forms.add(t.slice(0, -1) + 'ies');
    else forms.add(t + 's');
    // -ed / -ing
    if (last === 'e') {
        forms.add(t + 'd');
        forms.add(t.slice(0, -1) + 'ing');
    } else if (last === 'y' && !VOWELS.includes(prev)) {
        forms.add(t.slice(0, -1) + 'ied');
        forms.add(t + 'ing');
    } else {
        forms.add(t + 'ed');
        forms.add(t + 'ing');
        // consonant doubling for short CVC words (stop -> stopped, plan -> planning)
        if (t.length <= 4 && !VOWELS.includes(last) && VOWELS.includes(prev) && !'wxy'.includes(last)) {
            forms.add(t + last + 'ed');
            forms.add(t + last + 'ing');
        }
    }
    // adverb (-ly) for adjectives
    if (last === 'y' && !VOWELS.includes(prev)) forms.add(t.slice(0, -1) + 'ily');
    else if (t.endsWith('le')) forms.add(t.slice(0, -1) + 'y');
    else forms.add(t + 'ly');
    return [...forms];
}

function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a regex that finds a vocabulary item in normalised text, allowing inflection of every
 * token and up to 3 words in between tokens (separable phrasal verbs: "put it off",
 * "keep his temper in check"). Returns null for items that cannot be matched reliably.
 */
export function buildMatcher(vocabulary) {
    const raw = (vocabulary || '').trim();
    if (!raw || /[/()]/.test(raw)) return null; // malformed notation, see "Malformed vocabulary" filter
    const tokens = normaliseText(raw).split(' ').filter(tok => tok && !PLACEHOLDERS.has(tok));
    if (tokens.length === 0) return null;
    const parts = tokens.map(tok => `(?:${tokenForms(tok).map(escapeRegex).join('|')})`);
    const gap = "(?:\\s+[a-z0-9']+){0,3}?\\s+";
    return new RegExp(`(?:^|\\s)${parts.join(gap)}(?=\\s|$)`);
}

/** Split a user turn into sentences, so each match comes with a readable quote. */
export function splitSentences(text) {
    return (text || '')
        .split(/(?<=[.!?])\s+|\n+/)
        .map(s => s.trim())
        .filter(Boolean);
}

/**
 * For each word, find the user's own sentences that contain it.
 * @param {Array<{role:string,text:string}>} transcript
 * @param {Array<{vocabulary:string}>} words
 * @returns {Map<string, string[]>} vocabulary -> sentences (empty array = not used)
 */
export function findUsages(transcript, words) {
    const userSentences = transcript
        .filter(t => t.role === 'user')
        .flatMap(t => splitSentences(t.text));
    const result = new Map();
    for (const w of words) {
        const matcher = buildMatcher(w.vocabulary);
        const hits = matcher
            ? userSentences.filter(s => matcher.test(normaliseText(s)))
            : [];
        result.set(w.vocabulary, [...new Set(hits)]);
    }
    return result;
}

/** Prompt for the text model that judges ONLY the words code has already found. */
export function buildJudgePrompt(foundWords) {
    const items = foundWords.map((w, i) => {
        const meaning = [w.family && `(${w.family})`, w.synonyms && `synonyms: ${w.synonyms}`, w.context && `example: "${w.context}"`]
            .filter(Boolean).join(' | ');
        const sentences = w.sentences.map((s, k) => {
            const c = w.contexts && w.contexts[k];
            const ctx = c ? `\n        [tutor just before: "${String(c.before).slice(0, 300)}"]${c.after ? `\n        [tutor right after: "${String(c.after).slice(0, 300)}"]` : ''}${c.next ? `\n        [learner's next turn: "${String(c.next).slice(0, 200)}"]` : ''}` : '';
            const hint = isAskingAbout(s) ? '\n        (app note: this sentence MAY be the learner asking about the word — decide from the context)' : '';
            return `    - "${s}"${ctx}${hint}`;
        }).join('\n');
        return `${i + 1}. "${w.vocabulary}" ${meaning}\n  The learner said:\n${sentences}`;
    }).join('\n\n');

    return `You are a strict Cambridge C1 examiner. A Spanish-speaking learner had a spoken conversation with a tutor. Below are vocabulary items that the learner DID say, with the exact sentences from a speech-to-text transcript (it may contain small recognition errors and no punctuation).

For EACH item decide:
- "correct": the learner used it themselves in their own sentence, with the right meaning and acceptable grammar.
- "guessed": the learner only said the word or expression as an answer (e.g. naming it after the tutor defined it), without using it in a sentence of their own.
- "incorrect": wrong meaning, wrong form, or clearly wrong grammar around the item.
- "unknown": the learner shows they don't know or don't understand the item — in ANY wording: asking what it means, saying they don't understand or don't get it, asking the tutor to explain, or the tutor then having to explain it because they didn't follow. Saying the word to ask about it is NOT using it, even if the sentence contains it perfectly.
- "not_used": the words appear only by coincidence and the learner was not actually using this item (e.g. "put the phone down off the table" is not "put off").

Rules:
- Judge ONLY the sentences given, but READ THE CONTEXT around them (the tutor's lines before and after, the learner's next turn): it tells you whether the learner was really using the item, only repeating it, or asking about it.
- Think like a human examiner listening to the whole exchange, not like a keyword matcher. A sentence can contain the item and still be a question about it, or use it with the wrong meaning for the situation being discussed.
- "quote" MUST be copied word for word from one of that item's sentences.
- Be strict: if the meaning is wrong, it is "incorrect" even if the grammar is fine.
- Ignore obvious speech-recognition slips that are not about the item.
- "note": one short sentence in English explaining the verdict (for "incorrect", give the correct way).

ITEMS:
${items}

Return ONLY a JSON array, one object per item, in the same order:
[{"vocabulary": "...", "verdict": "correct|guessed|incorrect|unknown|not_used", "quote": "...", "note": "..."}]`;
}

const ASKING_RE = /\b(what does|what do|what is|what's|what are|meaning|mean\?|means\?|don'?t know|do not know|never heard|no idea|define|definition)\b|\b(describe|explain)\b[^.?!]{0,40}\b(for me|meaning|word|mean)\b/i;
// V17.01: statements that show the learner doesn't understand, with or without a question mark
const NOT_UNDERSTOOD_RE = /\b(don'?t|do not|didn'?t|did not|can'?t|cannot) (understand|get|know|follow)\b|\bnot sure (what|about)\b|\bmeaning of\b|\bnever heard\b|\bno idea\b|\bwhat do you mean\b|\bwhat does\b[^.?!]{0,40}\bmean\b|\b(can|could) you (explain|describe|define|tell me)\b[^.?!]{0,30}\b(what|meaning|means?|for me|word)\b|\bwhat('s| is) (that|this)\b/i;
/** A hint (not a verdict): the sentence looks like asking about a word instead of using it. */
export function isAskingAbout(sentence) {
    const t = sentence || '';
    return NOT_UNDERSTOOD_RE.test(t) || (ASKING_RE.test(t) && /\?/.test(t));
}

/** Code-detected usages, without the sentences that only ask about the word. */
export function genuineUsages(transcript, words) {
    const usages = findUsages(transcript, words);
    const out = new Map();
    for (const [k, list] of usages) out.set(k, (list || []).filter(x => !isAskingAbout(x)));
    return out;
}

/** V17.01: give the judge the surrounding conversation for each sentence (what the tutor said before and after). */
export function attachContext(found, transcript) {
    const turns = (transcript || []).filter(t => t && t.text);
    const norm = x => normaliseText(x);
    return found.map(w => ({
        ...w,
        contexts: w.sentences.map(sen => {
            const i = turns.findIndex(t => t.role === 'user' && norm(t.text).includes(norm(sen)));
            if (i === -1) return null;
            const before = [...turns.slice(0, i)].reverse().find(t => t.role !== 'user');
            const after = turns.slice(i + 1).find(t => t.role !== 'user');
            const next = turns.slice(i + 1).find(t => t.role === 'user');
            return { before: before ? before.text : '', after: after ? after.text : '', next: next ? next.text : '' };
        })
    }));
}

/**
 * Keep a judgement only if its quote really exists among the sentences code found for that word.
 * Anything that cannot be verified becomes "unverified" and proposes no change.
 */
export function verifyJudgements(foundWords, judgements) {
    const list = Array.isArray(judgements) ? judgements : [];
    return foundWords.map(w => {
        const j = list.find(x => normaliseText(x?.vocabulary) === normaliseText(w.vocabulary));
        const verdict = j && ['correct', 'guessed', 'incorrect', 'unknown', 'not_used'].includes(j.verdict) ? j.verdict : null;
        const quote = normaliseText(j?.quote);
        const quoteIsReal = !!quote && w.sentences.some(s => normaliseText(s).includes(quote) || quote.includes(normaliseText(s)));
        // V17.01: the AI decides from the context; the phrase check is only the fallback when the AI can't be checked
        if ((!verdict || !quoteIsReal) && w.sentences.every(isAskingAbout)) {
            return { ...w, verdict: 'unknown', quote: w.sentences[0], note: 'You asked about this word, so it counts as not known yet.' };
        }
        if (!verdict || !quoteIsReal) {
            return { ...w, verdict: 'unverified', quote: w.sentences[0], note: 'The AI judgement could not be checked against what you said, so no change is proposed.' };
        }
        return { ...w, verdict, quote: j.quote, note: j.note || '' };
    });
}

/** Proposed difficulty after a session. Never moves more than one level. */
export function proposeDifficulty(current, verdict) {
    const idx = DIFFICULTY_ORDER.indexOf(current);
    const base = idx === -1 ? 0 : idx; // empty difficulty counts as Passive
    if (verdict === 'correct') return DIFFICULTY_ORDER[Math.min(base + 1, 2)];
    if (verdict === 'guessed') return base === 0 ? 'Emerging' : DIFFICULTY_ORDER[base];
    if (verdict === 'incorrect') return DIFFICULTY_ORDER[Math.max(base - 1, 0)];
    if (verdict === 'unknown') return current || 'Passive'; // V16.1
    if (verdict === 'understood') return base === 0 ? 'Emerging' : DIFFICULTY_ORDER[base]; // V15.18: never jumps to Active
    return current || null; // not_used / unverified: unchanged
}

// ---------------------------------------------------------------------------
// V15.18: "Understood" — the tutor used the word and the learner's reply shows they understood it.

/** For words the learner did NOT say: tutor turns containing the word + the learner's next reply. */
export function findUnderstandingPairs(transcript, words, usedVocab) {
    const out = [];
    for (const w of words) {
        if (usedVocab.has(w.vocabulary)) continue;
        const matcher = buildMatcher(w.vocabulary);
        if (!matcher) continue;
        const pairs = [];
        for (let i = 0; i < transcript.length - 1; i++) {
            const t = transcript[i];
            if (t.role !== 'assistant' || !matcher.test(normaliseText(t.text))) continue;
            const reply = transcript.slice(i + 1).find(x => x.role === 'user');
            if (reply) pairs.push({ tutor: t.text, reply: reply.text });
        }
        if (pairs.length) out.push({ ...w, pairs: pairs.slice(0, 3) });
    }
    return out;
}

export function buildUnderstoodPrompt(items) {
    const list = items.map((w, i) => {
        const pairs = w.pairs.map(p => `    Tutor: "${p.tutor}"\n    Learner replied: "${p.reply}"`).join('\n');
        return `${i + 1}. "${w.vocabulary}"${w.synonyms ? ` (meaning: ${w.synonyms})` : ''}\n${pairs}`;
    }).join('\n\n');
    return `You are a strict Cambridge C1 examiner. In a spoken conversation, the TUTOR used each item below and the learner replied (speech-to-text, may contain small errors).

For EACH item decide whether the learner's reply clearly shows they UNDERSTOOD the meaning of the item:
- "understood": the reply only makes sense if they understood it (e.g. they answer the point, paraphrase it, or agree/disagree meaningfully).
- "not_shown": a generic reply ("yes", "ok", "I see") or one that ignores or misreads the item.
Be strict: when in doubt, "not_shown". "quote" MUST be copied word for word from the learner's reply.

ITEMS:
${list}

Return ONLY a JSON array, one object per item, in the same order:
[{"vocabulary": "...", "verdict": "understood|not_shown", "quote": "...", "note": "one short sentence"}]`;
}

export function verifyUnderstood(items, judgements) {
    const list = Array.isArray(judgements) ? judgements : [];
    return items.map(w => {
        const j = list.find(x => normaliseText(x?.vocabulary) === normaliseText(w.vocabulary));
        const quote = normaliseText(j?.quote);
        const real = !!quote && w.pairs.some(p => normaliseText(p.reply).includes(quote) || quote.includes(normaliseText(p.reply)));
        if (j && j.verdict === 'understood' && real) return { ...w, verdict: 'understood', quote: j.quote, note: j.note || '' };
        return null;
    }).filter(Boolean);
}

/**
 * Split raw text into segments, marking every target word/expression (any inflection),
 * for highlighting in the transcript. Returns [{ text, hit }].
 */
export function highlightSegments(text, words) {
    const raw = text || '';
    const ranges = [];
    for (const w of words || []) {
        const tokens = normaliseText(w.vocabulary).split(' ').filter(Boolean);
        if (!tokens.length || /[/()]/.test(w.vocabulary)) continue;
        const parts = tokens.map(tok => `(?:${tokenForms(tok).map(f => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]")).join('|')})`);
        const re = new RegExp(`\\b${parts.join("(?:[\\s,'’-]+[A-Za-z'’]+){0,3}?[\\s,'’-]+")}\\b`, 'gi');
        let m;
        while ((m = re.exec(raw)) !== null) { ranges.push([m.index, m.index + m[0].length]); if (m[0].length === 0) re.lastIndex++; }
    }
    if (!ranges.length) return [{ text: raw, hit: false }];
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const r of ranges) {
        const last = merged[merged.length - 1];
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else merged.push([...r]);
    }
    const out = [];
    let pos = 0;
    for (const [a, b] of merged) {
        if (a > pos) out.push({ text: raw.slice(pos, a), hit: false });
        out.push({ text: raw.slice(a, b), hit: true });
        pos = b;
    }
    if (pos < raw.length) out.push({ text: raw.slice(pos), hit: false });
    return out;
}
