// The course timetable from an iCal link, university mode (backend ical.js): the university
// counterpart to Untis. Set up in Settings → Planen → Vorlesungsplan; the calendar shows the
// lectures like Untis lessons (features/untis/untis.js): read-only, hidden with the same switch (untisShow).

import { useEffect, useState } from 'react';
import { apiFetch, CACHE_MEDIUM } from '../api/api';
import { sharedResource } from '../sharedResource';
import { lessonsToEntries } from '../untis/untis';

const fetchIcalStatus = () => apiFetch('/api/ical', { cacheMs: CACHE_MEDIUM });
export const connectIcal = (url) => apiFetch('/api/ical', { method: 'PUT', body: JSON.stringify({ url }) });
export const disconnectIcal = () => apiFetch('/api/ical', { method: 'DELETE' });
export const syncIcal = () => apiFetch('/api/ical/sync', { method: 'POST' });
const fetchIcalLessons = (from, to) => apiFetch(`/api/ical/lessons?from=${from}&to=${to}`, { cacheMs: CACHE_MEDIUM });

// lectures as lesson entries: ids apart from Untis lessons, and never cancelled or changed
export const icalLessonsToEntries = (lessons) =>
    lessonsToEntries((lessons ?? []).map(lesson => ({ ...lesson, id: `ical-${lesson.id}`, status: 'normal', info: '' })));

// the link's state, asked once while the app runs, only in university mode
const icalStatus = sharedResource(fetchIcalStatus, { retryEmpty: true });
export const rememberIcalStatus = (next) => icalStatus.set(next, { loaded: true });
export const useIcalStatus = icalStatus.useValue;

// the lectures from `from` to `to` (YYYY-MM-DD, ≤ 62 days) as calendar entries; [] while off,
// not connected or loading; the status is only asked while enabled. Asked again every few minutes while shown.
export function useIcalLessons(enabled, from, to) {
    const connected = useIcalStatus(enabled)?.connected;
    const [entries, setEntries] = useState([]);
    const on = Boolean(enabled && connected);
    useEffect(() => {
        if (!on) return undefined;
        let live = true;
        const load = () => fetchIcalLessons(from, to)
            .then(answer => { if (live) setEntries(icalLessonsToEntries(answer?.lessons)); })
            .catch(() => {});
        load();
        const id = setInterval(load, 5 * 60 * 1000);
        return () => { live = false; clearInterval(id); };
    }, [on, from, to]);
    return on ? entries : [];
}
