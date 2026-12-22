// 🆕 V17.04 → V17.05: 🔑 Key Word — Cambridge C1 Advanced, Reading and Use of English Part 4 (key word transformations).
// V17.05: Cambridge-only. Questions live in the C1 bank (table c1_items): imported from documents, or written by the AI.

export const RUBRIC = 'For questions 25–30, complete the second sentence so that it has a similar meaning to the first sentence, using the word given. Do not change the word given. You must use between three and six words, including the word given.';
export const FIRST_NUMBER = 25;
export const ITEMS = 6;

// The C1 bank, ready for Reading and Use of English Parts 1–4 (only Part 4 has a screen so far)
export const C1_PARTS = [
    { part: 1, name: 'Multiple-choice cloze', icon: '🔘', ready: false },
    { part: 2, name: 'Open cloze', icon: '🕳️', ready: false },
    { part: 3, name: 'Word formation', icon: '🧬', ready: false },
    { part: 4, name: 'Key Word Transformation', icon: '🔑', ready: true }
];

export const C1_SQL = `-- English Booster V17.05 — Cambridge C1 bank (run once in Supabase → SQL Editor)
CREATE TABLE IF NOT EXISTS c1_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  part smallint NOT NULL,                -- Reading and Use of English part: 1, 2, 3 or 4
  source text NOT NULL DEFAULT 'ai',     -- 'doc' (imported) or 'ai' (written by the app)
  ref text,                              -- where it comes from, e.g. 'Test 3 · 27'
  data jsonb NOT NULL,                   -- the question itself (depends on the part)
  tags text[],                           -- what it tests: inversion, passive, phrasal verb…
  saved boolean NOT NULL DEFAULT false,  -- ⭐
  stability real,                        -- days until it needs reviewing again
  due timestamptz,
  lapses integer NOT NULL DEFAULT 0,
  attempts integer NOT NULL DEFAULT 0,
  best_marks smallint,
  last_marks smallint,
  last_practised timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
ALTER TABLE c1_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "c1_items app access" ON c1_items;
CREATE POLICY "c1_items app access" ON c1_items FOR ALL USING (true) WITH CHECK (true);`;

// V17.05: inversion reference (from Sergi's notes) — used when writing, reviewing and marking items
export const INVERSION_GUIDE = `INVERSION (C1): auxiliary/modal before the subject, for emphasis or formality. Pattern: expression/adverb + auxiliary/modal + subject + verb.
- Negative/restrictive adverbs: Never (before) had I met…; Rarely/Seldom have I seen…; Little did she realise…
- Time: Hardly/Barely/Scarcely had we arrived WHEN…; No sooner had she left THAN…
- No/not phrases: Under no circumstances should you…; At no time has she…; In no way am I…; On no account/condition are you to…; Not only does he sing, but he also…
- Only/Not until (inversion in the MAIN clause): Only after she took the photo did she see…; Not until we got home did we see…
- Conditionals without "if": Should you have any questions…; Were we to visit you…; Had you told me earlier, I would have…
- So/such: So stunning was the bride that…; Such was the pain that…  Place: On the table was all the treasure…
- Typical errors: after do/does/did the verb is in the base form (Little did he know, NOT knew); in "Not only… but also" and "Only after…" invert only the clause that needs it.
- Inversion replaces "if": "If the gym hadn't put up…" and "Had the gym not put up…" are both correct, but never mix them ("If the gym hadn't I put up" is wrong). The subject of the inverted clause is the subject of the original clause.`;

export const TAGS = ['inversion', 'passive', 'reported speech', 'conditional', 'modal', 'comparison', 'phrasal verb', 'idiom', 'collocation', 'gerund/infinitive', 'cleft sentence', 'word form', 'tense'];

