import { useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
    fetchSemesters, fetchStudySettings, saveSubject, selectIsUniversity, selectSemesters, selectStudySettings,
} from '../../features/study/study';
import { formatGrade } from '../../features/study/grades';
import { useFocusOnArrival } from '../../features/layout/dragDismiss';
import { fill } from '../../features/helperFunction';
import { useTranslation } from '../../i18n/useTranslation';
import { FormSheet } from '../QuickAdd.jsx';
import SheetForm from './SheetForm.jsx';
import { useSubmit } from './useSubmit.js';
import { useStudyLoad } from './useStudyLoad.js';
import TaskColorPicker from '../task/TaskColorPicker.jsx';
import own from './GoalSheet.module.css';

const SUBJECT_NAME_MAX = 60;
const EMOJI_MAX = 16;

// Edit a subject (spec §5): name, emoji, colour (the task colours); in university mode also its
// semester and credits. Only what changed is sent; a new colour also recolours the subject's planned sessions (server).
export default function SubjectEditSheet({ subject, onClose }) {
    return (
        <FormSheet onClose={onClose}>
            {(sheet, close) => <SubjectForm subject={subject} sheet={sheet} close={close} />}
        </FormSheet>
    );
}

// '7,5' / '7.5' -> 7.5, '' -> null; undefined when it isn't 0-60 in steps of 0.1
function parseCredits(text) {
    const clean = text.trim().replace(',', '.');
    if (!clean) return null;
    const value = Number(clean);
    return /^\d+(\.\d)?$/.test(clean) && value <= 60 ? value : undefined;
}

function SubjectForm({ subject, sheet, close }) {
    const { t, language } = useTranslation();
    const isUniversity = useSelector(selectIsUniversity);
    const semesters = useSelector(selectSemesters);
    const studySettings = useSelector(selectStudySettings);
    // the mode may not be known yet when the subject page was opened directly; semesters follow once it is
    useStudyLoad((d) => [!studySettings && d(fetchStudySettings()), isUniversity && d(fetchSemesters())], isUniversity);
    // an archived semester stays pickable only for the subject already in it
    const pickable = semesters.filter(m => !m.archived || m.id === subject.semesterId);
    const [semesterId, setSemesterId] = useState(subject.semesterId == null ? '' : String(subject.semesterId));
    const [credits, setCredits] = useState(subject.credits == null ? '' : formatGrade(subject.credits, language));
    // its own written share in percent; empty = the one from the settings
    const [weight, setWeight] = useState(subject.writtenWeight == null ? '' : String(subject.writtenWeight));
    const dispatch = useDispatch();
    const nameRef = useRef(null);
    useFocusOnArrival(nameRef);
    const [name, setName] = useState(subject.name);
    const [emoji, setEmoji] = useState(subject.emoji ?? '');
    const [color, setColor] = useState(subject.color ?? null);
    const { run: save, busy, error, setError } = useSubmit(async (change) => {
        await dispatch(saveSubject(subject.id, change));
        close();
    }, (err, errorText) => (err.code === 'subject_exists' ? t('studySubjectExists') : errorText(err)));

    const submit = (e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) {
            setError(t('studyError_invalid_input'));
            return;
        }
        const change = {};
        if (trimmed !== subject.name) change.name = trimmed;
        if ((emoji.trim() || null) !== (subject.emoji ?? null)) change.emoji = emoji.trim() || null;
        if (color !== (subject.color ?? null)) change.color = color;
        const ownWeight = weight.trim() === '' ? null : Number(weight);
        if (ownWeight !== null && !(/^\d+$/.test(weight.trim()) && ownWeight <= 100)) {
            setError(t('gradeShareInvalid'));
            return;
        }
        if (ownWeight !== (subject.writtenWeight ?? null)) change.writtenWeight = ownWeight;
        if (isUniversity) {
            const pickedSemester = semesterId ? Number(semesterId) : null;
            if (pickedSemester !== (subject.semesterId ?? null)) change.semesterId = pickedSemester;
            const parsed = parseCredits(credits);
            if (parsed === undefined) {
                setError(t('studyError_credits'));
                return;
            }
            if (parsed !== (subject.credits ?? null)) change.credits = parsed;
        }
        if (Object.keys(change).length === 0) {
            close();
            return;
        }
        save(change);
    };

    return (
        <SheetForm sheet={sheet} close={close} title={t('studyEditSubject')} onSubmit={submit} error={error} busy={busy}>
            <div className={own.two}>
                <label className={own.field}>
                    <span className={own.label}>{t('studySubjectName')}</span>
                    <input ref={nameRef} type="text" value={name} maxLength={SUBJECT_NAME_MAX} onChange={(e) => { setName(e.target.value); setError(null); }} />
                </label>
                <label className={own.field}>
                    <span className={own.label}>{t('studySubjectEmoji')}</span>
                    <input type="text" value={emoji} maxLength={EMOJI_MAX} onChange={(e) => setEmoji(e.target.value)} />
                </label>
            </div>
            {isUniversity && (
                <div className={own.two}>
                    <label className={own.field}>
                        <span className={own.label}>{t('studySemesterPick')}</span>
                        <select value={semesterId} onChange={(e) => setSemesterId(e.target.value)}>
                            <option value="">{t('studyNoSemester')}</option>
                            {pickable.map(m => <option key={m.id} value={String(m.id)}>{m.name}</option>)}
                        </select>
                    </label>
                    <label className={own.field}>
                        <span className={own.label}>{t('studyCredits')}</span>
                        <input type="text" inputMode="decimal" value={credits} onChange={(e) => { setCredits(e.target.value); setError(null); }} />
                    </label>
                </div>
            )}
            <label className={own.field}>
                <span className={own.label}>{t('gradeShareLabel')}</span>
                <input type="text" inputMode="numeric" value={weight} maxLength={3}
                    placeholder={fill(t('gradeShareDefault'), { n: studySettings?.gradeWrittenWeight ?? 50 })}
                    onChange={(e) => { setWeight(e.target.value); setError(null); }} />
            </label>
            <TaskColorPicker value={color} onChange={setColor} />
        </SheetForm>
    );
}
