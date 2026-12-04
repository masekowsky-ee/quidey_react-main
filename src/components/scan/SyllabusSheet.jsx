// "Themenliste scannen" (Lernen): a photo or PDF of a topic list read by the AI (POST /api/ai/scan wants syllabus,
// one AI plan of the exam_plan allowance, open to free accounts too) → subjects with their topics, edited here,
// then made through the subject route (one of mine with the same name is used instead). The topics wait per
// subject in goalDraft.js until "Prüfung planen" opens the new-goal sheet with them.

import { useId, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useAiQuota, left } from '../../features/ai/ai';
import { filesToSource, scanMaterial } from '../../features/ai/scan';
import { fetchSubjects, saveSubject, findSubject, subjectName } from '../../features/study/study';
import { keepSyllabusTopics, draftExamWithTopics } from '../../features/study/goalDraft';
import { fill } from '../../features/helperFunction';
import { hhmm } from '../../features/calendar/calendar';
import { useTranslation } from '../../i18n/useTranslation';
import { useStudyError } from '../study/studyUi';
import Dialog from '../Dialog.jsx';
import Icon from '../icons.jsx';
import styles from './ScanSheet.module.css';

const TOPICS_MAX = 60;
const topicLines = (text) => [...new Set(text.split('\n').map(line => line.trim()).filter(Boolean))].slice(0, TOPICS_MAX);

export default function SyllabusSheet({ onClose }) {
    const titleId = useId();
    const closeRef = useRef(null);
    return (
        <Dialog onClose={onClose} labelledBy={titleId} initialFocus={closeRef} backdropClassName={styles.backdrop} className={styles.sheet}>
            {(dismiss) => <SyllabusForm dismiss={dismiss} titleId={titleId} closeRef={closeRef} />}
        </Dialog>
    );
}

