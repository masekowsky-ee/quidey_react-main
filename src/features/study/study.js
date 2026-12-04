// Study goals (testers): subjects, goals with their parts, study settings, the plan.
// API under /api/tester/study. Thunks resolve with what the server answered and reject with
// apiFetch's error (status, code, data). The planner's sessions are ordinary tasks, so whatever
// changes them reloads the task list.

import { apiFetch, CACHE_MEDIUM } from '../api/api';
import { track } from '../usage/usage';
import { refreshTasks } from '../tasks/taskAction';
import { quietly } from '../api/quietly';
import { refreshAiQuota } from '../ai/ai';
import { setFocusTask, startFocus } from '../session/sessionAction';
import { clearCardNote } from '../home/cardNote';
import { forgetSyllabusTopics } from './goalDraft';

const SET_SUBJECTS = 'STUDY_SET_SUBJECTS';
const SUBJECT_SAVED = 'STUDY_SUBJECT_SAVED';
const SUBJECT_REMOVED = 'STUDY_SUBJECT_REMOVED';
const GOALS_SET = 'STUDY_GOALS_SET';
const GOAL_REMOVED = 'STUDY_GOAL_REMOVED';
const SETTINGS_SET = 'STUDY_SETTINGS_SET';
const STATUS_SET = 'STUDY_STATUS_SET';
const PREVIEW_SET = 'STUDY_PREVIEW_SET';
const PERIODS_SET = 'STUDY_PERIODS_SET';
const PERIOD_SAVED = 'STUDY_PERIOD_SAVED';
const PERIOD_REMOVED = 'STUDY_PERIOD_REMOVED';
const SEMESTERS_SET = 'STUDY_SEMESTERS_SET';
const GRADES_SET = 'STUDY_GRADES_SET';

const initialState = { subjects: [], goals: {}, settings: null, status: null, preview: null, examPeriods: [], semesters: [], average: null, grades: [] };

export default function studyReducer(state = initialState, action) {
    switch (action.type) {
        case SET_SUBJECTS:
            return { ...state, subjects: action.payload };
        case SUBJECT_SAVED: {
            const saved = action.payload;
            const known = state.subjects.some(s => s.id === saved.id);
            return {
                ...state,
                subjects: known
                    ? state.subjects.map(s => {
                        // the answer to a change has no next goal (null): keep the one the list has
                        if (s.id !== saved.id) return s;
                        const fields = { ...saved };
                        delete fields.nextGoal;
                        return { ...s, ...fields };
                    })
                    : [...state.subjects, saved],
            };
        }
        case SUBJECT_REMOVED: {
            const goals = Object.fromEntries(Object.entries(state.goals).filter(([, g]) => g.subjectId !== action.payload));
            return { ...state, subjects: state.subjects.filter(s => s.id !== action.payload), goals };
        }
        case GOALS_SET:
            return { ...state, goals: { ...state.goals, ...Object.fromEntries(action.payload.map(g => [g.id, g])) } };
        case GOAL_REMOVED: {
            const goals = { ...state.goals };
            delete goals[action.payload];
            return { ...state, goals };
        }
        case SETTINGS_SET:
            return { ...state, settings: action.payload };
        case STATUS_SET:
            return { ...state, status: action.payload };
        case PREVIEW_SET:
            return { ...state, preview: action.payload };
        case PERIODS_SET:
            return { ...state, examPeriods: action.payload };
        case PERIOD_SAVED: {
            const saved = action.payload;
            const known = state.examPeriods.some(p => p.id === saved.id);
            const list = known ? state.examPeriods.map(p => (p.id === saved.id ? saved : p)) : [...state.examPeriods, saved];
            return { ...state, examPeriods: list.sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.id - b.id) };
        }
        case PERIOD_REMOVED:
            return {
                ...state,
                examPeriods: state.examPeriods.filter(p => p.id !== action.payload),
                // the server keeps a period's goals and clears the link
                goals: Object.fromEntries(Object.entries(state.goals).map(([id, g]) => [id, g.examPeriodId === action.payload ? { ...g, examPeriodId: null } : g])),
            };
        case GRADES_SET:
            return { ...state, grades: action.payload };
        case SEMESTERS_SET:
            return { ...state, semesters: action.payload.semesters, average: action.payload.average };
        default:
            return state;
    }
}

