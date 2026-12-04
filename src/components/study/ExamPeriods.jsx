import { useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { deleteExamPeriod, fetchExamPeriods, saveExamPeriod, selectExamPeriods } from '../../features/study/study';
import { useFocusOnArrival } from '../../features/layout/dragDismiss';
import { useTranslation } from '../../i18n/useTranslation';
import { FormSheet } from '../QuickAdd.jsx';
import Icon from '../icons.jsx';
import SheetForm from './SheetForm.jsx';
import { useStudyLoad } from './useStudyLoad.js';
import { useSubmit } from './useSubmit.js';
import styles from './Study.module.css';
import own from './GoalSheet.module.css';

const NAME_MAX = 100;

// "12. Feb. – 28. Feb." for a period's two days
const periodRange = ({ startsOn, endsOn }, language) => {
    const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(language, { day: 'numeric', month: 'short' });
    return `${day(startsOn)} – ${day(endsOn)}`;
};

// The exam periods of university mode: a short list with add / edit (a sheet; delete sits in it).
export default function ExamPeriods() {
    const { t, language } = useTranslation();
    const periods = useSelector(selectExamPeriods);
    // null: closed, {}: new, a period: edit
    const [editing, setEditing] = useState(null);
    useStudyLoad((d) => [d(fetchExamPeriods())]);
    return (
        <section className={styles.group} aria-labelledby="examPeriodsTitle">
            <div className={styles.head}>
                <div>
                    <h2 id="examPeriodsTitle" className={styles.itemName}>{t('studyExamPeriods')}</h2>
                    <p className={styles.meta}>{t('studyExamPeriodsHint')}</p>
                </div>
                <button type="button" className={styles.btn} onClick={() => setEditing({})}>
                    <Icon name="plus" size={14} /> {t('studyAddExamPeriod')}
                </button>
            </div>
            {periods.length === 0
                ? <p className={styles.empty}>{t('studyExamPeriodsEmpty')}</p>
                : (
                    <ul className={styles.list}>
                        {periods.map(p => (
                            <li key={p.id} className={styles.item}>
                                <span className={styles.itemLink}>
                                    <span className={styles.itemName}>{p.name}</span>
                                    <span className={styles.meta}>{periodRange(p, language)}</span>
                                </span>
                                <button type="button" className={styles.iconButton} onClick={() => setEditing(p)}
                                    aria-label={`${t('studyEditExamPeriod')}: ${p.name}`} title={t('studyEditExamPeriod')}>
                                    <Icon name="edit" size={18} />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            {editing && (
                <FormSheet onClose={() => setEditing(null)}>
                    {(sheet, close) => <PeriodForm period={editing} sheet={sheet} close={close} />}
                </FormSheet>
            )}
        </section>
    );
}

function PeriodForm({ period, sheet, close }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const nameRef = useRef(null);
    useFocusOnArrival(nameRef);
    const [name, setName] = useState(period.name ?? '');
    const [startsOn, setStartsOn] = useState(period.startsOn ?? '');
    const [endsOn, setEndsOn] = useState(period.endsOn ?? '');
    const { run, busy, error, setError } = useSubmit(async (fn) => {
        await fn();
        close();
    });

    const submit = (e) => {
        e.preventDefault();
        if (!name.trim() || !startsOn || !endsOn) return setError(t('studyError_invalid_input'));
        if (endsOn < startsOn) return setError(t('studyError_endsOn'));
        run(() => dispatch(saveExamPeriod(period.id ?? null, { name: name.trim(), startsOn, endsOn })));
    };

    return (
        <SheetForm sheet={sheet} close={close} title={t(period.id ? 'studyEditExamPeriod' : 'studyAddExamPeriod')} onSubmit={submit} error={error} busy={busy}
            extra={period.id && (
                <button type="button" className={styles.btn} disabled={busy} onClick={() => run(() => dispatch(deleteExamPeriod(period.id)))}>
                    {t('studyExamPeriodDelete')}
                </button>
            )}>
            <label className={own.field}>
                <span className={own.label}>{t('studyExamPeriodName')}</span>
                <input ref={nameRef} type="text" value={name} maxLength={NAME_MAX} placeholder={t('studyExamPeriodNamePlaceholder')}
                    onChange={(e) => { setName(e.target.value); setError(null); }} />
            </label>
            <div className={own.two}>
                <label className={own.field}>
                    <span className={own.label}>{t('studyExamPeriodFrom')}</span>
                    <input type="date" value={startsOn} onChange={(e) => { setStartsOn(e.target.value); setError(null); }} />
                </label>
                <label className={own.field}>
                    <span className={own.label}>{t('studyExamPeriodTo')}</span>
                    <input type="date" value={endsOn} min={startsOn || undefined} onChange={(e) => { setEndsOn(e.target.value); setError(null); }} />
                </label>
            </div>
        </SheetForm>
    );
}
