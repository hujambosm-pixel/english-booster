// V15.12: guided writing chat — the app drives the exercise word by word.
// The LLM only writes the question and judges a sentence; hints and the solution come from code.

export const GIVE_UP_RE = /\b(i give up|give up|i surrender|surrender|skip|pass|next( word| one)?|i don'?t know|no idea|tell me)\b/i;

function letters(word) {
    return word.replace(/[^a-z]/gi, '');
}

/** Progressive hints for attempt 1 and 2 (attempt 3 = reveal). */
export function makeHint(vocabulary, family, attempt) {
    const words = vocabulary.trim().split(/\s+/);
    if (attempt === 1) {
        const count = words.length === 1
            ? `one word, ${letters(words[0]).length} letters`
            : `${words.length} words (${words.map(w => letters(w).length).join(' + ')} letters)`;
        return `Hint: it starts with "${vocabulary.trim()[0].toUpperCase()}" — ${count}${family ? `, ${family.toLowerCase()}` : ''}.`;
    }
    const pattern = words.map(w => {
        const l = w.split('');
        return l.map((c, i) => (i === 0 || i === l.length - 1 || !/[a-z]/i.test(c)) ? c : '_').join(' ');
    }).join('     ');
    return `Hint: ${pattern}`;
}

export function questionPrompt(w) {
    return `Target word or expression: "${w.vocabulary}"${w.family ? ` (${w.family})` : ''}${w.synonyms ? `; synonyms: ${w.synonyms}` : ''}${w.context ? `; example: "${w.context}"` : ''}.

Write ONE short question (max 2 sentences) that makes the learner come up with this exact word or expression, using its meaning, a definition or a situation. NEVER write the target or any form of it, and do not use its synonyms verbatim if they would give it away completely. Plain text, no markdown, no preamble.`;
}

export function judgePrompt(w, answer) {
    return `Target word or expression: "${w.vocabulary}"${w.family ? ` (${w.family})` : ''}${w.synonyms ? `; meaning/synonyms: ${w.synonyms}` : ''}.
The learner answered: "${answer}"

The answer contains the target. Decide if it is used correctly. If the learner only wrote the word/expression itself, that counts as correct.
Reply ONLY with JSON: {"correct": true|false, "feedback": "one or two short sentences in English; if incorrect, give the corrected sentence"}`;
}
