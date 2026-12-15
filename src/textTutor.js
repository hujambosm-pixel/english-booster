// V15.14: guided writing chat — the app drives the exercise word by word.
// The LLM writes the question, the hints and the feedback; the letter pattern, the solution
// and the level change are decided in code.

import { DIFFICULTY_ORDER } from './vocabEvaluation.js';

export const MAX_HINTS = 3;

export const GIVE_UP_RE = /\b(i give up|give up|i surrender|surrender|skip|pass|next( word| one)?|i don'?t know|no idea|tell me)\b/i;

/**
 * Hangman pattern: each block (word) shows its first `revealed` letters, never the whole
 * block (the last letter always stays hidden). Non-letters (' - .) are always shown.
 * Returns an array of blocks, e.g. ["w i _ _ _", "b a _ _ _ _"].
 */
export function maskPattern(vocabulary, revealed) {
    return vocabulary.trim().split(/\s+/).map(block => {
        const chars = block.split('');
        const letterCount = chars.filter(c => /[a-z]/i.test(c)).length;
        const show = Math.min(revealed, Math.max(letterCount - 1, 0));
        let seen = 0;
        return chars.map(c => {
            if (!/[a-z]/i.test(c)) return c;
            seen++;
            return seen <= show ? c.toLowerCase() : '_';
        }).join(' ');
    });
}

function describe(w) {
    return `"${w.vocabulary}"${w.family ? ` (${w.family})` : ''}${w.synonyms ? `; meaning/synonyms: ${w.synonyms}` : ''}${w.context ? `; example: "${w.context}"` : ''}`;
}

const NO_REVEAL = 'NEVER write the target or any form of it. Do not mention letters, word length or the first letter. Plain text, no markdown, no preamble.';

export function questionPrompt(w) {
    return `Target word or expression: ${describe(w)}.

Write ONE short question (max 2 sentences) that makes the learner come up with this exact word or expression, using its meaning, a definition or a situation. ${NO_REVEAL}`;
}

export function hintPrompt(w, hintNumber, previousHints, guesses) {
    const levels = {
        1: 'a new everyday situation or an example sentence with a gap (___) where the target fits',
        2: 'a clearer clue: the typical context, register or collocations of the target, or what it is NOT',
        3: 'the most helpful clue you can give without saying it: a very typical sentence with a gap, plus a near-synonym or a well-known context'
    };
    return `Target word or expression: ${describe(w)}.
The learner is stuck and asked for hint ${hintNumber} of ${MAX_HINTS}.
${guesses.length ? `Their wrong guesses so far: ${guesses.map(g => `"${g}"`).join(', ')}.` : ''}
${previousHints.length ? `Hints already given (do NOT repeat them):\n${previousHints.map(h => `- ${h}`).join('\n')}` : ''}

Give ONE hint (max 2 sentences): ${levels[hintNumber] || levels[3]}. Each hint must bring the learner noticeably closer than the previous one. ${NO_REVEAL}`;
}

export function feedbackPrompt(w, guess) {
    return `Target word or expression: ${describe(w)}.
The learner guessed: "${guess}" — this is not the target.

In 1–2 short sentences, react naturally to their guess (e.g. what their word means or why it does not quite fit here) and invite them to try again. Do not give a new hint. ${NO_REVEAL}`;
}

export function judgePrompt(w, answer) {
    return `Target word or expression: ${describe(w)}.
The learner answered: "${answer}"

The answer contains the target. Decide if it is used correctly. If the learner only wrote the word/expression itself, that counts as correct.
Reply ONLY with JSON: {"correct": true|false, "feedback": "one or two short sentences in English; if incorrect, give the corrected sentence"}`;
}

/**
 * Level change for the writing chat:
 *   found without hints  -> up one level
 *   found with hints     -> unchanged
 *   misused / not found  -> down one level
 */
export function writingLevel(current, type, hintsUsed) {
    const idx = DIFFICULTY_ORDER.indexOf(current);
    const base = idx === -1 ? 0 : idx;
    if (type === 'correct') return hintsUsed === 0 ? DIFFICULTY_ORDER[Math.min(base + 1, 2)] : (current || DIFFICULTY_ORDER[base]);
    return DIFFICULTY_ORDER[Math.max(base - 1, 0)];
}

export function levelArrow(from, to) {
    const a = DIFFICULTY_ORDER.indexOf(from), b = DIFFICULTY_ORDER.indexOf(to);
    if (b > a) return '⬆';
    if (b < a) return '⬇';
    return '=';
}