// 90 -> '1,5', 180 -> '3' (one decimal, whole hours without; de comma, en dot)
export const hoursNumber = (minutes, language = 'de') => {
    const hours = Math.round((minutes / 60) * 10) / 10;
    const text = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
    return language === 'de' ? text.replace('.', ',') : text;
};

// '6,5 h' | '6.5 h'
export const formatHours = (minutes, language = 'de') => `${hoursNumber(minutes, language)} h`;

const BASE = '/api/tester/study';
const send = (method, body) => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const reloadTasks = (dispatch) => quietly(dispatch(refreshTasks()));

// ---------- subjects ----------
export const fetchSubjects = () => async (dispatch) => {
    const list = await apiFetch(`${BASE}/subjects`, { cacheMs: CACHE_MEDIUM });
    dispatch({ type: SET_SUBJECTS, payload: list });
    return list;
};

// id null: a new subject. { name, emoji?, color?, archived? }. Rejects with code subject_exists.
// A new colour recolours the subject's planned sessions on the server: the tasks are read again.
export const saveSubject = (id, data) => async (dispatch) => {
    const subject = await apiFetch(id == null ? `${BASE}/subjects` : `${BASE}/subjects/${id}`, send(id == null ? 'POST' : 'PATCH', data));
    dispatch({ type: SUBJECT_SAVED, payload: subject });
    if (id != null && data.color !== undefined) await reloadTasks(dispatch);
    return subject;
};

// ---------- grades without a goal (oral grades, quizzes): { id, subjectId, name, kind: written | oral, grade, day } ----------
export const fetchGrades = () => async (dispatch) => {
    const list = await apiFetch(`${BASE}/grades`);
    dispatch({ type: GRADES_SET, payload: list });
    return list;
};

// id null: a new one. The subjects' means change with it, so they are read again.
export const saveGrade = (id, data) => async (dispatch) => {
    const grade = await apiFetch(id == null ? `${BASE}/grades` : `${BASE}/grades/${id}`, send(id == null ? 'POST' : 'PATCH', data));
    await Promise.all([dispatch(fetchGrades()), quietly(dispatch(fetchSubjects()))]);
    return grade;
};

export const deleteGrade = (id) => async (dispatch) => {
    await apiFetch(`${BASE}/grades/${id}`, send('DELETE'));
    await Promise.all([dispatch(fetchGrades()), quietly(dispatch(fetchSubjects()))]);
};

// a subject's name as the server keeps it (≤ 60 characters), and the one of mine with that name in any case
export const subjectName = (name) => name.trim().slice(0, 60);
export const findSubject = (subjects, name) => subjects.find(s => s.name.toLowerCase() === subjectName(name).toLowerCase());

// The subject of this name, else a new one: its id. Rejects like saveSubject (LIMIT_REACHED when the free plan is full).
export const subjectByName = (name) => async (dispatch) => {
    const same = findSubject(await dispatch(fetchSubjects()), name);
    // a new exam in an archived subject would be hidden and never planned
    if (same?.archived) await dispatch(saveSubject(same.id, { archived: false }));
    return same ? same.id : (await dispatch(saveSubject(null, { name: subjectName(name) }))).id;
};

// An exam from quick entry ("Mathe Klausur 12.2"): a goal of kind exam that is only its date, in the subject of
// that name (made when there is none). Its calendar entry is a task: the list is read again.
export const createExamEntry = ({ subject, name, due }) => async (dispatch) => {
    const subjectId = await dispatch(subjectByName(subject));
    const goal = await dispatch(createGoal({ subjectId, kind: 'exam', name, due, planMode: 'none', parts: [] }));
    // the exam a scanned syllabus waited for is there now (as in GoalSheet)
    forgetSyllabusTopics(subjectId);
    await reloadTasks(dispatch);
    return goal;
};

export const deleteSubject = (id) => async (dispatch) => {
    const result = await apiFetch(`${BASE}/subjects/${id}`, send('DELETE'));
    dispatch({ type: SUBJECT_REMOVED, payload: id });
    if (result.removedSessions) await reloadTasks(dispatch);
    return result;
};

// ---------- exam periods (university mode) ----------
export const fetchExamPeriods = () => async (dispatch) => {
    const list = await apiFetch(`${BASE}/exam-periods`);
    dispatch({ type: PERIODS_SET, payload: list });
    return list;
};

