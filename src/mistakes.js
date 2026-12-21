// 🆕 V17.07: 🩹 My mistakes — what the learner gets wrong (❌) or says unnaturally (💡) when using their own English.
// Only from the vocabulary exercises (My Sentence, Writing, Translation, Talk) — Cambridge practice is kept apart.

export const MISTAKES_SQL = `-- English Booster V17.07 — My mistakes (run once in Supabase → SQL Editor)
CREATE TABLE IF NOT EXISTS mistakes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL DEFAULT 'error',      -- 'error' (❌ wrong) or 'natural' (💡 correct but not natural)
  category text,                           -- grammar, preposition, collocation, word form, word choice, spelling, register, structure
  pattern text NOT NULL,                   -- short rule, e.g. 'depend on', 'regret + -ing'
  pattern_key text NOT NULL,               -- normalised pattern, to count repeats
  wrong text,                              -- what was written/said
  correct text,                            -- how it should be
  explanation text,
  sentence text,                           -- the sentence where it happened
  context text,                            -- the exercise prompt it answered (Spanish sentence, question…)
  exercise text,                           -- my_sentence, writing, translation, talk
  word_id text,                            -- the vocabulary word being practised, if any (uuid)
  count integer NOT NULL DEFAULT 1,        -- times it has happened
  stability real, due timestamptz, lapses integer NOT NULL DEFAULT 0, attempts integer NOT NULL DEFAULT 0,
  mastered_at timestamptz,
  last_seen timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS context text;
CREATE INDEX IF NOT EXISTS mistakes_pattern_key ON mistakes (pattern_key);
ALTER TABLE mistakes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mistakes app access" ON mistakes;
CREATE POLICY "mistakes app access" ON mistakes FOR ALL USING (true) WITH CHECK (true);`;

// V17.11: one line for tables created before (adds the exercise prompt to each mistake)
export const CONTEXT_SQL = `ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS context text;`;

export const CATEGORIES = ['grammar', 'preposition', 'collocation', 'word form', 'word choice', 'spelling', 'register', 'structure'];
export const EXERCISE_LABEL = { my_sentence: '💬 My Sentence', writing: '✍️ Writing', translation: '🌐 Translation', talk: '🗣️ Talk to me' };

