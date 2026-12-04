// Settings → Planen → Vorlesungsplan (university mode): paste the course timetable's iCal link
// (features/ical/ical.js). Connected: from where, when last fetched or what went wrong,
// "Jetzt aktualisieren", "Im Kalender zeigen", "Entfernen" (deletes the link and every lecture).

import { useState } from 'react';
import { useIcalStatus, rememberIcalStatus, connectIcal, disconnectIcal, syncIcal } from '../../features/ical/ical';
import { useShowLessons, setShowLessons } from '../../features/untis/untis';
import { fill } from '../../features/helperFunction';
import { useTranslation } from '../../i18n/useTranslation';
import { localeOf } from '../../i18n/locale';
import Icon from '../icons.jsx';
import { Bone } from '../skeleton/Skeleton.jsx';
import styles from '../untis/UntisSettings.module.css';

const ERRORS = {
    ICAL_BLOCKED: 'icalErrorBlocked', ICAL_UNREACHABLE: 'icalErrorUnreachable', ICAL_TOO_LARGE: 'icalErrorTooLarge',
    ICAL_NOT_ICAL: 'icalErrorNotIcal', INVALID_INPUT: 'icalErrorInput',
};

export default function IcalSettings() {
    const { t, language } = useTranslation();
    const status = useIcalStatus();
    const show = useShowLessons();
    const [url, setUrl] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [askRemove, setAskRemove] = useState(false);

    if (!status) return <Bone h="6rem" />;
    if (status.available === false && !status.connected) return <p className={styles.muted}>{t('untisNotSetUp')}</p>;

    const run = async (job) => {
        setBusy(true);
        setError(null);
        try {
            await job();
        } catch (err) {
            setError(t(ERRORS[err.code] ?? 'icalErrorFailed'));
        } finally {
            setBusy(false);
        }
    };

    if (status.connected) {
        const when = status.lastSyncedAt
            ? new Intl.DateTimeFormat(localeOf(language), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(status.lastSyncedAt))
            : null;
        return (
            <div className={styles.box}>
                <p className={styles.connected}>
                    <Icon name="check" size={16} />
                    <span>{fill(t('icalConnected'), { host: status.host })}</span>
                </p>
                <p className={styles.muted}>
                    {status.lastError ? t(ERRORS[status.lastError] ?? 'icalErrorFailed') : when ? fill(t('untisLastSync'), { when }) : t('untisNotSyncedYet')}
                </p>
                <label className={styles.switch}>
                    <input type="checkbox" checked={show} onChange={e => setShowLessons(e.target.checked)} />
                    <span>{t('untisShowInCalendar')}</span>
                </label>
                {error && <p className={styles.error} role="alert">{error}</p>}
                <div className={styles.actions}>
                    <button type="button" className={styles.button} disabled={busy} onClick={() => run(async () => rememberIcalStatus(await syncIcal()))}>
                        {t('untisSyncNow')}
                    </button>
                    <button type="button" className={styles.danger} disabled={busy}
                        onBlur={() => setAskRemove(false)}
                        onClick={() => {
                            if (!askRemove) { setAskRemove(true); return; }
                            run(async () => { await disconnectIcal(); rememberIcalStatus({ connected: false }); setAskRemove(false); });
                        }}>
                        {askRemove ? t('icalRemoveSure') : t('icalRemove')}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.box}>
            <input className={styles.url} type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…/…ics" data-tip="ical-link" aria-label={t('icalLabel')} />
            <p className={styles.muted}>{t('icalHint')}</p>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <div className={styles.actions}>
                <button type="button" className={styles.primary} disabled={busy || !url.trim()}
                    onClick={() => run(async () => { rememberIcalStatus(await connectIcal(url.trim())); setUrl(''); })}>
                    {busy ? t('untisConnecting') : t('untisConnect')}
                </button>
            </div>
        </div>
    );
}
