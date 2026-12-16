// V16.0: memory model — one brain for every exercise.
//
// Each word has two memory tracks:
//   recognition (rec_*)  — do you understand it when you see or hear it?
//   production  (prod_*) — does it come to you when you need it?
// Each track has a STABILITY (days the memory lasts) and a DUE date (next review).
// Exercises no longer set the level: they report EVIDENCE, and the level is derived.
// Inspired by FSRS (spaced repetition used by Anki), simplified so it is readable.

export const EVIDENCE = {
    recognize: { track: 'rec', first: 2, mult: 1.8, label: 'recognised' },   // flashcards, selection, understood in a chat
    recall: { track: 'prod', first: 3, mult: 2.0, label: 'recalled' },       // guesswork, writing chat, gap filling
    produce: { track: 'prod', first: 4, mult: 2.4, label: 'used in a sentence' }, // writing, translation, talk
    spontaneous: { track: 'prod', first: 10, mult: 3.0, label: 'used spontaneously' } // used without being asked
};

export const MAX_STABILITY = 365;   // days
const FAIL_FACTOR = 0.35;           // stability kept after a failure
const DAY = 86400000;

export const LEVEL_RULES = {
    active: 21,   // production memory of 3+ weeks
    emerging: 2   // production memory started
};

/** Level shown in the app, derived from the two tracks. */
export function deriveLevel(w) {
    const prod = Number(w.prod_stability) || 0;
    const rec = Number(w.rec_stability) || 0;
    if (prod >= LEVEL_RULES.active) return 'Active';
    if (prod >= LEVEL_RULES.emerging) return 'Emerging';
    if (rec > 0 || prod > 0) return 'Passive';
    return null;
}

/** 🏆 Automatic: solid production memory and used spontaneously at least twice. */
export function isAutomatic(w) {
    return (Number(w.spontaneous_count) || 0) >= 2 && (Number(w.prod_stability) || 0) >= LEVEL_RULES.active;
}

/** Has this word been moved to the memory system yet? */
export function hasMemory(w) {
    return w.rec_stability != null || w.prod_stability != null;
}

function cleanDifficulty(d) {
    return ['Passive', 'Emerging', 'Active'].includes(d) ? d : null;
}

/**
 * Starting memory for a word that only has the old level. Due dates of words whose review is
 * already overdue are spread over the next 7 days so they don't all arrive on the same day.
 */
export function initFromLegacy(w, now = Date.now(), rand = Math.random) {
    const level = cleanDifficulty(w.difficulty);
    if (!level) return null;
    const base = { Active: { rec: 60, prod: 30 }, Emerging: { rec: 20, prod: 5 }, Passive: { rec: 5, prod: null } }[level];
    const last = w.last_practiced_date ? new Date(w.last_practiced_date).getTime() : null;
    const due = s => {
        if (s == null) return null;
        let t = (last || now) + s * DAY;
        if (t < now) t = now + Math.floor(rand() * 7) * DAY + Math.floor(rand() * DAY);
        return new Date(t).toISOString();
    };
    return {
        rec_stability: base.rec, rec_due: due(base.rec),
        prod_stability: base.prod, prod_due: due(base.prod),
        lapses: 0
    };
}

function grow(stability, due, ev, now) {
    if (!stability) return ev.first;
    // reviewing before the word was due grows the memory less (it was still easy to remember)
    const lastReview = due ? new Date(due).getTime() - stability * DAY : now;
    const elapsed = Math.max((now - lastReview) / DAY, 0);
    const timing = 0.4 + 0.6 * Math.min(elapsed / stability, 1.5);
    return Math.min(MAX_STABILITY, Math.max(stability + 1, stability * (1 + (ev.mult - 1) * timing)));
}

/**
 * Apply one piece of evidence. Returns the fields to save (and the derived level).
 * kind: 'recognize' | 'recall' | 'produce' | 'spontaneous';  success: boolean
 */