function SyllabusForm({ dismiss, titleId, closeRef }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const errorText = useStudyError();
    const examPlan = useAiQuota()?.examPlan;
    const plansLeft = left(examPlan);
    const reset = examPlan?.resetsAt ? new Date(examPlan.resetsAt) : null;

    const [files, setFiles] = useState([]);
    const [step, setStep] = useState('pick');
    const [error, setError] = useState(null);
    // [{ keep, name, topics (text, one per line) }]
    const [found, setFound] = useState([]);
    // after making: { made: [{ id, name, topics }], noRoom: [name] }
    const [result, setResult] = useState(null);

    const change = (i, changes) => setFound(prev => prev.map((subject, j) => (j === i ? { ...subject, ...changes } : subject)));
    // two found subjects of the same name (any case) would be made twice: the second one's topics join the first's
    const chosen = Object.values(found
        .filter(subject => subject.keep && subjectName(subject.name) && topicLines(subject.topics).length > 0)
        .reduce((byName, subject) => {
            const key = subjectName(subject.name).toLowerCase();
            byName[key] = byName[key] ? { ...byName[key], topics: `${byName[key].topics}\n${subject.topics}` } : subject;
            return byName;
        }, {}));

    async function read() {
        setError(null);
        let source;
        try {
            source = await filesToSource(files);
        } catch (err) {
            setError(t(`scanError_${err.code ?? 'SCAN_FILE_TYPE'}`));
            return;
        }
        setStep('reading');
        try {
            const { subjects } = await scanMaterial({ wants: ['syllabus'], source });
            setFound(subjects.map(subject => ({ keep: true, name: subject.name.slice(0, 60), topics: subject.topics.join('\n') })));
            setStep('preview');
        } catch (err) {
            setStep('pick');
            setError(err.code === 'QUOTA_REACHED' ? null
                : err.code === 'SCAN_TOO_LONG' ? t('scanError_SCAN_TOO_LONG')
                    : t('syllabusFailed'));
        }
    }

    async function make() {
        setStep('making');
        setError(null);
        const made = [];
        const noRoom = [];
        try {
            const mine = await dispatch(fetchSubjects());
            for (const subject of chosen) {
                const topics = topicLines(subject.topics);
                const same = findSubject(mine, subject.name);
                if (same?.archived) await dispatch(saveSubject(same.id, { archived: false }));
                let id = same?.id;
                // once the free plan is full, only subjects I already have can take topics
                if (id == null && noRoom.length === 0) {
                    try {
                        id = (await dispatch(saveSubject(null, { name: subjectName(subject.name) }))).id;
                    } catch (err) {
                        if (err.code !== 'LIMIT_REACHED') throw err;
                    }
                }
                if (id == null) { noRoom.push(subjectName(subject.name)); continue; }
                keepSyllabusTopics(id, topics);
                made.push({ id, name: subjectName(subject.name), topics });
            }
            setResult({ made, noRoom });
            setStep('done');
        } catch (err) {
            // what was made stays; the rest can be tried again
            setFound(prev => prev.map(subject => (made.some(m => m.name === subjectName(subject.name)) ? { ...subject, keep: false } : subject)));
            setStep('preview');
            setError(errorText(err));
        }
    }

    const planExam = (subject) => {
        draftExamWithTopics(subject.id, subject.topics, `${subject.name} ${t('studyKind_exam')}`.slice(0, 200));
        dismiss(() => navigate(`/study/${subject.id}?new=goal`));
    };

    return (
        <>
            <div className={styles.head} data-sheet-drag>
                <h2 id={titleId} className={styles.headTitle}>{t('syllabusScan')}</h2>
                <button type="button" ref={closeRef} className={styles.close} onClick={() => dismiss()} aria-label={t('close')}>
                    <Icon name="close" size={18} />
                </button>
            </div>

            {(step === 'pick' || step === 'reading') &&
                <div className={styles.body}>
                    <p className={styles.notice}>{t('syllabusHint')}</p>
                    <label className={styles.drop}>
                        <Icon name="image" size={20} />
                        <span>{files.length ? files.map(file => file.name).join(', ') : t('scanFileHint')}</span>
                        <input type="file" accept="application/pdf,image/*" multiple className={styles.fileInput}
                            aria-label={t('scanFileLabel')} onChange={e => setFiles([...e.target.files])} />
                    </label>
                    <p className={styles.notice}>{t('scanNotice')}</p>
                    {error && <p className={styles.error} role="alert">{error}</p>}
                    {examPlan && plansLeft === 0 &&
                        <p className={styles.error}>{fill(t(`studyAiPlanNoneLeft_${examPlan.period}`), { time: reset ? hhmm(reset) : '0:00' })}</p>}
                    <button type="button" className={styles.primary} onClick={read} disabled={files.length === 0 || plansLeft === 0 || step === 'reading'}>
                        <Icon name="brain" size={16} />
                        <span>{step === 'reading' ? t('syllabusReading') : t('syllabusStart')}</span>
                        {examPlan && plansLeft > 0 && <span className={styles.left}>{fill(t(`studyAiPlanLeft_${examPlan.period}`), { n: plansLeft, max: examPlan.max })}</span>}
                    </button>
                </div>}

            {(step === 'preview' || step === 'making') &&
                <section className={styles.body} aria-label={t('syllabusFound')}>
                    {found.map((subject, i) =>
                        <div key={i} className={styles.part}>
                            <label className={styles.partHead}>
                                <input type="checkbox" checked={subject.keep} onChange={() => change(i, { keep: !subject.keep })} />
                                <span>{t('syllabusKeepSubject')}</span>
                            </label>
                            {subject.keep && <>
                                <div className={styles.planFields}>
                                    <label>
                                        <span>{t('syllabusSubjectName')}</span>
                                        <input type="text" value={subject.name} maxLength={60} onChange={e => change(i, { name: e.target.value })} />
                                    </label>
                                </div>
                                <textarea className={styles.text} rows={Math.min(8, Math.max(3, topicLines(subject.topics).length))} value={subject.topics}
                                    aria-label={`${t('syllabusTopics')}: ${subject.name}`} placeholder={t('syllabusTopics')}
                                    onChange={e => change(i, { topics: e.target.value })} />
                            </>}
                        </div>)}
                    {error && <p className={styles.error} role="alert">{error}</p>}
                    <div className={styles.actions}>
                        <button type="button" className={styles.secondary} onClick={() => { setStep('pick'); setFound([]); }}>{t('scanBack')}</button>
                        <button type="button" className={styles.primary} onClick={make} disabled={step === 'making' || chosen.length === 0}>
                            {step === 'making' ? t('syllabusMaking') : t('syllabusKeep')}
                        </button>
                    </div>
                </section>}

            {step === 'done' && result &&
                <section className={styles.body} aria-label={t('syllabusFound')}>
                    {result.made.length > 0 && <p className={styles.notice}>{t('syllabusMade')}</p>}
                    {result.made.map(subject =>
                        <div key={subject.id} className={styles.part}>
                            <p className={styles.partTitle}><Icon name="book" size={16} /> {subject.name}</p>
                            <button type="button" className={styles.secondary} onClick={() => planExam(subject)}
                                aria-label={`${fill(t('syllabusPlanExam'), { n: subject.topics.length })}, ${subject.name}`}>
                                {fill(t('syllabusPlanExam'), { n: subject.topics.length })}
                            </button>
                        </div>)}
                    {result.noRoom.length > 0 && <p className={styles.error} role="alert">{fill(t('syllabusNoRoom'), { names: result.noRoom.join(', ') })}</p>}
                    <div className={styles.actions}>
                        <button type="button" className={styles.primary} onClick={() => dismiss()}>{t('close')}</button>
                    </div>
                </section>}
        </>
    );
}