// id null: a new period. { name, startsOn, endsOn } (a change may send only some)
export const saveExamPeriod = (id, data) => async (dispatch) => {
    const period = await apiFetch(id == null ? `${BASE}/exam-periods` : `${BASE}/exam-periods/${id}`, send(id == null ? 'POST' : 'PATCH', data));
    dispatch({ type: PERIOD_SAVED, payload: period });
    return period;
};

export const deleteExamPeriod = (id) => async (dispatch) => {
    await apiFetch(`${BASE}/exam-periods/${id}`, send('DELETE'));
    dispatch({ type: PERIOD_REMOVED, payload: id });
};

// ---------- semesters (university mode) ----------
// { semesters: [{ id, name, startsOn, endsOn, archived }], average: { grade, credits } } (grade in the account's scale)
export const fetchSemesters = () => async (dispatch) => {
    const answer = await apiFetch(`${BASE}/semesters`);
    dispatch({ type: SEMESTERS_SET, payload: answer });
    return answer;
};

// id null: a new semester. { name, startsOn?, endsOn?, archived? }. Archiving moves its subjects along
// and deleting unlinks them on the server, so both lists are read again.
export const saveSemester = (id, data) => async (dispatch) => {
    const semester = await apiFetch(id == null ? `${BASE}/semesters` : `${BASE}/semesters/${id}`, send(id == null ? 'POST' : 'PATCH', data));
    await Promise.all([dispatch(fetchSemesters()), data.archived !== undefined && dispatch(fetchSubjects())]);
    return semester;
};

export const deleteSemester = (id) => async (dispatch) => {
    await apiFetch(`${BASE}/semesters/${id}`, send('DELETE'));
    await Promise.all([dispatch(fetchSemesters()), dispatch(fetchSubjects())]);
};

// Active subjects by semester: [{ semester (null: none), subjects }]. Open semesters only, the one
// running today first, then the server's order (newest first); subjects of no open semester last.
export function semesterGroups(subjects, semesters, today) {
    const open = semesters.filter(s => !s.archived);
    const running = (s) => Boolean(s.startsOn && s.startsOn <= today && (!s.endsOn || today <= s.endsOn));
    const ordered = [...open.filter(running), ...open.filter(s => !running(s))];
    const groups = ordered.map(semester => ({ semester, subjects: subjects.filter(s => s.semesterId === semester.id) }));
    const rest = subjects.filter(s => !open.some(m => m.id === s.semesterId));
    return rest.length ? [...groups, { semester: null, subjects: rest }] : groups;
}

// ---------- goals ----------
export const fetchGoal = (id) => async (dispatch) => {
    const goal = await apiFetch(`${BASE}/goals/${id}`);
    dispatch({ type: GOALS_SET, payload: [goal] });
    return goal;
};

// subjectId undefined: all of my goals
export const fetchGoals = (subjectId) => async (dispatch) => {
    const list = await apiFetch(subjectId == null ? `${BASE}/goals` : `${BASE}/goals?subject=${subjectId}`);
    dispatch({ type: GOALS_SET, payload: list });
    return list;
};

// { subjectId, kind, name, due, examPeriodId?, dueTime?, planMode, parts: [{ name, estimateMinutes, estimateSource? }] }
export const createGoal = (data) => async (dispatch) => {
    const goal = await apiFetch(`${BASE}/goals`, send('POST', data));
    dispatch({ type: GOALS_SET, payload: [goal] });
    return goal;
};

// "Mit KI planen": { subjectId, due, topics: [name] (≤ 39), name?, examPeriodId?, planMode?, dueTime?, studyFrom?,
// studyTo?, shape?, review? }. The AI estimates the topics, the server makes the exam goal and plans it
// (POST /api/ai/plan-exam): its sessions are new tasks. Resolves with { goal, planned } (planned false: the
// planner refused, the goal has no sessions yet).
// Rejects with QUOTA_REACHED (data: { period, resetsAt, max }) when no AI plan is left; the allowance is read again either way.
export const planExam = (data) => async (dispatch) => {
    try {
        const { goal, planned } = await apiFetch('/api/ai/plan-exam', send('POST', data));
        dispatch({ type: GOALS_SET, payload: [goal] });
        track('study_plan_applied');
        await reloadTasks(dispatch);
        return { goal, planned };
    } finally {
        refreshAiQuota();
    }
};

