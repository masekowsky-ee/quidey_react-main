import { useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { deleteSemester, saveSemester } from '../../features/study/study';
import { useFocusOnArrival } from '../../features/layout/dragDismiss';
import { useTranslation } from '../../i18n/useTranslation';
import { FormSheet } from '../QuickAdd.jsx';
import SheetForm from './SheetForm.jsx';
import { useSubmit } from './useSubmit.js';
import styles from './Study.module.css';
import own from './GoalSheet.module.css';

const NAME_MAX = 60;

// Add or edit a semester (university mode): name, optional days; archive (takes its subjects along) and delete sit in it.
export default function SemesterSheet({ semester, onClose }) {
    return (
        <FormSheet onClose={onClose}>
            {(sheet, close) => <SemesterForm semester={semester} sheet={sheet} close={close} />}
        </FormSheet>
    );
}

function SemesterForm({ semester, sheet, close }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const nameRef = useRef(null);
    useFocusOnArrival(nameRef);
    const [name, setName] = useState(semester.name ?? '');
    const [startsOn, setStartsOn] = useState(semester.startsOn ?? '');
    const [endsOn, setEndsOn] = useState(semester.endsOn ?? '');
    const { run, busy, error, setError } = useSubmit(async (fn) => {
        await fn();
        close();
    });

    const submit = (e) => {
        e.preventDefault();
        if (!name.trim()) return setError(t('studyError_invalid_input'));
        if (startsOn && endsOn && endsOn < startsOn) return setError(t('studyError_endsOn'));
        run(() => dispatch(saveSemester(semester.id ?? null, { name: name.trim(), startsOn: startsOn || null, endsOn: endsOn || null })));
    };

    return (
        <SheetForm sheet={sheet} close={close} title={t(semester.id ? 'studyEditSemester' : 'studyAddSemester')} onSubmit={submit} error={error} busy={busy}
            extra={semester.id && (
                <>
                    <button type="button" className={styles.btn} disabled={busy}
                        onClick={() => run(() => dispatch(saveSemester(semester.id, { archived: !semester.archived })))}>
                        {t(semester.archived ? 'studySemesterUnarchive' : 'studySemesterArchive')}
                    </button>
                    <button type="button" className={styles.btn} disabled={busy} onClick={() => run(() => dispatch(deleteSemester(semester.id)))}>
                        {t('studySemesterDelete')}
                    </button>
                </>
            )}>
            <label className={own.field}>
                <span className={own.label}>{t('studySemesterName')}</span>
                <input ref={nameRef} type="text" value={name} maxLength={NAME_MAX} placeholder={t('studySemesterNamePlaceholder')}
                    onChange={(e) => { setName(e.target.value); setError(null); }} />
            </label>
            <div className={own.two}>
                <label className={own.field}>
                    <span className={own.label}>{t('studySemesterFrom')}</span>
                    <input type="date" value={startsOn} onChange={(e) => { setStartsOn(e.target.value); setError(null); }} />
                </label>
                <label className={own.field}>
                    <span className={own.label}>{t('studySemesterTo')}</span>
                    <input type="date" value={endsOn} min={startsOn || undefined} onChange={(e) => { setEndsOn(e.target.value); setError(null); }} />
                </label>
            </div>
        </SheetForm>
    );
}
