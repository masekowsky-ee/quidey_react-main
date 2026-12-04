import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchStudyStatus, selectStudyStatus, updateGoal } from '../../features/study/study';
import { fill, formatDate, toInputDate } from '../../features/helperFunction';
import { read, write } from '../../features/storedSetting';
import { quietly } from '../../features/api/quietly';
import { useTranslation } from '../../i18n/useTranslation';
import GradeSheet from './GradeSheet.jsx';
import { useStudyError } from './studyUi';
import { showToast } from '../../features/toast/toast';
import styles from './Study.module.css';

const LATER_KEY = 'studyEndedLater';
const today = () => toInputDate(new Date());

// Home, the day after a goal's date: "How did it go?" for the first goal that is over and still open
// (GET /status → ended, the last two weeks). "Note eintragen" finishes it and opens the grade sheet,
// "Ohne Note" only finishes it, "Später" hides the card until tomorrow. The status is loaded by ReplanCard.
export default function EndedGoalCard() {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const errorText = useStudyError();
    const goal = useSelector(selectStudyStatus)?.ended?.[0] ?? null;
    const [hidden, setHidden] = useState(() => read(LATER_KEY) === today());
    const [grading, setGrading] = useState(null);
    const [busy, setBusy] = useState(false);

    const finish = async () => {
        setBusy(true);
        try {
            return await dispatch(updateGoal(goal.goalId, { status: 'done' }));
        } catch (err) {
            dispatch(showToast(errorText(err), 'error'));
            return null;
        } finally {
            setBusy(false);
        }
    };
    const reload = () => quietly(dispatch(fetchStudyStatus()));
    const grade = async () => {
        const done = await finish();
        if (done) setGrading(done);
    };
    const withoutGrade = async () => {
        if (await finish()) reload();
    };
    const later = () => { write(LATER_KEY, today()); setHidden(true); };

    return (
        <>
            {goal && !hidden && !grading && (
                <section className={styles.replanCard} aria-label={t('endedTitle')} data-part="home-ended">
                    <p className={styles.replanText}>
                        {fill(t('endedQuestion'), { name: goal.name })}
                        <span className={styles.endedMeta}> {goal.subjectName} · {formatDate(goal.due)}</span>
                    </p>
                    <div className={styles.actions}>
                        <button type="button" className={styles.btn} disabled={busy} onClick={grade}>{t('studyGradeTitle')}</button>
                        <button type="button" className={styles.btn} disabled={busy} onClick={withoutGrade}>{t('endedNoGrade')}</button>
                        <button type="button" className={styles.btn} disabled={busy} onClick={later}>{t('studyCardLater')}</button>
                    </div>
                </section>
            )}
            {grading && <GradeSheet goal={grading} onClose={() => { setGrading(null); reload(); }} />}
        </>
    );
}
