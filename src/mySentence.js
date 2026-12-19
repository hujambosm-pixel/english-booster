// 🆕 V17.02: "My Sentence" — the learner answers a personal, everyday question with a sentence of their own
// that uses the target item. The question sets a situation; it must never give the meaning away.
import { buildMatcher, normaliseText } from './vocabEvaluation.js';

/** Synonyms stored in the database, as separate phrases. */
export function synonymList(w) {
    return String((w && w.synonyms) || '')
        .split(/[,;\n]/)
        .map(s => s.replace(/\([^)]*\)/g, '').trim())
        .filter(s => s.length > 1);
}

// words that carry no meaning on their own (not used to detect leaks)
const STOP = new Set(('a an the to of in on at for with by from up off out over into about as and or but be is are was were been ' +
    'do does did have has had get got go going it its this that these those you your yours me my i we our they their them he she his her ' +
    'what who how when where why which one some any not no very really so just more most much many can could would should will shall may might must ' +
    'tell describe talk think time first last day people person something someone thing way well good').split(' '));

/**
 * Does the question give the item away? Checks the item itself, every stored synonym (as a phrase)
 * and the meaning words of single-word synonyms. Returns the offending phrase, or null.
 */
export function leaksMeaning(question, w, meaning = '') {
    const q = ' ' + normaliseText(question) + ' ';
    for (const tok of meaningWords(meaning)) if (new RegExp(`\\s${tok}\\s`).test(q)) return tok;
    const target = buildMatcher(w.vocabulary);
    if (target && target.test(q)) return w.vocabulary;
    for (const syn of synonymList(w)) {
        const m = buildMatcher(syn);
        if (m && m.test(q)) return syn;
        // a multi-word synonym can also leak through its meaning words ("get along well" → "along")
        for (const tok of normaliseText(syn).split(' ')) {
            if (tok.length > 3 && !STOP.has(tok) && new RegExp(`\\s${tok}\\s`).test(q)) return tok;
        }
    }
    return null;
}

/** V17.05: content words of the meaning ("little chance of success" → chance, success), to keep them out of the question. */
export function meaningWords(meaning) {
    return [...new Set(normaliseText(meaning || '').split(' ').filter(t => t.length > 3 && !STOP.has(t)))].slice(0, 10);
}

/** V17.05: an AI check of the question itself — does it hand over the meaning? */
export function leakReviewPrompt(w, question, meaning) {
    return `A C1 learner must answer this question using the expression "${w.vocabulary}"${meaning ? ` (meaning: ${meaning})` : ''}, WITHOUT the question giving its meaning away.

QUESTION: "${question}"

Does the question define, describe or paraphrase the meaning of "${w.vocabulary}" (for example by using words that together express its meaning), so that someone who didn't know the expression could work out what it means from the question? A situation where the expression fits naturally is fine; describing the meaning is not.

Reply ONLY with JSON: {"gives_away": true|false, "words": "the words that give it away, if any"}`;
}

