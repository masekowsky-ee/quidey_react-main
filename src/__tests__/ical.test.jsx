import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { makeStore } from './helpers/store'
import { apiFetch } from '../features/api/api'
import { setLanguage } from '../features/settings/settingsAction'
import { icalLessonsToEntries, rememberIcalStatus } from '../features/ical/ical'
import IcalSettings from '../components/ical/IcalSettings'
import Settings from '../components/Settings'

vi.mock('../features/api/api', async (importOriginal) => ({
    ...(await importOriginal()),
    apiFetch: vi.fn(),
}))

const CONNECTED = { available: true, connected: true, host: 'uni.example.org', lastSyncedAt: '2026-11-09T09:00:00.000Z', lastError: null }
const call = (path, method) => apiFetch.mock.calls.find(([url, o]) => url === path && (o?.method ?? 'GET') === method)

describe('lectures as calendar entries', () => {
    it('read-only lesson entries, apart from Untis ids, never cancelled or changed', () => {
        expect(icalLessonsToEntries([{ id: 5, day: '2026-11-19', start: '10:15', end: '11:45', subject: 'Analysis I', room: 'HS 1' }])).toEqual([
            expect.objectContaining({
                id: 'lesson-ical-5', kind: 'event', name: 'Analysis I', due: '2026-11-19', due_time: '10:15', duration_minutes: 90,
                location: 'HS 1', lesson: expect.objectContaining({ status: 'normal', info: '' }),
            }),
        ])
        expect(icalLessonsToEntries(undefined)).toEqual([])
    })
})

describe('the iCal link in the settings', () => {
    let answers
    beforeEach(() => {
        rememberIcalStatus(null)
        answers = { status: { available: true, connected: false } }
        apiFetch.mockReset()
        apiFetch.mockImplementation(async (url, options = {}) => {
            const method = options.method ?? 'GET'
            if (url === '/api/ical' && method === 'GET') return answers.status
            if (url === '/api/ical' && method === 'PUT') {
                const { url: link } = JSON.parse(options.body)
                if (link.includes('localhost')) throw Object.assign(new Error('no'), { code: 'ICAL_BLOCKED', status: 400 })
                return CONNECTED
            }
            if (url === '/api/ical/sync') return { ...CONNECTED, lastError: 'ICAL_UNREACHABLE' }
            if (url === '/api/ical' && method === 'DELETE') return null
            return {}
        })
    })

    const open = async () => {
        const store = makeStore()
        store.dispatch(setLanguage('de'))
        await act(async () => { render(<Provider store={store}><IcalSettings /></Provider>) })
    }

    it('pastes the link, connects and shows where from', async () => {
        await open()
        expect(screen.getByRole('button', { name: 'Verbinden' })).toBeDisabled()
        fireEvent.change(screen.getByLabelText('iCal-Link deines Stundenplans'), { target: { value: ' webcal://uni.example.org/plan.ics ' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Verbinden' })) })
        expect(JSON.parse(call('/api/ical', 'PUT')[1].body)).toEqual({ url: 'webcal://uni.example.org/plan.ics' })
        expect(screen.getByText('Verbunden mit uni.example.org')).toBeInTheDocument()
        expect(screen.getByText(/Zuletzt aktualisiert/)).toBeInTheDocument()
    })

    it('a refused link says why', async () => {
        await open()
        fireEvent.change(screen.getByLabelText('iCal-Link deines Stundenplans'), { target: { value: 'https://localhost/x.ics' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Verbinden' })) })
        expect(screen.getByRole('alert')).toHaveTextContent(/nicht erreichbar/)
        expect(screen.getByLabelText('iCal-Link deines Stundenplans')).toBeInTheDocument()
    })

    it('not set up on this server: says so', async () => {
        answers.status = { available: false, connected: false }
        await open()
        expect(screen.getByText(/noch nicht eingerichtet/)).toBeInTheDocument()
    })

    it('a sync that failed shows the error; removing asks once and deletes', async () => {
        answers.status = CONNECTED
        await open()
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Jetzt aktualisieren' })) })
        expect(screen.getByText(/gerade nicht erreichbar/)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Entfernen' }))
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Wirklich entfernen?' })) })
        expect(call('/api/ical', 'DELETE')).toBeTruthy()
        expect(screen.getByLabelText('iCal-Link deines Stundenplans')).toBeInTheDocument()
    })
})

describe('settings: the iCal card only in university mode', () => {
    beforeEach(() => {
        Element.prototype.scrollIntoView = vi.fn()
        rememberIcalStatus(null)
    })

    const renderWith = async (studyMode) => {
        apiFetch.mockReset()
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/tester/study/settings') return { studyMode }
            if (url === '/api/ical') return { connected: false }
            return {}
        })
        const store = makeStore()
        store.dispatch(setLanguage('de'))
        await act(async () => { render(<Provider store={store}><MemoryRouter initialEntries={['/settings']}><Settings /></MemoryRouter></Provider>) })
    }

    it('university: the iCal card instead of Untis', async () => {
        await renderWith('university')
        expect(screen.getAllByRole('heading', { name: 'Vorlesungsplan' }).length).toBeGreaterThan(0)
        expect(screen.queryByRole('heading', { name: 'Stundenplan (Untis)' })).toBeNull()
    })

    it('school: Untis, no iCal card', async () => {
        await renderWith('school')
        expect(screen.queryByRole('heading', { name: 'Vorlesungsplan' })).toBeNull()
        expect(call('/api/ical', 'GET')).toBeUndefined()
    })
})
