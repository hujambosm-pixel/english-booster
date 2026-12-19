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
  exercise text,                           -- my_sentence, writing, translation, talk
  word_id bigint,                          -- the vocabulary word being practised, if any
  count integer NOT NULL DEFAULT 1,        -- times it has happened
  stability real, due timestamptz, lapses integer NOT NULL DEFAULT 0, attempts integer NOT NULL DEFAULT 0,
  mastered_at timestamptz,
  last_seen timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS mistakes_pattern_key ON mistakes (pattern_key);
ALTER TABLE mistakes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mistakes app access" ON mistakes;
CREATE POLICY "mistakes app access" ON mistakes FOR ALL USING (true) WITH CHECK (true);`;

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

export function extractPrompt({ text, context, exercise, target }) {
    return `You are an experienced C1 English teacher reviewing what a Spanish-speaking learner wrote or said.
${context ? `CONTEXT (what they were answering or translating): "${context}"\n` : ''}${target ? `Target expression they were practising: "${target}"\n` : ''}LEARNER'S ENGLISH: "${text}"

List the problems worth learning from, of TWO kinds:
- "error": it is wrong (grammar, preposition, collocation, word form, word choice, spelling).
- "natural": it is correct, but a native speaker would CLEARLY say it differently (unnatural collocation, wrong register, structure translated from Spanish, overly basic word where C1 needs a precise one). Do NOT include mere alternatives that are just as good.

Ignore completely: capital letters, final punctuation, missing accents, British/American variants, and anything in the CONTEXT.
For each problem, say if it is SYSTEMATIC (shows a rule or usage the learner doesn't master) or a SLIP (an obvious typing mistake, a missing or repeated letter/word that the learner clearly knows).
Give a short reusable "pattern" that names the rule, e.g. "depend on", "regret + -ing", "take a photo", "Little + did + base form", "explain something to someone".

Reply ONLY with JSON:
{"items": [{"kind": "error|natural", "category": "${CATEGORIES.join('|')}", "wrong": "exact words from the learner", "correct": "the corrected words", "pattern": "short rule", "explanation": "max 20 words, for the learner", "systematic": true|false, "clear": true|false}]}
"clear" = false if you are not sure it is really a problem. Use an empty list if there is nothing worth learning.`;
}

/**
 * Code filter on the AI list. Returns { candidates, slips }.
 * candidates get `checked` = saved by default (clear systematic errors only; 💡 are always the learner's call).
 */
export function filterItems(raw, text) {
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
        const key = kind + '|' + patternKey(pattern);
        if (seen.has(key)) continue; seen.add(key);
        const item = {
            kind, category: CATEGORIES.includes(it.category) ? it.category : (kind === 'natural' ? 'word choice' : 'grammar'),
            wrong, correct, pattern, explanation: String(it.explanation || '').trim(), clear: it.clear !== false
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
export async function saveMistakes(supabase, items, { sentence, exercise, wordId }) {
    let added = 0, repeated = 0;
    for (const it of items) {
        const pk = patternKey(it.pattern);
        const { data: existing } = await supabase.from('mistakes').select('id, count, mastered_at').eq('pattern_key', pk).eq('kind', it.kind).is('deleted_at', null).limit(1);
        if (existing && existing.length) {
            const r = existing[0];
            // happening again: comes back for review now, and is no longer "mastered"
            await supabase.from('mistakes').update({ count: (r.count || 1) + 1, last_seen: new Date().toISOString(), wrong: it.wrong, correct: it.correct, sentence, exercise, due: new Date().toISOString(), mastered_at: null }).eq('id', r.id);
            repeated++;
        } else {
            const { error } = await supabase.from('mistakes').insert({
                kind: it.kind, category: it.category, pattern: it.pattern, pattern_key: pk, wrong: it.wrong, correct: it.correct,
                explanation: it.explanation, sentence, exercise, word_id: wordId || null, due: new Date().toISOString()
            });
            if (error) throw error;
            added++;
        }
    }
    return { added, repeated };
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