function clean(text) {
    return String(text || '').toLowerCase()
        .replace(/[’‘`]/g, "'")
        .replace(/[^a-z0-9'\s-]/g, ' ')
        .replace(/\s+/g, ' ').trim();
}

// 's is a contraction only after these words (it's = it is); after a name it is a possessive (Sarah's = 1 word)
const S_CONTRACTS = new Set(['it', 'he', 'she', 'that', 'there', 'what', 'who', 'here', 'where', 'how', 'let', 'when', 'why', 'this', 'everyone', 'nobody', 'somebody', 'someone', 'everything', 'nothing', 'something']);

/** Words as Cambridge counts them: contractions are two words (don't = do not), possessives are one. */
export function countWords(answer) {
    return clean(answer).split(' ').filter(Boolean).reduce((n, tok) => {
        if (/^[a-z]+n't$/.test(tok) || /^[a-z]+'(re|ve|ll|d|m)$/.test(tok)) return n + 2;
        const s = tok.match(/^([a-z]+)'s$/);
        if (s) return n + (S_CONTRACTS.has(s[1]) ? 2 : 1);
        return n + 1;
    }, 0);
}

/** Is the key word present, unchanged (as a whole word)? */
export function hasKeyWord(answer, key) {
    const k = clean(key);
    return !!k && clean(answer).split(' ').some(tok => tok === k);
}

/** Same answer, ignoring case, punctuation and contracted vs full forms. */
export function sameAnswer(a, b) {
    const n = x => clean(x)
        .replace(/\bcan't\b/g, 'can not').replace(/\bcannot\b/g, 'can not').replace(/\bwon't\b/g, 'will not').replace(/\bshan't\b/g, 'shall not')
        .replace(/([a-z]+)n't\b/g, '$1 not')
        .replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will').replace(/'m\b/g, ' am')
        .replace(/\s+/g, ' ').trim();
    return n(a) === n(b);
}

export function acceptedAnswers(d) {
    return [d.answer, ...(d.alternatives || [])].filter(Boolean);
}

// ---------------------------------------------------------------------------
// New questions written by the AI, modelled on real items and checked strictly

function exampleBlock(examples) {
    return examples.map((d, i) => `Example ${i + 1}:
${d.first}
${String(d.key).toUpperCase()}
${d.before} ______ ${d.after}
Answer: ${d.answer}${(d.alternatives || []).length ? ` (also: ${d.alternatives.slice(0, 3).join(' / ')})` : ''}`).join('\n\n');
}

export function generatePrompt(examples, focusTag, avoidKeys = []) {
    return `You are a Cambridge English item writer for C1 Advanced, Reading and Use of English Part 4 (key word transformation). Write ONE new item exactly in the official style, as rigorous as these real-style items:

${exampleBlock(examples)}

OFFICIAL RULES (all must hold):
- First sentence: complete, natural, C1 level.
- KEY WORD: one word in capitals; it must NOT appear in the first sentence, and the candidate must use it unchanged.
- Second sentence: has a SIMILAR MEANING to the first and keeps ALL its information (nothing added, nothing lost). Text before + gap + text after must form one correct sentence.
- The gap takes BETWEEN THREE AND SIX words including the key word (contractions count as two words).
- The item tests TWO things at once: a grammatical change (e.g. inversion, passive, reported speech, conditional, modal, comparison, cleft sentence, gerund/infinitive) AND a lexical chunk (phrasal verb, idiom, collocation, dependent preposition). The answer splits into TWO parts worth one mark each.
- There must be ONE clear answer (list only true variants in "alternatives").
- The words just before and after the gap must not be repeated inside the answer.
${focusTag ? `- Focus this item on: ${focusTag}.\n` : ''}${focusTag === 'inversion' ? `\n${INVERSION_GUIDE}\n` : ''}${avoidKeys.length ? `- Do not use these key words: ${avoidKeys.join(', ')}.\n` : ''}
HOW TO WORK:
1. Choose the fixed expression, phrasal verb, idiom or pattern you want to test, and take the KEY WORD from it (a meaningful word such as ACCOUNT, NOTICE, SUCCESSION, LOOKED; never a word like THAN, THAT, OF).
2. Write the complete second sentence with that expression.
3. Write the first sentence: the same idea in ordinary words, WITHOUT the key word and without that expression.
4. "answer" = 3–6 consecutive words of the second sentence that contain the key word. At least two of the other words must be absent from the first sentence. Someone who does not know the expression must not be able to guess it.
5. Read the second sentence aloud: it must be complete, natural and with nothing repeated.

Reply ONLY with JSON ("second" is the WHOLE sentence, with the answer in it, no gap):
{"first": "...", "key": "WORD", "second": "...", "answer": "...", "alternatives": ["..."], "parts": ["part 1", "part 2"], "explanation": "the expression and the grammar tested, in one short sentence", "tags": ["one or two of: ${TAGS.join(', ')}"]}`;
}

/** Code checks on any item (generated or imported). Returns an error string, or null when it is valid. */
export function checkItem(d) {
    if (!d || !d.first || !d.key || !d.answer) return 'incomplete item';
    const key = String(d.key).trim();
    if (!/^[A-Za-z]+$/.test(key)) return 'the key word must be one plain word';
    if (clean(d.first).split(' ').includes(clean(key))) return 'the key word appears in the first sentence';
    const before = String(d.before || '').trim(), after = String(d.after || '').trim();
    if (!before && !after) return 'no second sentence around the gap';
    for (const a of acceptedAnswers(d)) {
        if (!hasKeyWord(a, key)) return `answer "${a}" lacks the key word`;
        const n = countWords(a);
        if (n < 3 || n > 6) return `answer "${a}" has ${n} words`;
    }
    // the gap must not repeat its neighbours (e.g. "... the expiry date is checked | is checked")
    const aw = clean(d.answer).split(' '), bw = clean(before).split(' ').filter(Boolean), fw = clean(after).split(' ').filter(Boolean);
    if (fw.length && aw[aw.length - 1] === fw[0]) return 'the answer repeats the word after the gap';
    if (bw.length && aw[0] === bw[bw.length - 1]) return 'the answer repeats the word before the gap';
    // V17.29: nor whole phrases ("than the previous one | the previous one")
    const full = [...bw, ...aw, ...fw];
    for (let n = 2; n <= 6; n++) for (let i = 0; i + 2 * n <= full.length; i++)
        if (full.slice(i, i + n).join(' ') === full.slice(i + n, i + 2 * n).join(' ')) return `the completed sentence says "${full.slice(i, i + n).join(' ')}" twice in a row`;
    return null;
}

/** 🆕 V17.29: extra demands for AI questions, measured on the 167 real ones (about 9 in 10 of those pass). */
export function checkStrict(d) {
    const first = clean(d.first).split(' '), aw = clean(d.answer).split(' '), key = clean(d.key);
    const fresh = aw.filter(w => w !== key && !first.includes(w));
    if (fresh.length < 2) return `the answer "${d.answer}" is almost all copied from the first sentence: apart from the key word it needs at least two words that are not there`;
    const text = ` ${first.join(' ')} `;
    for (let i = 0; i + 3 <= aw.length; i++) if (text.includes(` ${aw.slice(i, i + 3).join(' ')} `)) return `the answer copies "${aw.slice(i, i + 3).join(' ')}" from the first sentence`;
    if (countWords(d.answer) > 3 && ['than', 'that', 'the', 'and', 'of', 'to', 'is', 'was', 'a'].includes(key)) return `"${d.key}" gives nothing to work with as a key word`;
    return null;
}
/** The whole second sentence, as a reader sees it. */
export const completed = d => d.second ? String(d.second) : `${d.before || ''} ${d.answer} ${d.after || ''}`.replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();

export function solvePrompt(d, careful = false) {
    return `Solve this Cambridge C1 Advanced key word transformation. Use between three and six words, including the word given, which you must not change.${careful ? '\nWork it out carefully: the second sentence must keep exactly the meaning and tense of the first. Contractions count as two words.' : ''}

${d.first}
${String(d.key).toUpperCase()}
${d.before} ______ ${d.after}

Reply ONLY with JSON: {"answer": "the words that fill the gap"}`;
}

export function reviewPrompt(d, solved) {
    return `You are a senior Cambridge English editor checking a C1 Advanced Part 4 (key word transformation) item before it is used. Be strict, as in the real exam.

${d.first}
${String(d.key).toUpperCase()}
${d.before} ______ ${d.after}
Intended answer: ${d.answer}${(d.alternatives || []).length ? ` (also: ${d.alternatives.join(' / ')})` : ''}
The second sentence, completed: "${completed(d)}"
An independent solver wrote: "${solved || '—'}"

Check, like an examiner would (compare both sentences, cross out what is repeated, identify the word type of the key word and the tenses):
1. Do both sentences mean the same, with NO information lost or added?
2. Is the completed second sentence fully grammatical and natural?
3. Is there one clear answer? (If the solver's answer is also correct, it must be in the accepted answers.)
4. Does it test TWO things (a grammatical change AND a lexical chunk), at real C1 level? REJECT items that test only one thing, or that are B2 level or easier (e.g. a plain "although → despite + -ing" change).
5. Is every accepted answer 3–6 words including the key word, with the key word unchanged?
6. If it uses inversion, is it exactly right?
${INVERSION_GUIDE}

Also give the correct tags: what the item really tests, one or two of: ${TAGS.join(', ')}.

Reply ONLY with JSON: {"ok": true|false, "problems": ["..."], "add_alternatives": ["other correct answers to accept, if any"], "tags": ["..."]}`;
}

/** 🆕 V17.24: last, adversarial check — a second examiner looks only for reasons to reject the item. */
export function verifyPrompt(d, examples = []) {
    return `You are a Cambridge Assessment English item reviewer. This C1 Advanced Reading and Use of English Part 4 item will be used to prepare a real candidate, so a faulty item is worse than no item. Look ONLY for reasons to reject it.

${d.first}
${String(d.key).toUpperCase()}
${d.before} ______ ${d.after}
Accepted answers: ${acceptedAnswers(d).join(' / ')}
The second sentence, completed: "${completed(d)}"

${examples.length ? `These are real items. The new one must be as good as they are:\n\n${exampleBlock(examples)}\n\n` : ''}Reject it if ANY of these is true:
- the second sentence changes the facts: a different time, certainty, person or detail, or information lost or added (the official rubric asks for a SIMILAR meaning, so a change of emphasis or formality, as with inversion or cleft sentences, is normal and is NOT a reason to reject);
- any part of either sentence is unnatural, ungrammatical or not standard British English;
- there is another correct answer of 3–6 words that is not in the accepted answers;
- an accepted answer is wrong, or the key word is changed;
- it is not the kind of transformation Cambridge uses at C1 (a typical item changes the structure AND needs a fixed expression, phrasal verb, collocation or grammar pattern);
- the gap could be completed by copying words from the first sentence with little change.

Reject only for a definite fault that you can name, not for a matter of taste. In each reason quote the exact words at fault (or the exact missing answer).
First read the completed sentence word by word, then name the expression the item tests, then decide. "quality": 5 = could be printed in a real paper, 4 = good, 3 = weak or too easy, 1–2 = bad.
Reply ONLY with JSON: {"completed_sentence_is_correct": true|false, "expression_tested": "...", "quality": 1-5, "reasons": ["faults, if any"], "ok": true|false}`;
}

/** 🆕 V17.27: a faulty draft is corrected with the reviewers' notes instead of being thrown away. */
export function repairPrompt(d, problems) {
    return `You are a Cambridge English item writer. Reviewers found faults in your draft for C1 Advanced Reading and Use of English Part 4 (key word transformation). Correct the draft so that every fault disappears. Change as little as possible, but rewrite a sentence, or change the key word, if that is what it takes.

${JSON.stringify({ first: d.first, key: d.key, second: completed(d), answer: d.answer, alternatives: d.alternatives || [] })}

FAULTS:
${problems.map(x => `- ${x}`).join('\n')}

If a fault says that another answer is possible: add it to "alternatives" if it is truly correct; if it is not, reword the second sentence so that it is clearly excluded.
RULES: the key word is one word, unchanged in the answer and absent from the first sentence. Every answer has 3–6 words including the key word (contractions count as two). The words next to the gap are not repeated in the answer. Both sentences have a similar meaning, with no information lost or added. The item tests a grammatical change AND a lexical chunk, at C1 level. Natural British English.

At least two words of the answer, apart from the key word, must be absent from the first sentence. If the idea itself is weak, replace it with a better one.

Reply ONLY with JSON ("second" is the WHOLE sentence, with the answer in it, no gap):
{"first": "...", "key": "WORD", "second": "...", "answer": "...", "alternatives": ["..."], "parts": ["part 1", "part 2"], "explanation": "the expression and the grammar tested, in one short sentence", "tags": ["one or two of: ${TAGS.join(', ')}"]}`;
}

const validAnswer = (a, key) => !!a && hasKeyWord(a, key) && countWords(a) >= 3 && countWords(a) <= 6;
function tidyDraft(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const d = { ...raw, key: String(raw.key || '').normalize('NFKC').replace(/[^A-Za-z]/g, '').toUpperCase() };
    // V17.29: the AI writes the whole sentence and the code cuts the gap, so nothing can be left over or repeated
    if (raw.second) {
        const sec = String(raw.second).replace(/\s+/g, ' ').trim(), ans = String(raw.answer || '').trim();
        const k = ans ? sec.toLowerCase().indexOf(ans.toLowerCase()) : -1;
        if (k < 0) return { ...d, answer: '', cut: 'the answer is not inside the second sentence, word for word' };
        d.before = sec.slice(0, k).trim(); d.answer = sec.slice(k, k + ans.length); d.after = sec.slice(k + ans.length).trim();
        delete d.second;
    }
    // an invalid extra answer is dropped; it is no reason to lose the whole question
    d.alternatives = (Array.isArray(raw.alternatives) ? raw.alternatives : []).map(String).filter(a => validAnswer(a, d.key) && !sameAnswer(a, d.answer));
    return d;
}

/** Every check, in order. { ok, tags } or { ok: false, stage, problems }. */
export async function examineItem(d, ask, status = () => {}, examples = []) {
    const bad = d.cut || checkItem(d) || checkStrict(d);
    if (bad) return { ok: false, stage: 'rules', problems: [bad] };
    status('Checking it has one clear answer…');
    const solved = String(((await ask(solvePrompt(d, true))) || {}).answer || '');
    const rev = await ask(reviewPrompt(d, solved)) || {};
    const extra = (Array.isArray(rev.add_alternatives) ? rev.add_alternatives : []).map(String).filter(a => validAnswer(a, d.key));
    if (rev.ok !== true) return { ok: false, stage: 'editor', problems: [...(rev.problems || []).map(String), ...extra.map(a => `"${a}" may also be a correct answer`)] };
    extra.forEach(a => { if (!acceptedAnswers(d).some(x => sameAnswer(x, a))) d.alternatives.push(a); });
    const missed = [solved].filter(a => !a || !acceptedAnswers(d).some(x => sameAnswer(x, a)));
    if (missed.length) return { ok: false, stage: 'more than one answer', problems: missed.map(a => a ? `A strong candidate answered "${a}", which is not an accepted answer` : 'A strong candidate could not answer it') };
    status('Final check by a second examiner…');
    const ver = await ask(verifyPrompt(d, examples)) || {};
    if (ver.ok !== true || ver.completed_sentence_is_correct === false || !(Number(ver.quality) >= 4))
        return { ok: false, stage: 'final examiner', problems: (ver.reasons || []).map(String).concat(Number(ver.quality) < 4 ? [`Quality ${ver.quality}/5: weaker or easier than a real exam question`] : []) };
    return { ok: true, tags: (Array.isArray(rev.tags) && rev.tags.length ? rev.tags : d.tags || []).filter(t => TAGS.includes(t)).slice(0, 2) };
}

/** Write one question: up to `drafts` ideas, each corrected up to `repairs` times. A corrected draft passes ALL the checks again. */
export async function createItem({ ask, examples, focus, avoid = [], existing = [], status = () => {}, onReject = () => {}, alive = () => true, drafts = 3, repairs = 2 }) {
    let failures = 0;
    for (let n = 0; n < drafts; n++) {
        let d = null, problems = null;
        for (let r = 0; r <= repairs; r++) {
            if (!alive()) return null;
            try {
                status(r ? `Correcting it with the reviewers' notes (${r}/${repairs})…` : n ? `Trying a new idea (${n + 1}/${drafts})…` : 'Writing a question…');
                d = tidyDraft(await ask(r ? repairPrompt(d, problems) : generatePrompt(examples(), focus(), avoid)));
                if (!d) { onReject('rules', ['incomplete item']); break; }
                if (d.key && d.first && nearDuplicate(d, existing)) { onReject('too close to one you have', []); break; }
                const res = await examineItem(d, ask, status, examples().slice(0, 3));
                if (res.ok) return { d, tags: res.tags };
                problems = res.problems.length ? res.problems : [`rejected by: ${res.stage}`];
                onReject(res.stage, problems, d);
            } catch (e) {
                onReject('AI not answering', [String((e && e.message) || e)]);
                if (++failures >= 2) return null; // the AI is down or out of quota: don't keep waiting
                break;
            }
        }
    }
    return null;
}