export const updateGoal = (id, change) => async (dispatch) => {
    const goal = await apiFetch(`${BASE}/goals/${id}`, send('PATCH', change));
    dispatch({ type: GOALS_SET, payload: [goal] });
    return goal;
};

// sessions: 'keep' | 'delete' (the goal's coming sessions)
export const deleteGoal = (id, sessions = 'keep') => async (dispatch) => {
    const result = await apiFetch(`${BASE}/goals/${id}?sessions=${sessions}`, send('DELETE'));
    dispatch({ type: GOAL_REMOVED, payload: id });
    if (result.removedSessions) await reloadTasks(dispatch);
    return result;
};

// ---------- parts ----------
// A part answers without its goal, and ticking one off changes the goal's sessions: the goal is read again.
const goalOfPart = (getState, partId) => Object.values(getState().study.goals).find(g => g.parts?.some(p => p.id === partId));
const reloadGoal = (dispatch, goalId) => (goalId == null ? null : quietly(dispatch(fetchGoal(goalId))));

// { name?, estimateMinutes?, doneAt? } (doneAt truthy: done now, null: reopen)
export const updatePart = (id, change) => async (dispatch, getState) => {
    const goal = goalOfPart(getState, id);
    const part = await apiFetch(`${BASE}/parts/${id}`, send('PATCH', change));
    await reloadGoal(dispatch, goal?.id);
    if (change.doneAt !== undefined) await reloadTasks(dispatch);
    return part;
};

// { name, estimateMinutes, estimateSource? }
export const addPart = (goalId, data) => async (dispatch) => {
    const part = await apiFetch(`${BASE}/goals/${goalId}/parts`, send('POST', data));
    await reloadGoal(dispatch, goalId);
    return part;
};

export const deletePart = (id) => async (dispatch, getState) => {
    const goal = goalOfPart(getState, id);
    const result = await apiFetch(`${BASE}/parts/${id}`, send('DELETE'));
    await reloadGoal(dispatch, goal?.id);
    if (result.removedSessions) await reloadTasks(dispatch);
    return result;
};

// ids: all part ids of the goal in the new order
export const reorderParts = (goalId, ids) => async (dispatch) => {
    const parts = await apiFetch(`${BASE}/goals/${goalId}/parts/order`, send('PUT', { ids }));
    await reloadGoal(dispatch, goalId);
    return parts;
};

// ---------- settings ----------
export const fetchStudySettings = () => async (dispatch) => {
    const settings = await apiFetch(`${BASE}/settings`, { cacheMs: CACHE_MEDIUM });
    dispatch({ type: SETTINGS_SET, payload: settings });
    return settings;
};

// { windows?, sessionMinutes?, dailyMaxMinutes?, aiAuto? }
export const saveStudySettings = (data) => async (dispatch) => {
    const settings = await apiFetch(`${BASE}/settings`, send('PUT', data));
    dispatch({ type: SETTINGS_SET, payload: settings });
    return settings;
};

// ---------- status and plan ----------
// The server ticks off the topics that have reached their estimate (autoFinished): the goals they
// belong to and the task list (their later sessions are gone) are read again.
export const fetchStudyStatus = () => async (dispatch) => {
    const status = await apiFetch(`${BASE}/status`);
    dispatch({ type: STATUS_SET, payload: status });
    const finished = status.autoFinished ?? [];
    if (finished.length > 0) {
        await Promise.all([
            reloadTasks(dispatch),
            ...[...new Set(finished.map(f => f.goalId))].map(id => reloadGoal(dispatch, id)),
        ]);
    }
    return status;
};

export const fetchPlanPreview = () => async (dispatch) => {
    const preview = await apiFetch(`${BASE}/plan`);
    dispatch({ type: PREVIEW_SET, payload: preview });
    return preview;
};

