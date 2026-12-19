// 🆕 V17.04: 🔑 Key Word — Cambridge C1 Advanced, Reading and Use of English Part 4 (key word transformations).
// Each item's answer contains one of the learner's own words, which is never shown.
import { buildMatcher, normaliseText } from './vocabEvaluation.js';

export const RUBRIC = 'For questions 25–30, complete the second sentence so that it has a similar meaning to the first sentence, using the word given. Do not change the word given. You must use between three and six words, including the word given.';
export const FIRST_NUMBER = 25;
export const ITEMS = 6;

/** Families that suit Part 4 best (lexical chunks); other words are used only if needed. */
export const GOOD_FAMILIES = ['Phrasal Verb', 'Idiom', 'Chunk', 'Verb'];

function clean(text) {
    return String(text || '').toLowerCase()
        .replace(/[’‘`]/g, "'")
        .replace(/[^a-z0-9'\s-]/g, ' ')
        .replace(/\s+/g, ' ').trim();
}

/** Words as Cambridge counts them: contractions are two words (don't = do not). */
export function countWords(answer) {
    return clean(answer).split(' ').filter(Boolean)
        .reduce((n, tok) => n + (/^[a-z]+'(s|t|re|ve|ll|d|m)$/.test(tok) ? 2 : 1), 0);
}

/** Is the key word present, unchanged (as a whole word)? */
export function hasKeyWord(answer, key) {
    const k = clean(key);
    return clean(answer).split(' ').some(tok => tok === k);
}

export function sameAnswer(a, b) {
    const n = x => clean(x).replace(/\bcannot\b/g, 'can not');
    return n(a) === n(b);
}

/** Does the text contain the learner's item (any form)? */
export function containsItem(w, text) {
    const m = buildMatcher(w.vocabulary);
    if (!m) return false;
    return m.test(' ' + normaliseText(text) + ' ');
}

export function generatePrompt(w) {
    return `You are a Cambridge English item writer. Write ONE item for C1 Advanced, Reading and Use of English Part 4 (key word transformation), exactly in the official exam style.

THE ANSWER MUST CONTAIN THIS ITEM (any grammatical form): "${w.vocabulary}"${w.family ? ` (${w.family})` : ''}
${w.context ? `Its meaning, by example: "${w.context}"` : ''}

Official format:
- A first sentence (complete, natural, C1 level).
- A KEY WORD in capitals, which the candidate must use without changing it. Choose it so that the item tests the target item (usually a word from the target item itself, as in real exam items).
- A second sentence with a gap, with a similar meaning to the first.
- The answer fills the gap with BETWEEN THREE AND SIX words, including the key word. Contractions count as two words.
- Like real items, it should test a lexical chunk AND a grammatical change (e.g. passive, reported speech, comparison, modal, inversion, tense change, word order), and the answer is split into TWO parts, one mark each.

Rules:
- The key word must NOT appear in the first sentence.
- The target item must NOT appear in the first sentence; paraphrase its meaning there.
- The text before + answer + text after must form a correct sentence.
- Give every other answer a Cambridge examiner would accept in "alternatives".

Reply ONLY with JSON:
{"first": "...", "key": "PUT", "before": "text before the gap", "after": "text after the gap", "answer": "put up with", "parts": ["first part (1 mark)", "second part (1 mark)"], "alternatives": ["..."], "explanation": "one short sentence on what is tested"}`;
}

/** Code checks on a generated item. Returns an error string, or null when it is valid. */
export function checkItem(w, it) {
    if (!it || !it.first || !it.key || !it.answer) return 'incomplete item';
    const key = String(it.key).trim();
    if (/\s/.test(key)) return 'key word must be one word';
    if (!hasKeyWord(it.answer, key)) return 'answer lacks the key word';
    const n = countWords(it.answer);
    if (n < 3 || n > 6) return `answer has ${n} words`;
    if (clean(it.first).split(' ').includes(clean(key))) return 'key word appears in the first sentence';
    if (!containsItem(w, it.answer)) return 'answer lacks the target item';
    if (containsItem(w, it.first)) return 'target item appears in the first sentence';
    if (!String(it.before || '').trim() && !String(it.after || '').trim()) return 'no second sentence';
    if (!Array.isArray(it.parts) || it.parts.length !== 2) return 'answer not split in two parts';
    return null;
}

export function solvePrompt(it) {
    return `Solve this Cambridge C1 Advanced key word transformation. Use between three and six words, including the word given, which you must not change.

${it.first}
${String(it.key).toUpperCase()}
${it.before} ______ ${it.after}

Reply ONLY with JSON: {"answer": "the words that fill the gap"}`;
}

/** The blind solution must lead to the learner's item (or match an accepted answer). */
export function solvedAsIntended(w, it, solved) {
    const a = String((solved && solved.answer) || '');
    if (!a) return false;
    if ([it.answer, ...(it.alternatives || [])].some(x => sameAnswer(x, a))) return true;
    return containsItem(w, a) && hasKeyWord(a, it.key) && countWords(a) <= 6;
}

/** Marking rules that need no AI. Returns a result, or null when the AI must judge. */
export function markByRules(it, answer) {
    const a = String(answer || '').trim();
    if (!a) return { marks: 0, parts: [], note: 'No answer.' };
    if (!hasKeyWord(a, it.key)) return { marks: 0, parts: [], note: `The key word ${String(it.key).toUpperCase()} must be used, unchanged. That scores 0.` };
    const n = countWords(a);
    if (n > 6) return { marks: 0, parts: [], note: `That's ${n} words (contractions count as two). More than six words scores 0.` };
    if (n < 3) return { marks: 0, parts: [], note: `That's ${n} word${n === 1 ? '' : 's'}. You need between three and six.` };
    if ([it.answer, ...(it.alternatives || [])].some(x => sameAnswer(x, a))) {
        return { marks: 2, parts: (it.parts || []).map(p => ({ part: p, ok: true })), note: 'Exactly right.' };
    }
    return null;
}

export function markPrompt(it, answer) {
    return `You are a Cambridge C1 Advanced examiner marking Reading and Use of English Part 4, with the official mark scheme rules.

ITEM:
${it.first}
${String(it.key).toUpperCase()}
${it.before} ______ ${it.after}

MARK SCHEME: "${it.answer}" — part 1: "${it.parts[0]}" (1 mark), part 2: "${it.parts[1]}" (1 mark).
Also accepted: ${(it.alternatives || []).map(x => `"${x}"`).join(', ') || 'none listed'}.

CANDIDATE'S ANSWER: "${answer}"

Official rules: award 1 mark for each part that is correct. Spelling must be correct. The completed second sentence must be grammatical and keep the meaning of the first sentence. Accept other answers ONLY if they are fully correct and natural, as a Cambridge examiner would.

Reply ONLY with JSON: {"marks": 0|1|2, "parts": [{"part": "first part of the model answer", "ok": true|false, "note": "max 15 words"}, {"part": "...", "ok": true|false, "note": "..."}], "note": "one short sentence for the candidate"}`;
}

export function cleanMark(raw) {
    const marks = Number(raw && raw.marks);
    if (![0, 1, 2].includes(marks)) return null;
    const parts = Array.isArray(raw.parts) ? raw.parts.slice(0, 2).map(p => ({ part: String(p.part || ''), ok: !!p.ok, note: String(p.note || '') })) : [];
    return { marks, parts, note: String(raw.note || '') };
}

/** Memory evidence: 2/2 success, 1/2 weaker success, 0 failure (it is recall: the item comes from its meaning). */
export function evidenceForMarks(marks) {
    if (marks >= 2) return { success: true, weight: 1 };
    if (marks === 1) return { success: true, weight: 0.5 };
    return { success: false, weight: 1 };
}