/** Too close to a question already in the bank? (same key word and most of the first sentence) */
export function nearDuplicate(d, rows) {
    const w = s => new Set(clean(s).split(' ').filter(x => x.length > 2));
    const a = w(d.first);
    return rows.some(r => {
        const e = r.data || {};
        if (String(e.key || '').toUpperCase() !== String(d.key).toUpperCase()) return false;
        const b = w(e.first); let n = 0; a.forEach(x => b.has(x) && n++);
        return n / Math.max(1, Math.min(a.size, b.size)) >= 0.6;
    });
}

// ---------------------------------------------------------------------------
// Marking

/** Marking rules that need no AI. Returns a result, or null when the AI must judge. */
export function markByRules(d, answer) {
    const a = String(answer || '').trim();
    if (!a) return { marks: 0, parts: [], note: 'No answer: 0 marks.' };
    if (!hasKeyWord(a, d.key)) return { marks: 0, parts: [], note: `The key word ${String(d.key).toUpperCase()} isn't in your answer, or it was changed. In the exam that scores 0.` };
    const n = countWords(a);
    if (n > 6) return { marks: 0, parts: [], note: `That's ${n} words (contractions count as two). More than six words scores 0.` };
    if (n < 3) return { marks: 0, parts: [], note: `That's ${n} word${n === 1 ? '' : 's'}. You need between three and six.` };
    if (acceptedAnswers(d).some(x => sameAnswer(x, a))) {
        return { marks: 2, parts: [], note: 'Exactly right: it matches the answer key.' };
    }
    return null;
}

