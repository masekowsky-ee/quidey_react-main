import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import {
    fetchSubjects, fetchStudySettings, fetchSemesters, saveSubject, selectSubjects, selectStudySettings, selectIsUniversity, selectSemesters,
    selectSemesterAverage, semesterGroups,
} from '../../features/study/study';
import { showToast } from '../../features/toast/toast';
import { groupColorAttr } from '../../features/tasks/taskColors';
import TaskColorButton from '../task/TaskColorButton.jsx';
import GoalShape from './GoalShape.jsx';
import { fill, toInputDate } from '../../features/helperFunction';
import { formatGrade } from '../../features/study/grades';
import { useTranslation } from '../../i18n/useTranslation';
import Icon from '../icons.jsx';
import { Bone, Skeleton } from '../skeleton/Skeleton.jsx';
import { ProgressBar } from './GoalProgress.jsx';
import { countdownText, useStudyError } from './studyUi';
import styles from './Study.module.css';
import ScanSheet from '../scan/ScanSheet.jsx';
import SyllabusSheet from '../scan/SyllabusSheet.jsx';
import HomeworkSuggestions from './HomeworkSuggestions.jsx';
import ExamPeriods from './ExamPeriods.jsx';
import ReportCard from './ReportCard.jsx';
import SemesterSheet from './SemesterSheet.jsx';
import { useStudyLoad } from './useStudyLoad.js';
import { useAiQuota } from '../../features/ai/ai';
import { quietly } from '../../features/api/quietly';

const NAME_MAX = 60;

function SubjectRow({ subject, onArchive, onColor, tip, showCredits }) {
    const { t, language } = useTranslation();
    const goal = subject.nextGoal;
    return (
        <li className={styles.item} data-task-color={groupColorAttr(subject)}>
            <Link to={`/study/${subject.id}`} className={styles.itemLink}>
                <span className={styles.itemName}>
                    {subject.emoji && <span aria-hidden="true">{subject.emoji} </span>}
                    <span>{subject.name}</span>
                </span>
                {goal ? (
                    <span className={styles.meta}>
                        <span><GoalShape shape={goal.shape} /> {goal.name}</span>
                        <span>{countdownText(goal.due, t)}</span>
                        {goal.behindMinutes > 0 && <span className={styles.badge}>{t('studyBehind')}</span>}
                        {goal.planMode !== 'none' && <ProgressBar value={goal.progress} label={goal.name} />}
                    </span>
                ) : (
                    <span className={styles.meta}>{t('studyNoGoal')}</span>
                )}
                <span className={styles.meta} data-tip={tip}>
                    <span>{fill(t('studyAvgExam'), { value: formatGrade(subject.exam?.avg, language) })}</span>
                    <span>{fill(t('studyAvgOther'), { value: formatGrade(subject.other?.avg, language) })}</span>
                    <span>{fill(t('gradeFinal'), { value: formatGrade(subject.final?.avg, language) })}</span>
                    {showCredits && subject.credits != null && <span>{fill(t('studyCreditsValue'), { n: formatGrade(subject.credits, language) })}</span>}
                </span>
            </Link>
            <TaskColorButton task={subject} label={t('studySubjectColor')} onChange={(color) => onColor(subject, color)} />
            <button type="button" className={styles.iconButton} onClick={() => onArchive(subject)}
                aria-label={`${subject.archived ? t('studyUnarchive') : t('studyArchive')}: ${subject.name}`}
                title={subject.archived ? t('studyUnarchive') : t('studyArchive')}>
                <Icon name="archive" size={18} />
            </button>
        </li>
    );
}

