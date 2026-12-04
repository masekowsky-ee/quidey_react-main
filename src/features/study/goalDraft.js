// The new-goal sheet's draft: what was typed survives leaving the page (the study times are in the
// settings, a link away) and coming back. Kept in sessionStorage for this tab only, nothing sent.
//   { path, subjectId, step, fields, text, known, reviewOn, away }
// away: the sheet was left through its "Lernzeiten festlegen" link, so Lernen opens it again by itself
// when you come back (StudyPage); a sheet closed by hand clears the draft (GoalSheet).

const KEY = 'studyGoalDraft';

export function readGoalDraft() {
    try {
        const draft = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
        return draft && typeof draft === 'object' ? draft : null;
    } catch {
        return null;
    }
}

export function writeGoalDraft(draft) {
    try { sessionStorage.setItem(KEY, JSON.stringify(draft)); } catch { /* only for this visit */ }
}

export function clearGoalDraft() {
    try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ }
}

// the draft that belongs to this page (the same subject), else null
export const goalDraftFor = (subjectId) => {
    const draft = readGoalDraft();
    return draft && (draft.subjectId ?? null) === (subjectId ?? null) ? draft : null;
};

// ---------- topics from a scanned syllabus (SyllabusSheet) ----------
// Kept per subject in localStorage until an exam is made for it: { [subjectId]: [topic] }. "Prüfung planen" on the
// subject's page puts them into a new exam's draft, so the GoalSheet opens with them (and "Mit KI planen").
const TOPICS_KEY = 'syllabusTopics';

const readTopics = () => {
    try {
        const all = JSON.parse(localStorage.getItem(TOPICS_KEY) ?? '{}');
        return all && typeof all === 'object' ? all : {};
    } catch {
        return {};
    }
};

const writeTopics = (all) => {
    try { localStorage.setItem(TOPICS_KEY, JSON.stringify(all)); } catch { /* only for this visit */ }
};

export const syllabusTopicsFor = (subjectId) => {
    const topics = readTopics()[subjectId];
    return Array.isArray(topics) ? topics : [];
};

export const keepSyllabusTopics = (subjectId, topics) => writeTopics({ ...readTopics(), [subjectId]: topics });

export function forgetSyllabusTopics(subjectId) {
    const all = readTopics();
    if (!(subjectId in all)) return;
    delete all[subjectId];
    writeTopics(all);
}

// the new-goal sheet's draft for an exam of this subject with these topics (opened at /study/<id>?new=goal)
export const draftExamWithTopics = (subjectId, topics, name) => writeGoalDraft({
    path: `/study/${subjectId}`, subjectId, step: 1, fields: { kind: 'exam', name, subject: String(subjectId) }, text: topics.join('\n'), known: {}, reviewOn: true, away: false,
});