export function markPrompt(d, answer) {
    return `You are a Cambridge C1 Advanced examiner marking Reading and Use of English Part 4, with the official mark scheme rules.

ITEM:
${d.first}
${String(d.key).toUpperCase()}
${d.before} ______ ${d.after}

ANSWER KEY: "${d.answer}"${(d.alternatives || []).length ? `; also accepted: ${d.alternatives.map(x => `"${x}"`).join(', ')}` : ''}${d.key_answer ? ` (key as printed: ${d.key_answer})` : ''}
${Array.isArray(d.parts) && d.parts.length === 2 ? `Mark scheme parts: "${d.parts[0]}" (1 mark) + "${d.parts[1]}" (1 mark).` : 'Split the key into the TWO parts a Cambridge mark scheme would use (1 mark each).'}

CANDIDATE'S ANSWER: "${answer}"

${INVERSION_GUIDE}

Official rules: 1 mark for each part that is right. Spelling must be correct. The completed sentence must be grammatical and keep the meaning of the first sentence. Accept answers outside the key ONLY if they are fully correct and natural. Be as strict as Cambridge.

For each part: "part" = the EXACT words of the answer key for that part (copied, not described); "yours" = the words of the candidate's answer that correspond to it ("" if missing); "note" = why it is right or wrong.

Reply ONLY with JSON: {"marks": 0|1|2, "parts": [{"part": "exact words of part 1 of the key", "yours": "...", "ok": true|false, "note": "max 15 words"}, {"part": "exact words of part 2 of the key", "yours": "...", "ok": true|false, "note": "max 15 words"}], "note": "one short sentence for the candidate"}`;
}