export default function SubjectList() {
    const navigate = useNavigate();
    const { t, language } = useTranslation();
    const dispatch = useDispatch();
    const errorText = useStudyError();
    const subjects = useSelector(selectSubjects);
    const isUniversity = useSelector(selectIsUniversity);
    const studySettings = useSelector(selectStudySettings);
    useStudyLoad((d) => [!studySettings && d(fetchStudySettings())]);
    const [loaded, setLoaded] = useState(false);
    const aiQuota = useAiQuota();
    const [scanning, setScanning] = useState(false);
    const [scanningSyllabus, setScanningSyllabus] = useState(false);
    const [name, setName] = useState('');
    const [showArchived, setShowArchived] = useState(false);
    const semesters = useSelector(selectSemesters);
    const average = useSelector(selectSemesterAverage);
    // null: closed, {}: new, a semester: edit
    const [editingSemester, setEditingSemester] = useState(null);
    useStudyLoad((d) => [isUniversity && d(fetchSemesters())], isUniversity);

    useEffect(() => {
        dispatch(fetchSubjects()).catch(() => dispatch(showToast(t('studyError_default'), 'error'))).finally(() => setLoaded(true));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dispatch]);

    const add = async (e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;
        try {
            // in university mode a new subject joins the semester shown first (the running one)
            const semesterId = isUniversity ? groups[0]?.semester?.id : undefined;
            await dispatch(saveSubject(null, semesterId ? { name: trimmed, semesterId } : { name: trimmed }));
            setName('');
        } catch (err) {
            dispatch(showToast(err.code === 'subject_exists' ? t('studySubjectExists') : errorText(err), 'error'));
        }
    };

    const archive = (subject) => dispatch(saveSubject(subject.id, { archived: !subject.archived }))
        .catch((err) => dispatch(showToast(errorText(err), 'error')));
    const recolor = (subject, color) => dispatch(saveSubject(subject.id, { color }))
        .catch((err) => dispatch(showToast(errorText(err), 'error')));

    // the subject worked on last first (a subject the server has no time for yet, just made, stands first)
    const byActivity = (a, b) => (b.lastActivityAt ? Date.parse(b.lastActivityAt) : Infinity)
        - (a.lastActivityAt ? Date.parse(a.lastActivityAt) : Infinity) || 0;
    const active = subjects.filter(s => !s.archived).sort(byActivity);
    const archived = subjects.filter(s => s.archived).sort(byActivity);
    const groups = isUniversity ? semesterGroups(active, semesters, toInputDate(new Date())) : [];
    const archivedSemesters = isUniversity ? semesters.filter(s => s.archived) : [];
    const firstShown = isUniversity ? groups.find(g => g.subjects.length)?.subjects[0] : active[0];
    const row = (s) => <SubjectRow key={s.id} subject={s} onArchive={archive} onColor={recolor} showCredits={isUniversity}
        tip={s === firstShown ? 'study-grades' : undefined} />;

    return (
        <div className={styles.page} data-part="study">
            {scanning && <ScanSheet onClose={() => setScanning(false)} onDone={(made) => { if (made.plan) quietly(dispatch(fetchSubjects())); }} />}
            {scanningSyllabus && <SyllabusSheet onClose={() => setScanningSyllabus(false)} />}
            <header className={styles.head}>
                <div>
                    <h1 className={styles.title}>{t('studyTitle')}</h1>
                    <p className={styles.subtitle}>{t('studySubtitle')}</p>
                </div>
                <div className={styles.actions}>
                    <Link to="/settings#study" className={styles.btn}>{t('studyOpenSettings')}</Link>
                    <Link to="/settings#untis" className={styles.btn}>{t('studyOpenUntis')}</Link>
                    {aiQuota?.available &&
                        <button type="button" className={styles.btn} onClick={() => setScanning(true)}>
                            <Icon name="brain" size={14} /> {t('scanTitle')}
                        </button>}
                    {/* free accounts too: it uses the exam-plan allowance */}
                    {aiQuota?.examPlan?.available &&
                        <button type="button" className={styles.btn} onClick={() => setScanningSyllabus(true)} data-tip="study-syllabus">
                            <Icon name="brain" size={14} /> {t('syllabusScan')}
                        </button>}
                    <button type="button" className={styles.btn} onClick={() => navigate({ search: '?new=goal' })} data-tip="study-new-goal">
                        <Icon name="plus" size={14} /> {t('studyAddGoal')}
                    </button>
                </div>
            </header>

            <form className={styles.newRow} onSubmit={add} data-tip="study-new-subject">
                <input value={name} maxLength={NAME_MAX} onChange={e => setName(e.target.value)}
                    placeholder={t('studyNewSubject')} aria-label={t('studySubjectName')} />
                <button type="submit" className={styles.btnPrimary} disabled={!name.trim()}>
                    <Icon name="plus" size={16} /> {t('studyAddSubject')}
                </button>
            </form>

            <HomeworkSuggestions />

            {!loaded ? (
                <Skeleton className={styles.list}>
                    {[0, 1, 2].map(i => <Bone key={i} h="4.2rem" />)}
                </Skeleton>
            ) : (
                <>
                    {isUniversity && (
                        <div className={styles.head}>
                            <p className={styles.meta}>
                                {fill(t('studyWeightedAverage'), { value: formatGrade(average?.grade, language), credits: formatGrade(average?.credits ?? 0, language) })}
                            </p>
                            <button type="button" className={styles.btn} onClick={() => setEditingSemester({})} data-tip="study-semesters">
                                <Icon name="plus" size={14} /> {t('studyAddSemester')}
                            </button>
                        </div>
                    )}
                    {active.length === 0 && groups.length === 0
                        ? <p className={styles.empty}>{t('studySubjectsEmpty')}</p>
                        : isUniversity
                            ? groups.map(({ semester, subjects: inSemester }) => (
                                <section key={semester?.id ?? 'none'} className={styles.group}>
                                    <div className={styles.head}>
                                        <h2 className={styles.sectionTitle}>{semester?.name ?? t('studyNoSemester')}</h2>
                                        {semester && (
                                            <button type="button" className={styles.iconButton} onClick={() => setEditingSemester(semester)}
                                                aria-label={`${t('studyEditSemester')}: ${semester.name}`} title={t('studyEditSemester')}>
                                                <Icon name="edit" size={18} />
                                            </button>
                                        )}
                                    </div>
                                    {inSemester.length === 0
                                        ? <p className={styles.empty}>{t('studySemesterEmpty')}</p>
                                        : <ul className={styles.list}>{inSemester.map(row)}</ul>}
                                </section>
                            ))
                            : <ul className={styles.list}>{active.map(row)}</ul>}
                    {(archived.length > 0 || archivedSemesters.length > 0) && (
                        <div className={styles.group}>
                            <button type="button" className={styles.groupToggle} aria-expanded={showArchived}
                                onClick={() => setShowArchived(v => !v)}>
                                <Icon name="chevronDown" size={16} /> {fill(t('studyArchived'), { n: archived.length })}
                            </button>
                            {showArchived && archivedSemesters.length > 0 && (
                                <ul className={styles.list}>
                                    {archivedSemesters.map(m => (
                                        <li key={m.id} className={styles.item}>
                                            <span className={styles.itemLink}>
                                                <span className={styles.itemName}>{m.name}</span>
                                                <span className={styles.meta}>{t('studySemesterArchived')}</span>
                                            </span>
                                            <button type="button" className={styles.iconButton} onClick={() => setEditingSemester(m)}
                                                aria-label={`${t('studyEditSemester')}: ${m.name}`} title={t('studyEditSemester')}>
                                                <Icon name="edit" size={18} />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {showArchived && archived.length > 0 && <ul className={styles.list}>{archived.map(s => <SubjectRow key={s.id} subject={s} onArchive={archive} onColor={recolor} showCredits={isUniversity} />)}</ul>}
                        </div>
                    )}
                    <ReportCard subjects={active} />
                </>
            )}
            {isUniversity && <ExamPeriods />}
            {editingSemester && <SemesterSheet semester={editingSemester} onClose={() => setEditingSemester(null)} />}
        </div>
    );
}
