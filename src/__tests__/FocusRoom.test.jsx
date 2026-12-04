import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { makeStore } from './helpers/store'
import { apiFetch } from '../features/api/api';
import { SET_TASK_STATE } from '../features/tasks/taskActionTypes'
import { setFocusTask, setTimer } from '../features/session/sessionAction'
import FocusRoom from '../components/focus/FocusRoom.jsx'

vi.mock('../features/api/api', async (importOriginal) => ({
    ...(await importOriginal()),
    apiFetch: vi.fn(),
}))

const essay = { id: 7, name: 'Essay', done: false, due: null, prio: 1, description: null, group_ids: [] }
let notes, collections

const DESKTOP = '(min-width: 1100px)'
const wide = (on) => { window.matchMedia = (query) => ({ matches: on && query === DESKTOP, media: query, addEventListener() {}, removeEventListener() {} }) }

function mockApi() {
    notes = []
    collections = []
    apiFetch.mockImplementation(async (url, options = {}) => {
        const body = options.body ? JSON.parse(options.body) : undefined
        if (url === '/api/notebook' && !options.method) return structuredClone(notes)
        if (url === '/api/tester/collections' && !options.method) return structuredClone(collections)
        if (url === '/api/notebook' && options.method === 'POST') {
            const note = { id: 40 + notes.length, title: body.title ?? '', body: body.body ?? '', taskId: body.taskId ?? null, pinned: false,
                archived: false, attachments: [], updatedAt: new Date().toISOString(), createdAt: new Date().toISOString() }
            notes.unshift(note)
            return structuredClone(note)
        }
        if (url.startsWith('/api/notebook/') && options.method === 'PUT') {
            const note = notes.find(n => n.id === Number(url.split('/').pop()))
            Object.assign(note, body)
            return structuredClone(note)
        }
        return {}
    })
}

async function renderRoom() {
    const store = makeStore()
    store.dispatch({ type: SET_TASK_STATE, payload: { tasks: [essay], groups: [], notes: [] } })
    await act(async () => {
        render(<Provider store={store}><MemoryRouter initialEntries={['/focus']}><FocusRoom /></MemoryRouter></Provider>)
    })
    return store
}

beforeEach(() => {
    localStorage.clear()
    apiFetch.mockReset()
    mockApi()
})

describe('Fokusraum: goal, timer, notes', () => {
    beforeEach(() => wide(true))
    afterEach(() => { delete window.matchMedia })

    it('shows the three steps; everything else waits behind the focus settings', async () => {
        await renderRoom()
        expect(screen.getByRole('textbox', { name: 'Was willst du schaffen?' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'start timer' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'In dieser Sitzung notieren' })).toBeInTheDocument()
        for (const hidden of ['Gedankenparkplatz', 'Fokus-Geräusche', 'Lernmethode']) {
            expect(screen.queryByText(hidden)).not.toBeInTheDocument()
        }

        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Fokus-Einstellungen' })) })
        const sheet = screen.getByRole('dialog', { name: 'Fokus-Einstellungen' })
        for (const shown of ['Gedankenparkplatz', 'Fokus-Geräusche', 'Lernmethode', 'Pomodoro-Längen']) {
            expect(within(sheet).getByText(shown)).toBeInTheDocument()
        }
    })

    it('the task chip picks the task in focus', async () => {
        const store = await renderRoom()
        fireEvent.change(screen.getByRole('combobox', { name: 'Aufgabe' }), { target: { value: '7' } })
        expect(store.getState().session.focusTask).toMatchObject({ id: 7, name: 'Essay' })
    })

    it('writing in the waiting notes makes a note named after the goal, about the task in focus', async () => {
        const store = await renderRoom()
        await act(async () => { store.dispatch(setFocusTask(essay)) })
        fireEvent.change(screen.getByRole('textbox', { name: 'Was willst du schaffen?' }), { target: { value: 'Kapitel 4 zusammenfassen' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'In dieser Sitzung notieren' })) })

        const posted = apiFetch.mock.calls.find(([url, o]) => url === '/api/notebook' && o?.method === 'POST')
        expect(JSON.parse(posted[1].body)).toMatchObject({ title: 'Kapitel 4 zusammenfassen', taskId: 7 })
        const text = await screen.findByRole('textbox', { name: 'Text der Notiz' }, { timeout: 5000 })
        await waitFor(() => expect(document.activeElement).toBe(text))
    })

    it('the same goal on the same day opens the same note again', async () => {
        await renderRoom()
        fireEvent.change(screen.getByRole('textbox', { name: 'Was willst du schaffen?' }), { target: { value: 'Vokabeln' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'In dieser Sitzung notieren' })) })
        const posts = () => apiFetch.mock.calls.filter(([url, o]) => url === '/api/notebook' && o?.method === 'POST').length
        expect(posts()).toBe(1)

        document.body.innerHTML = ''
        await renderRoom()
        expect(screen.queryByRole('button', { name: 'In dieser Sitzung notieren' })).not.toBeInTheDocument()
        expect(posts()).toBe(1)
    })
})