// A 409 means the plan changed since the preview: the fresh one is stored, nothing was applied.
// Applying rewrites the goals' sessions: the goals in the store are read again (an open goal page shows them).
// moves: sessions put elsewhere in the preview, [{ key, date, time }]; they are written pinned.
export const applyPlan = (inputHash, moves = []) => async (dispatch, getState) => {
    try {
        await apiFetch(`${BASE}/replan`, send('POST', moves.length > 0 ? { inputHash, moves } : { inputHash }));
    } catch (err) {
        if (err.code === 'plan_changed' && err.data?.preview) dispatch({ type: PREVIEW_SET, payload: err.data.preview });
        throw err;
    }
    dispatch({ type: PREVIEW_SET, payload: null });
    track('study_plan_applied');
    await Promise.all([
        reloadTasks(dispatch),
        ...Object.keys(getState().study.goals).map(id => reloadGoal(dispatch, Number(id))),
    ]);
    return { ok: true };
};

// "Mit KI kürzen", when a goal doesn't fit before its date: the AI proposes shorter estimates for its
// open parts (POST /api/ai/goals/:id/shorten, one AI plan of the allowance). Nothing is written yet.
// → { goalId, shortfall, availableMinutes, parts: [{ id, name, remaining, newRemaining, newEstimateMinutes, … }] }.
// Rejects with QUOTA_REACHED, AI_*, or FITS (nothing is short any more).
export const shortenPlan = (goalId) => async () => {
    try {
        return (await apiFetch(`/api/ai/goals/${goalId}/shorten`, send('POST'))).proposal;
    } finally {
        refreshAiQuota();
    }
};

// The user took the proposal: the estimates are saved, then the preview is computed again (Übernehmen replans)
export const applyShortening = (proposal) => async (dispatch) => {
    for (const part of proposal.parts) await dispatch(updatePart(part.id, { estimateMinutes: part.newEstimateMinutes }));
    return dispatch(fetchPlanPreview());
};

export const dismissBehind = (goalId) => async (dispatch) => {
    const result = await apiFetch(`${BASE}/goals/${goalId}/dismiss`, send('POST'));
    await quietly(dispatch(fetchStudyStatus()));
    return result;
};

// { subjectName, kind, due, parts: [name], subjectId?, ai? } -> { estimates: [{ minutes, source }], aiUsed, aiFailed }
export const estimateParts = (data) => apiFetch(`${BASE}/estimate`, send('POST', data));

// "Jetzt lernen": resolves with { task }
export const studyNow = (partId) => async (dispatch) => {
    const result = await apiFetch(`${BASE}/parts/${partId}/now`, send('POST'));
    await reloadTasks(dispatch);
    return result;
};

// "Jetzt lernen" and into the focus room: Home's next-step card and the goal page both start it
export const startStudyFocus = (partId) => async (dispatch) => {
    const { task } = await dispatch(studyNow(partId));
    clearCardNote();
    dispatch(setFocusTask(task));
    dispatch(startFocus());
};

// A planned session moved or made shorter by hand: { date?, time?, minutes? }. The server pins it
// (the planner leaves it where it was put); the goal and the task list are read again.
export const updateSession = (taskId, change) => async (dispatch, getState) => {
    const goalId = Object.values(getState().study.goals).find(g => g.sessions?.some(s => s.taskId === taskId))?.id;
    const result = await apiFetch(`${BASE}/sessions/${taskId}`, send('PATCH', change));
    await Promise.all([reloadTasks(dispatch), reloadGoal(dispatch, goalId)]);
    return result;
};

// The session's goal (from the store's goals, else the task row's study.goalId) is read again: its pin goes.
export const unpinSession = (taskId) => async (dispatch, getState) => {
    const state = getState();
    const goalId = Object.values(state.study.goals).find(g => g.sessions?.some(s => s.taskId === taskId))?.id
        ?? state.task?.tasks?.find(t => t.id === taskId)?.study?.goalId;
    const result = await apiFetch(`${BASE}/sessions/${taskId}/unpin`, send('POST'));
    await Promise.all([reloadTasks(dispatch), reloadGoal(dispatch, goalId)]);
    return result;
};

export const selectSubjects = (state) => state.study.subjects;
export const selectGoal = (id) => (state) => state.study.goals[id];
export const selectStudyStatus = (state) => state.study.status;
export const selectPlanPreview = (state) => state.study.preview;
export const selectStudySettings = (state) => state.study.settings;
export const selectExamPeriods = (state) => state.study.examPeriods;
export const selectSemesters = (state) => state.study.semesters;
export const selectSemesterAverage = (state) => state.study.average;
export const selectGrades = (state) => state.study.grades;
export const selectIsUniversity = (state) => state.study.settings?.studyMode === 'university';
