import { useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { deleteGrade, fetchStudySettings, saveGrade } from '../../features/study/study';
import { GRADE_RANGE, formatGrade, parseGrade } from '../../features/study/grades';
import { useFocusOnArrival } from '../../features/layout/dragDismiss';
import { fill, toInputDate } from '../../features/helperFunction';
import { useTranslation } from '../../i18n/useTranslation';
import { FormSheet } from '../QuickAdd.jsx';
import SheetForm from './SheetForm.jsx';
import { useSubmit } from './useSubmit.js';
import { useStudyLoad } from './useStudyLoad.js';
import ui from '../ui.module.css';
import styles from './Study.module.css';
import own from './GoalSheet.module.css';

const NAME_MAX = 100;

// A grade without a goal (an oral grade, a quiz, a homework check) in a subject: name, written or
// oral, the grade in the account's scale and its day. grade: the one to change, else a new one.
export default function GradeEntrySheet({ subjectId, grade = null, onClose }) {
    return (
        <FormSheet onClose={onClose}>
            {(sheet, close) => <GradeEntryForm subjectId={subjectId} grade={grade} sheet={sheet} close={close} />}
        </FormSheet>
    );
}

function GradeEntryForm({ subjectId, grade, sheet, close }) {
    const { t, language } = useTranslation();
    const dispatch = useDispatch();
    const scale = useSelector(state => state.study.settings?.gradeScale) ?? 'points';
    useStudyLoad((d) => [d(fetchStudySettings())]);
    const nameRef = useRef(null);
    useFocusOnArrival(nameRef);
    const [name, setName] = useState(grade?.name ?? '');
    const [kind, setKind] = useState(grade?.kind ?? 'oral');
    const [value, setValue] = useState(grade ? formatGrade(grade.grade, language) : '');
    const [day, setDay] = useState(grade?.day ?? toInputDate(new Date()));
    // saving and deleting share the busy flag and the error line
    const { run, busy, error, setError } = useSubmit(async (job) => {
        await job();
        close();
    });
    const [min, max] = GRADE_RANGE[scale];

    const submit = (e) => {
        e.preventDefault();
        const number = parseGrade(value, scale);
        if (!name.trim() || !day) {
            setError(t('studyError_invalid_input'));
            return;
        }
        if (number == null) {
            setError(fill(t('studyGradeInvalid'), { min, max }));
            return;
        }
        run(() => dispatch(saveGrade(grade?.id ?? null, { ...(grade ? {} : { subjectId }), name: name.trim(), kind, grade: number, day })));
    };

    return (
        <SheetForm sheet={sheet} close={close} title={t(grade ? 'gradeEdit' : 'gradeAdd')} onSubmit={submit} error={error} busy={busy}
            extra={grade && <button type="button" className={styles.btn} disabled={busy} onClick={() => run(() => dispatch(deleteGrade(grade.id)))}>{t('gradeDelete')}</button>}>
            <label className={own.field}>
                <span className={own.label}>{t('gradeName')}</span>
                <input ref={nameRef} type="text" value={name} maxLength={NAME_MAX} placeholder={t('gradeNamePlaceholder')}
                    onChange={(e) => { setName(e.target.value); setError(null); }} />
            </label>
            <div className={ui.segmented} role="radiogroup" aria-label={t('gradeKind')}>
                {['written', 'oral'].map(option => (
                    <button key={option} type="button" role="radio" aria-checked={kind === option}
                        className={kind === option ? ui.segmentActive : undefined} onClick={() => setKind(option)}>
                        {t(`gradeKind_${option}`)}
                    </button>
                ))}
            </div>
            <div className={own.two}>
                <label className={own.field}>
                    <span className={own.label}>{t(`studyGradeLabel_${scale}`)}</span>
                    <input type="text" inputMode="decimal" value={value} maxLength={5}
                        onChange={(e) => { setValue(e.target.value); setError(null); }} />
                </label>
                <label className={own.field}>
                    <span className={own.label}>{t('gradeDay')}</span>
                    <input type="date" value={day} onChange={(e) => { setDay(e.target.value); setError(null); }} />
                </label>
            </div>
        </SheetForm>
    );
}