export function patternKey(p) {
    return String(p || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9'+\s-]/g, ' ').replace(/\s+/g, ' ').trim();
}

const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9'\s]/g, ' ').replace(/\s+/g, ' ').trim();

function editDistance(a, b) {
    if (Math.abs(a.length - b.length) > 3) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
}

// 🆕 V17.20: priority 3 = critical, 2 = important, 1 = minor (set by the AI, the learner can change it)
export const PRIORITY_SQL = `ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS priority smallint;`;
export const PRIORITIES = { 3: ['🔴', 'Critical'], 2: ['🟠', 'Important'], 1: ['⚪', 'Minor'] };
export function defaultPriority(it) {
    if (it.kind === 'natural' || it.category === 'spelling') return 1;
    return ['grammar', 'word choice', 'word form'].includes(it.category) ? 3 : 2;
}

/** The learner's sentence (or turn) that holds the mistake: one line of the text, or the text itself. */
export function sentenceOf(text, wrong, aiSentence) {
    const t = String(text || '');
    const ok = s => s && t.toLowerCase().includes(String(s).toLowerCase().trim());
    const pieces = t.split(/\n+|(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
    const w = String(wrong || '').toLowerCase();
    const hit = pieces.find(x => x.toLowerCase().includes(w));
    if (aiSentence && ok(aiSentence) && String(aiSentence).toLowerCase().includes(w) && String(aiSentence).length <= 300) return String(aiSentence).trim();
    return hit || t;
}

/** 🆕 V17.21: Talk = pairs of { q: the tutor's question, a: the learner's answer } */
export function dialogueText(turns) {
    return turns.map((t, i) => `[${i + 1}] TUTOR: ${String(t.q || '(start)').slice(0, 400)}\n[${i + 1}] LEARNER: ${t.a}`).join('\n');
}
/** Put each item on its own turn: the sentence comes from that answer, the context is the tutor's question. */
export function assignTurns(items, turns, rawItems = []) {
    return items.map(it => {
        const raw = rawItems.find(r => String(r.wrong || '').trim() === it.wrong) || {};
        let k = Number(raw.turn) - 1;
        const has = i => i >= 0 && i < turns.length && String(turns[i].a).toLowerCase().includes(it.wrong.toLowerCase());
        if (!has(k)) k = turns.findIndex((_, i) => has(i));
        if (k < 0) return it;
        return { ...it, sentence: sentenceOf(turns[k].a, it.wrong, raw.sentence), context: turns[k].q ? `Tutor: ${String(turns[k].q).slice(0, 600)}` : it.context };
    });
}

export function extractPrompt({ text, context, exercise, target, voice, dialogue }) {
    return `You are an experienced C1 English teacher reviewing what a Spanish-speaking learner wrote or said.
${context ? `CONTEXT (what they were answering or translating): "${context}"\n` : ''}${target ? `Target expression they were practising: "${target}"\n` : ''}${dialogue ? `CONVERSATION (numbered turns; judge ONLY the LEARNER lines — the TUTOR lines are just context):\n${dialogue}\n` : `LEARNER'S ENGLISH: "${text}"\n`}
List only LANGUAGE problems worth learning from, of TWO kinds:
- "error": a careful Cambridge examiner would mark it WRONG (grammar, preposition, collocation, word form, word choice, spelling).
- "natural": it is grammatically correct, but a native speaker would CLEARLY and almost always say it differently (e.g. "less fast" → "slower", "make a photo" → "take a photo", a structure translated from Spanish). A simple but correct word is NOT a problem: "helps visitors (to) move" is fine English and must NOT be listed. Do not list mere alternatives or "more formal" versions.

STRICT RULES:
- Do NOT list problems of meaning, logic or content (saying something odd or untrue is not a language mistake).
- Do NOT judge whether the target expression${target ? ` "${target}"` : ''} was used with the right MEANING — that is assessed separately. You MAY list a grammar/spelling slip in its form (e.g. missing -s).
- "wrong" and "correct" are the MINIMAL words that change (max 5 words each), never a whole sentence rewrite.
- "pattern" must be a GENERAL rule that applies to other sentences too, not about this sentence: "3rd person singular -s", "comparative of short adjectives: slower, not less fast", "depend on", "regret + -ing", "take a photo".
- Classify honestly: "less fast" is not a grammar error, it is "natural" (unnatural comparative).

Ignore completely: capital letters, final punctuation, missing accents, British/American variants, and anything in the CONTEXT.${voice ? `
This text is a SPEECH TRANSCRIPTION: never list spelling, punctuation or wrongly transcribed words (e.g. "tide to" for "tied to") — the learner spoke, they didn't write. Only grammar, vocabulary, collocations and structures count.` : ''}
Each line of the text is a separate turn: "sentence" must be the learner's sentence that contains the problem, copied EXACTLY (max 40 words).${dialogue ? ' "turn" = the number of the LEARNER line where it is.' : ''}
"priority": 3 = critical (a basic error a C1 examiner penalises heavily or that changes/blocks the meaning: tense, agreement, word order, wrong word, false friend), 2 = important (prepositions, collocations, structures, word form), 1 = minor (spelling slips and "natural" items).
For each problem, say if it is SYSTEMATIC (shows a rule or usage the learner doesn't master) or a SLIP (an obvious typing mistake, a missing or repeated letter/word that the learner clearly knows).
Give a short reusable "pattern" that names the rule, e.g. "depend on", "regret + -ing", "take a photo", "Little + did + base form", "explain something to someone".

Reply ONLY with JSON:
{"items": [{"kind": "error|natural", "category": "${CATEGORIES.join('|')}", "wrong": "exact words from the learner", "correct": "the corrected words", "pattern": "short rule", "explanation": "max 20 words, for the learner", "sentence": "the learner's sentence that contains it", ${dialogue ? '"turn": <number>, ' : ''}"priority": 1|2|3, "systematic": true|false, "clear": true|false}]}
"clear" = false if you are not sure it is really a problem. Use an empty list if there is nothing worth learning.`;
}

/**
 * Code filter on the AI list. Returns { candidates, slips }.
 * candidates get `checked` = saved by default (clear systematic errors only; 💡 are always the learner's call).
 */
/** True when the mistake is about one of the target words/expressions (target may be a comma list). */
export function touchesTarget(nw, nc, target) {
    const words = s => s.split(' ').filter(x => x.length > 2);
    for (const t of String(target || '').split(/[,;\n]/)) {
        const nt = norm(t);
        if (!nt) continue;
        if (nw.includes(nt) || nt.includes(nw) || nc.includes(nt)) return true;
        const tw = words(nt);
        if (tw.length && tw.every(x => nw.includes(x) || nc.includes(x))) return true;
        // a misspelt target word ("watreway" for "waterway")
        if (nw.split(' ').some(w => tw.some(x => x.length > 3 && editDistance(w, x) <= 2))) return true;
    }
    return false;
}

export function filterItems(raw, text, target = '', voice = false) {
    const list = Array.isArray(raw && raw.items) ? raw.items : [];
    const t = ' ' + norm(text) + ' ';
    const candidates = [], slips = [];
    const seen = new Set();
    for (const it of list) {
        const kind = it.kind === 'natural' ? 'natural' : 'error';
        const wrong = String(it.wrong || '').trim(), correct = String(it.correct || '').trim();
        const pattern = String(it.pattern || '').trim() || correct;
        if (!wrong || !correct || !pattern) continue;
        const nw = norm(wrong), nc = norm(correct);
        if (nw === nc) continue;                                   // only case / punctuation / accents
        if (!t.includes(' ' + nw + ' ') && !t.includes(nw)) continue; // the AI quoted something the learner didn't write
        if (nw.split(' ').length > 6 || nc.split(' ').length > 8) continue;   // V17.10: a sentence rewrite is not a learnable mistake
        const key = kind + '|' + patternKey(pattern);
        if (seen.has(key)) continue; seen.add(key);
        // V17.22: anything about the target words themselves (spelling, form, meaning, use) is judged by the exercise
        // and goes to My vocabulary's review, never to My mistakes
        if (touchesTarget(nw, nc, target)) continue;
        const category = CATEGORIES.includes(it.category) ? it.category : (kind === 'natural' ? 'word choice' : 'grammar');
        if (voice && category === 'spelling') continue;          // V17.20: speech transcription errors aren't the learner's
        const pr = Number(it.priority);
        const item = {
            kind, category, wrong, correct, pattern, explanation: String(it.explanation || '').trim(), clear: it.clear !== false,
            sentence: sentenceOf(text, wrong, it.sentence),
            priority: [1, 2, 3].includes(pr) ? (kind === 'natural' ? 1 : pr) : defaultPriority({ kind, category })
        };
        // a one-word spelling difference of 1–2 letters is a typo, not something to study (unless it repeats — see save)
        const oneWord = !/\s/.test(nw) && !/\s/.test(nc);
        const typo = oneWord && editDistance(nw, nc) <= 2 && (item.category === 'spelling' || it.systematic === false);
        if (typo || it.systematic === false) { slips.push({ ...item, typo }); continue; }
        candidates.push({ ...item, checked: kind === 'error' && item.clear });
    }
    return { candidates, slips };
}

/** Save the chosen items: a pattern already in the list counts once more instead of making a new row. */
export async function saveMistakes(supabase, items, { sentence, exercise, context, withContext, withPriority }) {
    let added = 0, repeated = 0;
    const undo = []; // V17.11: what to reverse if the learner presses Undo
        for (const it of items) {
        const c = it.context || context; // V17.21: Talk items carry their own tutor question
        const ctx = withContext && c ? { context: String(c).slice(0, 1000) } : {};
        const pk = patternKey(it.pattern);
        const { data: existing } = await supabase.from('mistakes').select('id, count, mastered_at').eq('pattern_key', pk).eq('kind', it.kind).is('deleted_at', null).limit(1);
        if (existing && existing.length) {
            const r = existing[0];
            // happening again: comes back for review now, and is no longer "mastered"
            undo.push({ id: r.id, prev: { count: r.count || 1, mastered_at: r.mastered_at } });
            await supabase.from('mistakes').update({ count: (r.count || 1) + 1, last_seen: new Date().toISOString(), wrong: it.wrong, correct: it.correct, sentence: it.sentence || sentence, exercise, ...(withPriority && it.priority ? { priority: it.priority } : {}), ...ctx, due: new Date().toISOString(), mastered_at: null, stability: null }).eq('id', r.id); // V17.08: made again → starts over
            repeated++;
        } else {
            const { data: ins, error } = await supabase.from('mistakes').insert({
                kind: it.kind, category: it.category, pattern: it.pattern, pattern_key: pk, wrong: it.wrong, correct: it.correct,
                explanation: it.explanation, sentence: it.sentence || sentence, exercise, ...ctx, ...(withPriority && it.priority ? { priority: it.priority } : {}), due: new Date().toISOString() // V17.10: no word_id (the word ids are UUIDs; the first table had a number column)
            }).select('id').single();
            if (error) throw error;
            if (ins) undo.push({ id: ins.id, added: true });
            added++;
        }
    }
    return { added, repeated, undo };
}

/** V17.11: reverse an automatic save. */
export async function undoSave(supabase, undo) {
    for (const u of undo || []) {
        if (u.added) await supabase.from('mistakes').update({ deleted_at: new Date().toISOString() }).eq('id', u.id);
        else await supabase.from('mistakes').update(u.prev).eq('id', u.id);
    }
}

/** How many times each pattern is already in the list (to show "already in your list ×3"). */
export async function knownCounts(supabase, items) {
    const keys = [...new Set(items.map(i => patternKey(i.pattern)))];
    if (!keys.length) return {};
    const { data } = await supabase.from('mistakes').select('pattern_key, kind, count').in('pattern_key', keys).is('deleted_at', null);
    const out = {};
    for (const r of data || []) out[r.kind + '|' + r.pattern_key] = r.count;
    return out;
}

// ---------------------------------------------------------------------------
// 🆕 V17.08: 🩹 Fix it — practising the saved mistakes with spaced review

const DAY = 86400000;
export const MASTERED_DAYS = 15; // three right answers in a row on different days: 3 → 7 → 15+

/** Which format for this item: 'own' (fix the sentence you wrote) or 'new' (use the pattern in a new answer). */
export function fixFormat(row) {
    // 🆕 V17.19: first time (and every other review) fix your own sentence; in between, fill a gap in a new sentence
    if (!row.sentence) return 'gap';
    return (row.attempts || 0) % 2 === 0 ? 'own' : 'gap';
}

const normFix = s => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim();
const hasPhrase = (text, phrase) => { const p = normFix(phrase); return !!p && (' ' + normFix(text) + ' ').includes(' ' + p + ' '); };

/** Long sentences (Talk, Writing): only the part around the mistake is edited. */
export function fixSnippet(sentence, wrong, maxWords = 9) {
    const s = String(sentence || '');
    if (s.length <= 140 || !wrong) return { pre: '', text: s, post: '' };
    // V17.21: never cross into other sentences — first keep only the sentence that has the mistake
    const parts = s.split(/(?<=[.!?])\s+/);
    if (parts.length > 1) {
        const k = parts.findIndex(x => x.toLowerCase().includes(String(wrong).toLowerCase()));
        if (k >= 0) {
            const inner = fixSnippet(parts[k], wrong, maxWords);
            return { pre: [parts.slice(0, k).join(' '), inner.pre].filter(Boolean).join(' '), text: inner.text, post: [inner.post, parts.slice(k + 1).join(' ')].filter(Boolean).join(' ') };
        }
    }
    const i = s.toLowerCase().indexOf(String(wrong).toLowerCase());
    if (i < 0) return { pre: '', text: s, post: '' };
    const before = s.slice(0, i).split(' '), after = s.slice(i + wrong.length).split(' ');
    const keepB = before.slice(-maxWords), keepA = after.slice(0, maxWords + 1);
    const pre = before.slice(0, before.length - keepB.length).join(' '), post = after.slice(keepA.length).join(' ');
    return { pre, text: keepB.join(' ') + s.slice(i, i + wrong.length) + keepA.join(' '), post };
}

/** Code check before asking the AI: true = fixed, null = can't tell. */
export function quickFixCheck(row, format, answer, gap) {
    if (format === 'gap') {
        const a = normFix(answer);
        return gap && (gap.answers || []).some(x => normFix(x) === a) ? true : null;
    }
    const wrongInsideCorrect = normFix(row.correct).includes(normFix(row.wrong));
    if (hasPhrase(answer, row.correct) && (wrongInsideCorrect || !hasPhrase(answer, row.wrong))) return true;
    return null;
}

export function gapTaskPrompt(row) {
    return `Create ONE gap-fill sentence for a Spanish-speaking C1 learner of English, in the style of Cambridge exams.
The gap must test exactly this point: "${row.pattern}" (correct form: "${row.correct}"; the learner once wrote "${row.wrong}"${row.sentence ? ` in: "${row.sentence}"` : ''}).
Rules:
- A NEW everyday sentence (max 22 words), not the learner's sentence.
- The gap is 1–4 words: the answer is the correct form of the point (like "${row.correct}").
- "base" is the clue in brackets: the base word(s) the learner must change or complete (e.g. "decide" for "decision", "he" for "himself", "be" for "were"). If no clue makes sense, give a short hint (max 4 words) in Spanish.
- "answers": every correct answer for the gap (first = most natural).
- "before"/"after": the sentence text before and after the gap. The answer must not appear in them.
Reply ONLY with JSON: {"before":"...","after":"...","base":"...","answers":["..."]}`;
}
export function cleanGap(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const answers = (Array.isArray(raw.answers) ? raw.answers : [raw.answers]).map(x => String(x || '').trim()).filter(Boolean);
    const before = String(raw.before || '').trim(), after = String(raw.after || '').trim();
    if (!answers.length || (!before && !after) || answers[0].split(/\s+/).length > 4) return null;
    if (answers.some(a => hasPhrase(before + ' ' + after, a))) return null;
    return { before, after, base: String(raw.base || '').trim(), answers };
}

export function judgeFixPrompt(row, format, prompt, answer) {
    const origin = format === 'own'
        ? (row.context ? `ORIGINAL EXERCISE (${row.exercise || 'exercise'}): "${row.context}" — use it to know what the sentence had to say (e.g. tense, meaning).` : 'The original exercise was not saved: do NOT judge anything that would depend on it (tense, meaning, content).')
        : '';
    return `You are a C1 English teacher checking ONE specific point.
THE POINT: "${row.pattern}" — the learner used to write "${row.wrong}" instead of "${row.correct}".${row.kind === 'natural' ? ' (This is about sounding natural, not about being wrong.)' : ''}
${format === 'own' ? `TASK: find and fix the mistake in their old sentence: "${prompt}"` : `TASK: fill the gap in this sentence (clue in brackets): "${prompt}"`}
${origin}
LEARNER'S ANSWER: "${answer}"

Judge ONLY that point:
- "correct": the point is now handled right${format === 'gap' ? ' (any correct, natural answer for the gap counts)' : ''}.
- "partial": ${row.kind === 'natural' ? 'correct but still not the natural choice' : 'nearly right (e.g. right idea, small slip in the form)'}.
- "wrong": the same mistake again, or another wrong form of it.
- "not_used": ${format === 'own' ? 'they left that part unchanged and did not fix it' : 'the answer is empty or unrelated, so it cannot be judged'}.
Other mistakes do NOT count, but mention them briefly.

Reply ONLY with JSON: {"verdict": "correct|partial|wrong|not_used", "note": "max 25 words, to the learner", "model": "a correct, natural version of their answer", "other": "other mistakes, very short, or empty"}`;
}

/** New review data for a mistake after a result. */
export function mistakeAfterResult(row, verdict, now = Date.now()) {
    const s = Number(row.stability) || 0;
    let next, lapse = 0;
    if (verdict === 'correct') next = s >= 7 ? Math.max(MASTERED_DAYS, s * 2.2) : s >= 3 ? 7 : 3;
    else if (verdict === 'partial') next = Math.max(1, s ? Math.min(s, 3) : 1);
    else { next = 1; lapse = s ? 1 : 0; }
    const patch = {
        stability: Math.round(next * 10) / 10, due: new Date(now + next * DAY).toISOString(),
        attempts: (row.attempts || 0) + 1, lapses: (row.lapses || 0) + lapse
    };
    patch.mastered_at = verdict === 'correct' && next >= MASTERED_DAYS ? new Date(now).toISOString() : null;
    return patch;
}

export function endOfTodayIso() { const d = new Date(); d.setHours(23, 59, 59, 999); return d.toISOString(); }

/** Mistakes due today (not mastered). */
export function dueQuery(supabase) {
    return supabase.from('mistakes').select('*').is('deleted_at', null).is('mastered_at', null).lte('due', endOfTodayIso());
}