describe('Fokusraum: staying in it', () => {
    it('calm mode: while the round runs the only way out is "Zurück zur App"', async () => {
        const store = await renderRoom()
        expect(screen.queryByRole('link', { name: 'Zurück zur App' })).not.toBeInTheDocument()
        act(() => { store.dispatch(setTimer(25 * 60000, true)) })
        expect(screen.getByRole('link', { name: 'Zurück zur App' })).toHaveAttribute('href', '/')
        act(() => { store.dispatch(setTimer(20 * 60000, false)) })
        expect(screen.queryByRole('link', { name: 'Zurück zur App' })).not.toBeInTheDocument()
    })

    it('calm mode can be switched off in the focus settings', async () => {
        const store = await renderRoom()
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Fokus-Einstellungen' })) })
        const calm = within(screen.getByRole('dialog', { name: 'Fokus-Einstellungen' })).getByRole('checkbox', { name: 'Ablenkungen ausblenden, solange der Timer läuft' })
        expect(calm).toBeChecked()
        fireEvent.click(calm)
        expect(localStorage.getItem('focusCalm')).toBe('off')
        act(() => { store.dispatch(setTimer(25 * 60000, true)) })
        expect(screen.queryByRole('link', { name: 'Zurück zur App' })).not.toBeInTheDocument()
    })

    it("the break's recap says whether the round went without time elsewhere (where that can be told)", async () => {
        window.matchMedia = (query) => ({ matches: query === '(pointer: fine)', media: query, addEventListener() {}, removeEventListener() {} })
        localStorage.setItem('focusAway', JSON.stringify({ day: new Date().toDateString(), count: 0, ms: 0, round: { count: 0, ms: 0 }, lastRound: { count: 0, ms: 0 } }))
        const store = await renderRoom()
        act(() => {
            store.dispatch({ type: 'SET_TIMER_MODE', payload: 'pomodoro' })
        })
        act(() => { store.dispatch({ type: 'SET_POMODORO', payload: { phase: 'short', round: 1 } }) })
        expect(await screen.findByText('Ohne Ablenkung')).toBeInTheDocument()
    })
})

describe('Fokusraum: the workspace', () => {
    afterEach(() => { delete window.matchMedia })

    const withCollection = () => {
        notes.push({ id: 50, title: 'Formelsammlung', body: '', taskId: null, pinned: false, archived: false, attachments: [], updatedAt: '2026-12-01T10:00:00Z', createdAt: '2026-12-01T10:00:00Z' })
        collections.push({ id: 3, name: 'Klausur Mathe', emoji: null, color: null, description: '', subjectId: null, goals: [], plannedTaskIds: [],
            items: [{ kind: 'task', id: 7, addedAt: '2026-12-01' }, { kind: 'note', id: 50, addedAt: '2026-12-01' }] })
    }

    it('wide: timer, collection and editor side by side; a pane closes, comes back and moves', async () => {
        wide(true)
        await renderRoom()
        const names = () => screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent).filter(n => ['Timer', 'Sammlung', 'Bearbeiten'].includes(n))
        expect(names()).toEqual(['Timer', 'Sammlung', 'Bearbeiten'])
        expect(screen.getAllByRole('separator')).toHaveLength(2)

        fireEvent.click(screen.getByRole('button', { name: 'Schließen: Sammlung' }))
        expect(names()).toEqual(['Timer', 'Bearbeiten'])
        expect(JSON.parse(localStorage.getItem('focusLayout')).hidden).toEqual(['collection'])
        fireEvent.click(screen.getByRole('button', { name: 'Nach links: Bearbeiten' }))
        expect(names()).toEqual(['Bearbeiten', 'Timer'])
        fireEvent.click(screen.getByRole('button', { name: 'Sammlung' }))
        expect(names()).toEqual(['Bearbeiten', 'Sammlung', 'Timer'])
    })

    it('a collection\'s task goes into focus and a note opens as a tab in the editor', async () => {
        wide(true)
        withCollection()
        const store = await renderRoom()
        const pane = await screen.findByRole('region', { name: 'Sammlung' })
        expect(within(pane).getByRole('combobox', { name: 'Sammlung' })).toHaveValue('3')
        fireEvent.click(within(pane).getByRole('button', { name: 'Essay fokussieren' }))
        expect(store.getState().session.focusTask).toMatchObject({ id: 7 })

        await act(async () => { fireEvent.click(await within(pane).findByRole('button', { name: 'Formelsammlung' })) })
        const editor = screen.getByRole('region', { name: 'Bearbeiten' })
        expect(within(editor).getByRole('tab', { name: /Formelsammlung/ })).toHaveAttribute('aria-selected', 'true')
        expect(await within(editor).findByRole('textbox', { name: 'Text der Notiz' }, { timeout: 5000 })).toBeInTheDocument()

        fireEvent.click(within(pane).getByRole('button', { name: 'Essay' }))
        expect(within(editor).getByRole('tab', { name: /Essay/ })).toHaveAttribute('aria-selected', 'true')
        fireEvent.click(within(editor).getByRole('button', { name: 'Essay schließen' }))
        expect(within(editor).getByRole('tab', { name: /Formelsammlung/ })).toHaveAttribute('aria-selected', 'true')
    })

    it('narrow: one area at a time, the timer as a slim bar over the others', async () => {
        wide(false)
        await renderRoom()
        expect(screen.getByRole('button', { name: 'start timer' })).toBeInTheDocument()
        await act(async () => { fireEvent.click(screen.getByRole('tab', { name: 'Bearbeiten' })) })
        expect(await screen.findByRole('button', { name: 'In dieser Sitzung notieren' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Groß zeigen' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Groß zeigen' }))
        expect(screen.queryByRole('button', { name: 'In dieser Sitzung notieren' })).not.toBeInTheDocument()
    })
})