export function situationPrompt(w, aboutMe, avoid = [], meaning = '') {
    return `You prepare a speaking/writing task for a C1 (Cambridge Advanced) learner of English.

TARGET ITEM: "${w.vocabulary}"${w.family ? ` (${w.family})` : ''}
${w.context ? `Example of its meaning (DO NOT copy or paraphrase it): "${w.context}"` : ''}
${aboutMe ? `\nABOUT THE LEARNER (use it to make the question personal; you may ignore parts that don't fit):\n${aboutMe}\n` : ''}
Write ONE short question (1–2 sentences, max 30 words) about the learner's real, everyday life, like a Cambridge C1 Speaking question, so that the most natural answer would use the target item.

STRICT RULES:
- The question must NOT contain the target item, any form of it, any synonym of it, its definition, or any paraphrase or explanation of its meaning.${meaning ? `\n- Its meaning is "${meaning}". Do NOT use these words or words with the same meaning: ${meaningWords(meaning).join(', ')}.` : ''}
- Set up a situation, not the meaning. Bad (for "hit it off"): "Tell me about someone you got on well with from the first moment." Good: "Think of the first time you met one of your closest friends. How did that first conversation go?"
- Another bad one (for "a long shot"): "Think of a goal that seemed highly unlikely to succeed." Good: "Tell me about a job or a place you applied for that you really wanted. How confident were you?"
- Do not mention that there is a target word. No yes/no questions.
${avoid.length ? `- Avoid these words completely: ${avoid.join(', ')}.\n` : ''}
Reply ONLY with JSON: {"question": "..."}`;
}

export function meaningPrompt(w) {
    return `Give the meaning of the English item "${w.vocabulary}"${w.family ? ` (${w.family})` : ''} for a C1 learner in ONE short sentence (max 20 words), in English. No example sentence, and do not use the item itself.
Reply ONLY with JSON: {"meaning": "..."}`;
}

export function judgeSentencePrompt(w, question, answer) {
    return `You are a strict but fair Cambridge C1 examiner. The learner was asked a personal question and had to answer with their own sentence(s), using a target item.

TARGET ITEM: "${w.vocabulary}"${w.family ? ` (${w.family})` : ''}
${w.context ? `Reference meaning (example): "${w.context}"` : ''}
QUESTION: "${question}"
LEARNER'S ANSWER: "${answer}"

Judge ONLY how the target item is used:
- "correct": right meaning for the situation, grammatically right, and it sounds natural.
- "awkward": the meaning is right, but the use is clumsy, unnatural or has a small error in the item itself (wrong preposition, wrong tense of the item, unusual collocation).
- "wrong": wrong meaning, used in a situation where it doesn't fit, or so badly formed that the meaning is lost. Using the item only to ask about it, or saying you don't know it, is "wrong".
Other mistakes in the answer do NOT affect the verdict.

Also give:
- "note": one short sentence (max 25 words) explaining the verdict, addressed to the learner ("you").
- "better": the learner's answer rewritten so it is natural C1 English. It MUST keep the target item (any form). Keep their ideas.
- "other": up to 3 short corrections of OTHER mistakes in the answer (grammar, vocabulary, spelling), each like "make → makes". Empty list if none.

Reply ONLY with JSON: {"verdict": "correct|awkward|wrong", "note": "...", "better": "...", "other": ["..."]}`;
}

/** Validate the AI judgement; never trust a "better" version that drops the item. */
export function cleanJudgement(w, raw) {
    const verdict = ['correct', 'awkward', 'wrong'].includes(raw && raw.verdict) ? raw.verdict : null;
    if (!verdict) return null;
    const m = buildMatcher(w.vocabulary);
    let better = String(raw.better || '').trim();
    if (better && m && !m.test(' ' + normaliseText(better) + ' ')) better = '';
    const other = Array.isArray(raw.other) ? raw.other.map(x => String(x).trim()).filter(Boolean).slice(0, 3) : [];
    return { verdict, note: String(raw.note || '').trim(), better, other };
}

/** Is the item in the answer at all? (checked by code before spending an AI call) */
export function answerUsesItem(w, answer) {
    const m = buildMatcher(w.vocabulary);
    if (!m) return true; // cannot be checked reliably: let the AI decide
    if (m.test(' ' + normaliseText(answer) + ' ')) return true;
    return !!typoOfItem(w, answer);
}

function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
}
/** V17.10: the item written with a small spelling slip ("supassed" for "surpassed"). Returns the misspelt word, or null. */
export function typoOfItem(w, answer) {
    const target = normaliseText(w.vocabulary).split(' ').filter(Boolean);
    if (target.length !== 1 || target[0].length < 5) return null; // multi-word items: the matcher already allows inflections
    const base = target[0];
    for (const tok of normaliseText(answer).split(' ')) {
        if (tok.length < 4) continue;
        for (const form of [base, base + 's', base + 'es', base + 'ed', base + 'd', base + 'ing', base.replace(/e$/, '') + 'ing']) {
            if (Math.abs(tok.length - form.length) <= 2 && lev(tok, form) === 1) return tok;
        }
    }
    return null;
}

/**
 * Memory evidence for a result: { success, weight }.
 * Full strength only for a correct use without help at the first attempt.
 */
export function evidenceFor({ verdict, hintUsed, attempt, dontKnow }) {
    if (dontKnow || verdict === 'wrong') return { success: false, weight: 1 };
    if (verdict === 'awkward') return { success: true, weight: 0.5 };
    if (attempt > 1) return { success: true, weight: 0.5 };
    return { success: true, weight: hintUsed ? 0.6 : 1 };
}
