import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { fetchSubjects, fetchGoals, fetchGrades, deleteSubject, selectSubjects, selectGrades } from '../../features/study/study';
import { showToast } from '../../features/toast/toast';
import { syllabusTopicsFor, draftExamWithTopics } from '../../features/study/goalDraft';
import { useCollections } from '../../features/collections/collections';
import { fill, formatDate } from '../../features/helperFunction';
import { useTranslation } from '../../i18n/useTranslation';
import GoalShape from './GoalShape.jsx';
import ConfirmDeleteButton from '../ConfirmDeleteButton.jsx';
import Icon from '../icons.jsx';
import { Bone, Skeleton } from '../skeleton/Skeleton.jsx';
import GoalProgress from './GoalProgress.jsx';
import GradeSheet from './GradeSheet.jsx';
import GradeEntrySheet from './GradeEntrySheet.jsx';
import HomeworkSuggestions from './HomeworkSuggestions.jsx';
import { formatGrade } from '../../features/study/grades';
import { partCredits, useLiveSeconds } from '../../features/study/liveCredit';
import SubjectEditSheet from './SubjectEditSheet.jsx';
import { countdownText, goalStateKey, useStudyError } from './studyUi';
import styles from './Study.module.css';

const sum = (parts, key) => parts.reduce((total, p) => total + (p[key] ?? 0), 0);

