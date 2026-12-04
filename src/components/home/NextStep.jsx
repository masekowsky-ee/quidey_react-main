import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { openAuth } from '../../features/auth/gate';
import { startStudyFocus } from '../../features/study/study';
import { selectTasksLoaded } from '../../features/tasks/taskAction';
import { nextStudyTask } from '../../features/study/nextStep';
import { formatDate, fill } from '../../features/helperFunction';
import { groupColorAttr } from '../../features/tasks/taskColors';
import { showToast } from '../../features/toast/toast';
import { useStudyError } from '../study/studyUi';
import { useTranslation } from '../../i18n/useTranslation';
import styles from './NextStep.module.css';

// Top of Home: the next study step with its subject, exam and length and a Start focus button.
// Nothing planned: an invitation to plan an exam.
export default function NextStep() {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const errorText = useStudyError();
    const tasks = useSelector(state => state.task.tasks);
    const guest = useSelector(state => !state.auth.token);
    const loaded = useSelector(selectTasksLoaded);
    const [busy, setBusy] = useState(false);
    const task = useMemo(() => nextStudyTask(tasks), [tasks]);

    if (!loaded) return null;
    if (!task) return (
        <section className={`${styles.card} ${styles.empty}`} aria-label={t('homeNextStep')} data-part="home-next-step" data-tip="home-next-step">
            <p className={styles.text}>{t('homeNextStepEmpty')}</p>
            {/* /study is locked for a visitor: ask for an account instead */}
            {guest
                ? <button type="button" className={styles.link} onClick={() => openAuth('signup')}>{t('homeNextStepPlan')}</button>
                : <Link to="/study?new=goal" className={styles.link}>{t('homeNextStepPlan')}</Link>}
        </section>
    );

    const { study } = task;
    const start = async () => {
        setBusy(true);
        try {
            await dispatch(startStudyFocus(task.goal_part_id));
        } catch (err) {
            dispatch(showToast(errorText(err), 'error'));
        } finally {
            setBusy(false);
        }
    };
    const exam = study.goalDue ? `${study.goalName} · ${formatDate(study.goalDue)}` : study.goalName;
    const when = task.due ? `${formatDate(task.due)}${task.due_time ? ` ${task.due_time}` : ''}` : null;

    return (
        <section className={`${styles.card} ${styles.step}`} aria-label={t('homeNextStep')} data-part="home-next-step" data-tip="home-next-step"
            data-task-color={groupColorAttr({ color: study.subjectColor })}>
            <div className={styles.body}>
                <span className={styles.kicker}>{t('homeNextStep')}</span>
                <h2 className={styles.title}>{study.subjectEmoji && <span aria-hidden="true">{study.subjectEmoji} </span>}{study.subjectName}: {task.name}</h2>
                <p className={styles.meta}>
                    {[exam, when, task.duration_minutes && fill(t('minutesShort'), { n: task.duration_minutes })].filter(Boolean).join(' · ')}
                </p>
            </div>
            <button type="button" className={styles.start} onClick={start} disabled={busy}>{t('homeNextStepStart')}</button>
        </section>
    );
}
