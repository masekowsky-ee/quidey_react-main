import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../features/rootReducer'
import { apiFetch } from '../features/api/api'
import { LOGIN_SUCCESS } from '../features/auth/authActionTypes'
import { SET_TASK_STATE } from '../features/tasks/taskActionTypes'
import NextStep from '../components/home/NextStep'
import { nextStudyTask } from '../features/study/nextStep'

vi.mock('../features/api/api', async (importOriginal) => ({ ...(await importOriginal()), apiFetch: vi.fn() }))

const study = { goalId: 10, goalName: 'Klausur', goalDue: '2099-07-01', partName: 'Thema 3', subjectName: 'Statistik II', subjectEmoji: '📊', subjectColor: 'blue' }
const session = (id, due, extra = {}) => ({
    id, name: `Thema ${id}`, due, due_time: '17:00', duration_minutes: 45, done: false, kind: 'task',
    goal_part_id: id * 10, plan_pinned: false, study, ...extra,
})
const plain = { id: 5, name: 'Wäsche', due: '2099-01-01', done: false, kind: 'task', goal_part_id: null, study: null }

beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockImplementation(async (url) => (url.endsWith('/now') ? { task: session(2, '2099-01-02') } : url === '/api/tasks' ? { tasks: [], groups: [], notes: [] } : []))
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})
afterEach(cleanup)

const open = (tasks) => {
    const store = configureStore({ reducer: rootReducer, middleware: (get) => get({ serializableCheck: false, immutableCheck: false }) })
    store.dispatch({ type: LOGIN_SUCCESS, payload: { token: 'tok', username: 'lena' } })
    store.dispatch({ type: SET_TASK_STATE, payload: { tasks, groups: [], notes: [] } })
    render(<Provider store={store}><MemoryRouter><NextStep /></MemoryRouter></Provider>)
    return store
}

describe('nextStudyTask', () => {
    it('takes the earliest open session from today on, and an overdue one only as a last resort', () => {
        const tasks = [plain, session(4, '2099-03-01'), session(3, '2099-02-01'), session(1, '2020-01-01'), session(5, '2099-02-01', { done: true })]
        expect(nextStudyTask(tasks, '2099-01-15').id).toBe(3)
        expect(nextStudyTask([session(1, '2020-01-01')], '2099-01-15').id).toBe(1)
        expect(nextStudyTask([plain], '2099-01-15')).toBeNull()
    })

    it('skips sessions of an ended or inactive goal', () => {
        const ended = session(1, '2020-01-01', { study: { ...study, goalDue: '2020-02-01' } })
        const inactive = session(2, '2099-02-01', { study: { ...study, goalActive: false } })
        expect(nextStudyTask([ended, inactive], '2099-01-15')).toBeNull()
        expect(nextStudyTask([ended, inactive, session(3, '2099-03-01')], '2099-01-15').id).toBe(3)
    })
})

describe('NextStep', () => {
    it('shows subject, exam with date and duration', () => {
        open([plain, session(2, '2099-01-02')])
        expect(screen.getByText(/Statistik II: Thema 2/)).toBeInTheDocument()
        expect(screen.getByText(/Klausur · 1\.7\.2099/)).toBeInTheDocument()
        expect(screen.getByText(/45 Min\./)).toBeInTheDocument()
        expect(document.querySelector('[data-tip="home-next-step"]')).not.toBeNull()
    })

    it('without a planned step it invites to plan an exam', () => {
        open([plain])
        expect(screen.getByRole('link', { name: 'Klausur planen' })).toHaveAttribute('href', '/study?new=goal')
    })

    it('for a visitor the invitation opens account creation instead of the locked page', () => {
        const store = open([plain])
        act(() => { store.dispatch({ type: 'LOGOUT' }) })
        const asked = vi.fn()
        window.addEventListener('quidey:open-auth', asked)
        expect(screen.queryByRole('link', { name: 'Klausur planen' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Klausur planen' }))
        window.removeEventListener('quidey:open-auth', asked)
        expect(asked.mock.calls[0][0].detail.mode).toBe('signup')
    })

    it('Start focus asks the server for the part, then puts the task in focus and starts the timer', async () => {
        const store = open([session(2, '2099-01-02')])
        fireEvent.click(screen.getByRole('button', { name: 'Fokus starten' }))
        await waitFor(() => expect(store.getState().session.timer.active).toBe(true))
        expect(apiFetch).toHaveBeenCalledWith('/api/tester/study/parts/20/now', { method: 'POST' })
        expect(store.getState().session.focusTask?.id).toBe(2)
    })
})
