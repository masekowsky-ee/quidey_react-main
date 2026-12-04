import { Link } from 'react-router-dom';
import { formatGrade } from '../../features/study/grades';
import { useTranslation } from '../../i18n/useTranslation';
import styles from './Study.module.css';

// Every subject's grades on one screen: written, oral and the subject's grade (those two by its
// written share), and the plain mean of the subject grades. Only subjects with a grade are listed.
export default function ReportCard({ subjects }) {
    const { t, language } = useTranslation();
    const graded = subjects.filter(s => s.final?.avg != null);
    if (graded.length === 0) return null;
    const overall = graded.reduce((sum, s) => sum + s.final.avg, 0) / graded.length;

    return (
        <section className={styles.group} aria-labelledby="report-card-title" data-tip="study-report-card">
            <h2 id="report-card-title" className={styles.sectionTitle}>{t('reportCardTitle')}</h2>
            <div className={styles.reportWrap}>
                <table className={styles.report}>
                    <thead>
                        <tr>
                            <th scope="col">{t('reportCardSubject')}</th>
                            <th scope="col">{t('gradeKind_written')}</th>
                            <th scope="col">{t('gradeKind_oral')}</th>
                            <th scope="col">{t('reportCardGrade')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {graded.map(s => (
                            <tr key={s.id}>
                                <th scope="row"><Link to={`/study/${s.id}`}>{s.emoji && <span aria-hidden="true">{s.emoji} </span>}{s.name}</Link></th>
                                <td>{formatGrade(s.exam?.avg, language)}</td>
                                <td>{formatGrade(s.other?.avg, language)}</td>
                                <td><strong>{formatGrade(s.final.avg, language)}</strong></td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr>
                            <th scope="row" colSpan={3}>{t('reportCardAverage')}</th>
                            <td><strong>{formatGrade(overall, language)}</strong></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </section>
    );
}