// One subject: its goals by date, and a link to its collection (its workspace). "+ Ziel" sets ?new=goal, where the create sheet (Task 13) opens.
export default function SubjectView({ subjectId }) {
    const { t, language } = useTranslation();
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const errorText = useStudyError();
    const subjects = useSelector(selectSubjects);
    const allGoals = useSelector(state => state.study.goals);
    const [loaded, setLoaded] = useState(false);
    const [editing, setEditing] = useState(false);
    const [grading, setGrading] = useState(null);
    // a grade without a goal: null closed, {} new, a grade to change
    const [gradeEntry, setGradeEntry] = useState(null);
    const ownGrades = useSelector(selectGrades).filter(g => g.subjectId === subjectId);
    const subject = subjects.find(s => s.id === subjectId);
    const workspace = useCollections({ fresh: true }).find(c => c.subjectId === subjectId);
    // topics from a scanned syllabus wait here for their exam (goalDraft.js)
    const syllabusTopics = syllabusTopicsFor(subjectId);

    useEffect(() => {
        Promise.all([dispatch(fetchSubjects()), dispatch(fetchGoals(subjectId)), dispatch(fetchGrades())])
            .catch(() => dispatch(showToast(t('studyError_default'), 'error')))
            .finally(() => setLoaded(true));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dispatch, subjectId]);

    const goals = useMemo(() => Object.values(allGoals)
        .filter(g => g.subjectId === subjectId)
        .sort((a, b) => a.due.localeCompare(b.due) || a.id - b.id), [allGoals, subjectId]);

    const remove = () => dispatch(deleteSubject(subjectId))
        .then(() => navigate('/study'))
        .catch((err) => dispatch(showToast(errorText(err), 'error')));

    const liveSeconds = useLiveSeconds(goals);
    const creditOf = (goal) => Object.values(partCredits(goal, liveSeconds)).reduce((total, minutes) => total + minutes, 0);

    const openGoals = goals.filter(g => g.status === 'active');
    const finishedGoals = goals.filter(g => g.status !== 'active');

    const goalRow = (goal, finished) => {
        const state = goalStateKey(goal);
        return (
            <li key={goal.id} className={styles.item}>
                <Link to={`/study/goals/${goal.id}`} className={styles.itemLink}>
                    <span className={styles.itemName}>
                        <GoalShape shape={goal.shape} color={subject?.color} /> {goal.name}
                    </span>
                    <span className={styles.meta}>
                        <span>{t(`studyKind_${goal.kind}`)}</span>
                        <span>{countdownText(goal.due, t)}</span>
                        {state && !finished && <span className={styles.badgeQuiet}>{t(state)}</span>}
                        {finished && goal.grade != null && <span className={styles.badge}>{fill(t('studyGradeShown'), { value: formatGrade(goal.grade, language) })}</span>}
                    </span>
                    {!finished && goal.planMode !== 'none' && <GoalProgress credit={creditOf(goal)} estimate={sum(goal.parts, 'estimateMinutes')} />}
                </Link>
                {finished && goal.status === 'done' && (
                    <button type="button" className={styles.btn} onClick={() => setGrading(goal)}
                        aria-label={fill(t(goal.grade == null ? 'studyGradeEnter' : 'studyGradeChange'), { name: goal.name })}>
                        <Icon name="edit" size={14} /> {t('studyGradeTitle')}
                    </button>
                )}
            </li>
        );
    };

    if (loaded && !subject) {
        return (
            <div className={styles.page}>
                <Link to="/study" className={styles.back}>{t('studyBack')}</Link>
                <p className={styles.empty}>{t('studySubjectNotFound')}</p>
            </div>
        );
    }

    return (
        <div className={styles.page} data-part="study-subject">
            <Link to="/study" className={styles.back}>{t('studyBack')}</Link>
            <header className={styles.head}>
                <h1 className={styles.title}>
                    {subject ? <>{subject.emoji && <span aria-hidden="true">{subject.emoji} </span>}{subject.name}</> : <Bone w="10rem" h="1.5rem" />}
                </h1>
                <div className={styles.actions}>
                    <button type="button" className={styles.btnPrimary} onClick={() => navigate({ search: '?new=goal' })}>
                        <Icon name="plus" size={16} /> {t('studyAddGoal')}
                    </button>
                    {syllabusTopics.length > 0 && (
                        <button type="button" className={styles.btn} onClick={() => { draftExamWithTopics(subjectId, syllabusTopics, `${subject?.name ?? ''} ${t('studyKind_exam')}`.trim().slice(0, 200)); navigate({ search: '?new=goal' }); }}>
                            <Icon name="book" size={14} /> {fill(t('syllabusPlanExam'), { n: syllabusTopics.length })}
                        </button>
                    )}
                    {workspace && (
                        <Link to={`/collections/${workspace.id}`} className={styles.btn} data-tip="subject-collection">
                            <Icon name="collection" size={14} /> {t('collectionOpenPage')}
                        </Link>
                    )}
                    {subject && (
                        <button type="button" className={styles.btn} onClick={() => setEditing(true)}>
                            <Icon name="edit" size={14} /> {t('studyEditSubject')}
                        </button>
                    )}
                    {subject && !subject.fromUntis && <ConfirmDeleteButton onConfirm={remove} label={fill(t('studyDeleteSubject'), { name: subject.name })} />}
                </div>
            </header>
            {subject?.fromUntis && <p className={styles.subtitle}>{t('studyFromUntis')}</p>}
            {editing && subject && <SubjectEditSheet subject={subject} onClose={() => setEditing(false)} />}

            <HomeworkSuggestions subjectId={subjectId} />

            <h2 className={styles.sectionTitle}>{t('studyGoals')}</h2>
            {!loaded && goals.length === 0 ? (
                <Skeleton className={styles.list}>{[0, 1].map(i => <Bone key={i} h="4.5rem" />)}</Skeleton>
            ) : goals.length === 0 ? (
                <p className={styles.empty}>{t('studyGoalsEmpty')}</p>
            ) : (
                <>
                    {openGoals.length > 0 && <ul className={styles.list} aria-label={t('studyOpenWork')}>{openGoals.map(goal => goalRow(goal, false))}</ul>}
                    {finishedGoals.length > 0 && (
                        <>
                            <h2 className={styles.sectionTitle}>{t('studyFinishedWork')}</h2>
                            <ul className={styles.list} aria-label={t('studyFinishedWork')}>{finishedGoals.map(goal => goalRow(goal, true))}</ul>
                        </>
                    )}
                </>
            )}

            <section className={styles.group} aria-labelledby="subject-grades">
                <div className={styles.head}>
                    <h2 id="subject-grades" className={styles.sectionTitle}>{t('gradesTitle')}</h2>
                    <button type="button" className={styles.btn} onClick={() => setGradeEntry({})} data-tip="subject-grades">
                        <Icon name="plus" size={14} /> {t('gradeAdd')}
                    </button>
                </div>
                {subject && (
                    <p className={styles.meta}>
                        <span>{fill(t('studyAvgExam'), { value: formatGrade(subject.exam?.avg, language) })}</span>
                        <span>{fill(t('studyAvgOther'), { value: formatGrade(subject.other?.avg, language) })}</span>
                        <span>{fill(t('gradeFinal'), { value: formatGrade(subject.final?.avg, language) })}</span>
                        {subject.writtenShare != null && <span>{fill(t('gradeShare'), { written: subject.writtenShare, oral: 100 - subject.writtenShare })}</span>}
                    </p>
                )}
                {ownGrades.length === 0
                    ? <p className={styles.empty}>{t('gradesEmpty')}</p>
                    : (
                        <ul className={styles.list} aria-label={t('gradesTitle')}>
                            {ownGrades.map(grade => (
                                <li key={grade.id} className={styles.item}>
                                    <span className={styles.itemLink}>
                                        <span className={styles.itemName}>{grade.name}</span>
                                        <span className={styles.meta}>
                                            <span>{t(`gradeKind_${grade.kind}`)}</span>
                                            <span>{formatDate(grade.day)}</span>
                                            <span className={styles.badgeQuiet}>{fill(t('studyGradeShown'), { value: formatGrade(grade.grade, language) })}</span>
                                        </span>
                                    </span>
                                    <button type="button" className={styles.iconButton} onClick={() => setGradeEntry(grade)}
                                        aria-label={`${t('gradeEdit')}: ${grade.name}`} title={t('gradeEdit')}>
                                        <Icon name="edit" size={18} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
            </section>

            {grading && <GradeSheet goal={grading} onClose={() => setGrading(null)} />}
            {gradeEntry && <GradeEntrySheet subjectId={subjectId} grade={gradeEntry.id ? gradeEntry : null} onClose={() => setGradeEntry(null)} />}
        </div>
    );
}
