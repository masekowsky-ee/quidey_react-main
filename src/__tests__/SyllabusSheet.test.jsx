import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { makeStore } from './helpers/store'
import { apiFetch } from '../features/api/api';
import { LOGIN_SUCCESS } from '../features/auth/authActionTypes'
import { setLanguage } from '../features/settings/settingsAction'
import { forgetAiQuota } from '../features/ai/ai'
import { syllabusTopicsFor, readGoalDraft } from '../features/study/goalDraft'
import SyllabusSheet from '../components/scan/SyllabusSheet'

vi.mock('../features/api/api', async (importOriginal) => ({
    ...(await importOriginal()),
    apiFetch: vi.fn(),
}))

const posts = (path) => apiFetch.mock.calls.filter(([url, o]) => url === path && o?.method === 'POST').map(([, o]) => JSON.parse(o.body))

function Where() {
    const { pathname, search } = useLocation()
    return <output data-testid="where">{pathname + search}</output>
}

function open() {
    const store = makeStore()
    store.dispatch(setLanguage('de'))
    store.dispatch({ type: LOGIN_SUCCESS, payload: { token: 'tok', username: 'lena' } })
    render(<Provider store={store}><MemoryRouter initialEntries={['/study']}><SyllabusSheet onClose={vi.fn()} /><Where /></MemoryRouter></Provider>)
}

describe('scanning a syllabus', () => {
    beforeEach(() => {
        forgetAiQuota()
        localStorage.clear()
        sessionStorage.clear()
        apiFetch.mockReset()
        apiFetch.mockImplementation(async (url, options = {}) => {
            const body = options.body ? JSON.parse(options.body) : null
            if (url === '/api/ai/quota') return { available: false, examPlan: { available: true, used: 0, max: 3, period: 'month' } }
            if (url === '/api/ai/scan') return { result: { subjects: [
                { name: 'Mathe', topics: ['Integrale', 'Reihen'] }, { name: 'Bio', topics: ['Zellatmung'] }, { name: 'BIO', topics: ['Genetik'] },
                { name: 'Chemie', topics: ['Säuren'] },
            ] } }
            if (url === '/api/tester/study/subjects' && !options.method) return [{ id: 1, name: 'mathe' }]
            if (url === '/api/tester/study/subjects') {
                if (body.name === 'Chemie') throw Object.assign(new Error('full'), { code: 'LIMIT_REACHED', status: 403 })
                return { id: 2, name: body.name }
            }
            return {}
        })
    })

    it('reads a picture into subjects, makes what fits, keeps the topics, and plans the exam with them', async () => {
        open()
        expect(await screen.findByText('Noch 3 von 3 KI-Plänen diesen Monat')).toBeInTheDocument()
        const picture = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'themen.pdf', { type: 'application/pdf' })
        fireEvent.change(screen.getByLabelText('Datei zum Scannen'), { target: { files: [picture] } })
        await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Themen lesen/ })) })
        // the file is read in the browser first
        await screen.findByRole('textbox', { name: 'Themen, eins pro Zeile: Bio' })
        expect(posts('/api/ai/scan')[0]).toMatchObject({ wants: ['syllabus'], source: { kind: 'pdf', name: 'themen.pdf' } })

        // the topics can be changed before anything is made
        fireEvent.change(screen.getByRole('textbox', { name: 'Themen, eins pro Zeile: Bio' }), { target: { value: 'Zellatmung\n\nFotosynthese' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Fächer anlegen' })) })

        // "Mathe" is mine already (as "mathe"), Bio is new, Chemie doesn't fit into the free plan
        expect(posts('/api/tester/study/subjects')).toEqual([{ name: 'Bio' }, { name: 'Chemie' }])
        expect(screen.getByRole('alert')).toHaveTextContent('Kein Platz mehr im Gratis-Plan für: Chemie')
        expect(syllabusTopicsFor(1)).toEqual(['Integrale', 'Reihen'])
        // "Bio" and "BIO" are one subject, made once, with both their topics
        expect(syllabusTopicsFor(2)).toEqual(['Zellatmung', 'Fotosynthese', 'Genetik'])

        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Prüfung planen (2 Themen), Mathe' })) })
        expect(readGoalDraft()).toMatchObject({ subjectId: 1, fields: { kind: 'exam', name: 'Mathe Klausur', subject: '1' }, text: 'Integrale\nReihen' })
        await vi.waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/study/1?new=goal'))
    })
})