/** V17.06: the two halves of the key, when the item doesn't store them (plain split of the words). */
export function keyHalves(d) {
    if (Array.isArray(d.parts) && d.parts.length === 2 && d.parts.every(Boolean)) return d.parts;
    const w = String(d.answer || '').split(/\s+/).filter(Boolean);
    const cut = Math.ceil(w.length / 2);
    return [w.slice(0, cut).join(' '), w.slice(cut).join(' ')];
}

export function cleanMark(raw, d) {
    const marks = Number(raw && raw.marks);
    if (![0, 1, 2].includes(marks)) return null;
    const keyText = d ? clean(acceptedAnswers(d).join(' | ')) : '';
    const halves = d ? keyHalves(d) : ['', ''];
    let parts = Array.isArray(raw.parts) ? raw.parts.slice(0, 2).map((p, i) => {
        let part = String(p.part || '').trim();
        // V17.06: a part must be words of the key, not a description of it
        if (d && (!part || !keyText.includes(clean(part)))) part = halves[i] || part;
        return { part, yours: String(p.yours || '').trim(), ok: !!p.ok, note: String(p.note || '') };
    }) : [];
    // the marks must agree with the parts
    if (parts.length === 2 && (marks === 0 || marks === 2)) parts = parts.map(p => ({ ...p, ok: marks === 2 }));
    return { marks, parts, note: String(raw.note || '') };
}

// ---------------------------------------------------------------------------
// Spaced review of the questions themselves

const DAY = 86400000;
/** New memory of an item after a result (0, 1 or 2 marks). */
export function itemAfterResult(row, marks, now = Date.now()) {
    const s = Number(row.stability) || 0;
    let next;
    if (marks >= 2) next = s ? Math.min(180, s * 2.5) : 4;
    else if (marks === 1) next = Math.max(1, s ? s * 1.2 : 2);
    else next = 1;
    return {
        stability: Math.round(next * 10) / 10,
        due: new Date(now + next * DAY).toISOString(),
        lapses: (row.lapses || 0) + (marks === 0 && s ? 1 : 0),
        attempts: (row.attempts || 0) + 1,
        best_marks: Math.max(row.best_marks ?? 0, marks),
        last_marks: marks,
        last_practised: new Date(now).toISOString()
    };
}
export function whenText(iso) {
    if (!iso) return '';
    const days = Math.round((new Date(iso).getTime() - Date.now()) / DAY);
    return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}