export function applyEvidence(w, kind, success, now = Date.now()) {
    const ev = EVIDENCE[kind];
    if (!ev) throw new Error('Unknown evidence ' + kind);
    // words still on the old system start from their old level
    const start = hasMemory(w) ? {} : (initFromLegacy(w, now) || {});
    const cur = { ...w, ...start };
    const out = { ...start };
    const t = ev.track;
    const S = Number(cur[`${t}_stability`]) || 0;

    if (success) {
        const newS = grow(S, cur[`${t}_due`], ev, now);
        out[`${t}_stability`] = Math.round(newS * 10) / 10;
        out[`${t}_due`] = new Date(now + newS * DAY).toISOString();
        // producing a word also proves you recognise it
        if (t === 'prod') {
            const rS = Number(cur.rec_stability) || 0;
            const newR = Math.max(grow(rS, cur.rec_due, EVIDENCE.recognize, now), newS);
            out.rec_stability = Math.round(newR * 10) / 10;
            out.rec_due = new Date(now + newR * DAY).toISOString();
        }
        if (kind === 'spontaneous') out.spontaneous_count = (Number(cur.spontaneous_count) || 0) + 1;
    } else {
        if (S > 0) {
            const newS = Math.max(1, S * FAIL_FACTOR);
            out[`${t}_stability`] = Math.round(newS * 10) / 10;
            out[`${t}_due`] = new Date(now + newS * DAY).toISOString();
        } else if (t === 'rec') {
            out.rec_stability = 1;
            out.rec_due = new Date(now + DAY).toISOString();
        } else {
            // never produced before and failed: production stays at zero, recognition comes back tomorrow
            out.prod_stability = 0;
            out.prod_due = new Date(now + DAY).toISOString();
            if (!(Number(cur.rec_stability) > 0)) { out.rec_stability = 1; out.rec_due = new Date(now + DAY).toISOString(); }
        }
        out.lapses = (Number(cur.lapses) || 0) + 1;
    }
    out.difficulty = deriveLevel({ ...cur, ...out });
    out.last_practiced_date = new Date(now).toISOString();
    return out;
}

/** Is a track due (or overdue)? */
export function isDue(w, track, now = Date.now()) {
    const d = w[`${track}_due`];
    return !!d && new Date(d).getTime() <= now;
}

/** Days until the next review of the word (the earliest of its tracks). */
export function nextReviewInDays(w, now = Date.now()) {
    const dates = ['rec_due', 'prod_due'].map(k => w[k]).filter(Boolean).map(d => new Date(d).getTime());
    if (!dates.length) return null;
    return (Math.min(...dates) - now) / DAY;
}

/**
 * Priority for practice selection: overdue production first (the point of the app), then
 * overdue recognition, then words due soon, then favourites never started.
 */
export function practicePriority(w, now = Date.now()) {
    const overdue = track => {
        const d = w[`${track}_due`];
        if (!d) return null;
        return (now - new Date(d).getTime()) / DAY; // > 0 = overdue by N days
    };
    const p = overdue('prod'), r = overdue('rec');
    const fav = w.favourite === 2 ? 1 : w.favourite === 1 ? 0.5 : 0;
    if (p != null && p >= 0) return 100 + Math.min(p, 30) + fav;
    if (r != null && r >= 0) return 70 + Math.min(r, 30) + fav;
    if (!hasMemory(w) && !cleanDifficulty(w.difficulty)) return 40 + fav * 10 + Math.random() * 5; // new word
    const soon = nextReviewInDays(w, now);
    return soon == null ? 10 : Math.max(0, 30 - soon) + fav;
}

export const MEMORY_SQL = `-- English Booster V16.0 — memory system (run once in Supabase → SQL Editor)
ALTER TABLE vocabulary_v4
  ADD COLUMN IF NOT EXISTS rec_stability real,
  ADD COLUMN IF NOT EXISTS rec_due timestamptz,
  ADD COLUMN IF NOT EXISTS prod_stability real,
  ADD COLUMN IF NOT EXISTS prod_due timestamptz,
  ADD COLUMN IF NOT EXISTS lapses integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS spontaneous_count integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS talk_count integer DEFAULT 0;

-- 39 words had the text 'NULL' as their level instead of an empty value
UPDATE vocabulary_v4 SET difficulty = NULL WHERE difficulty = 'NULL';`;
