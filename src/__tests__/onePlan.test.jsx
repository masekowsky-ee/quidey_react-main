import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import rootReducer from '../features/rootReducer'
import { apiFetch } from '../features/api/api';
import { SET_ACCESS, LOGIN_SUCCESS } from '../features/auth/authActionTypes'
import { selectHasAssistant, selectHasMax } from '../features/pro/pro'
import ProPage from '../components/pro/ProPage'
import Admin from '../components/Admin'
import ProfileView from '../components/ProfileView'

vi.mock('../features/api/api', async (importOriginal) => ({
    ...(await importOriginal()),
    apiFetch: vi.fn(),
}))

const BILLING = {
    active: false, gift: false, until: null, subscription: null, canManageStripe: false,
    stripe: true, play: false, prices: { currency: 'EUR', monthly: 3.99, yearly: 33 }, playAccountId: 'a'.repeat(64),
}

function makeStore(access = {}) {
    const store = configureStore({ reducer: rootReducer })
    store.dispatch({ type: LOGIN_SUCCESS, payload: { token: 'tok', username: 'me' } })
    store.dispatch({ type: SET_ACCESS, payload: { isPro: true, accessMode: 'beta', ...access } })
    return store
}

function renderPro(store) {
    return render(
        <Provider store={store}>
            <MemoryRouter initialEntries={['/pro']}>
                <Routes><Route path="*" element={<ProPage />} /></Routes>
            </MemoryRouter>
        </Provider>
    )
}

beforeEach(() => {
    apiFetch.mockReset()
    localStorage.clear()
})

describe('one plan: access state', () => {
    it('selectHasMax and selectHasAssistant follow Pro; a tester has the assistant too', () => {
        const store = makeStore()
        expect(selectHasMax(store.getState())).toBe(false)
        expect(selectHasAssistant(store.getState())).toBe(false)
        store.dispatch({ type: SET_ACCESS, payload: { isPro: true, pro: { active: true, gift: false, until: '2027-01-01T00:00:00Z' } } })
        expect(selectHasMax(store.getState())).toBe(true)
        expect(selectHasAssistant(store.getState())).toBe(true)
        store.dispatch({ type: SET_ACCESS, payload: { isPro: true, isTester: true, pro: { active: false } } })
        expect(selectHasMax(store.getState())).toBe(false)
        expect(selectHasAssistant(store.getState())).toBe(true)
    })
})

describe('one plan: the plans page', () => {
    it('shows only Pro, 3,99 € a month or 33 € a year, and says what the AI gives', async () => {
        apiFetch.mockImplementation(async (url) => (url === '/api/billing' ? BILLING : {}))
        await act(async () => { renderPro(makeStore()) })
        expect(screen.getAllByRole('radiogroup')).toHaveLength(1)
        const pro = screen.getByRole('radiogroup', { name: 'Pro' })
        expect(within(pro).getByRole('radio', { name: /Monatlich/ })).toHaveTextContent('3,99')
        expect(within(pro).getByRole('radio', { name: /Jährlich/ })).toHaveTextContent('33,00')
        expect(screen.getByText(/KI-Assistent: bis zu 20 Nachrichten am Tag/)).toBeInTheDocument()
        expect(screen.getByText(/10-mal am Tag mit dem besseren KI-Modell/)).toBeInTheDocument()
        expect(screen.queryByText(/\bMax\b/)).not.toBeInTheDocument()
    })

    it('choosing yearly posts { plan: yearly } and no tier', async () => {
        const assign = vi.fn()
        Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign } })
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/billing') return BILLING
            if (url === '/api/billing/checkout') return { url: 'https://checkout.stripe.com/c/pay/p' }
            return {}
        })
        await act(async () => { renderPro(makeStore()) })
        fireEvent.click(screen.getByRole('radio', { name: /Jährlich/ }))
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Weiter zur Bezahlung/ })) })
        const [, options] = apiFetch.mock.calls.find(([url]) => url === '/api/billing/checkout')
        expect(JSON.parse(options.body)).toEqual({ plan: 'yearly', language: 'de' })
        expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/p')
    })

    it('a subscriber sees Pro and the plan, and no upgrade offer', async () => {
        const sub = { ...BILLING, active: true, canManageStripe: true, subscription: { provider: 'stripe', tier: 'pro', plan: 'yearly', status: 'active', periodEnd: '2027-11-01T10:00:00Z', cancelAtPeriodEnd: false } }
        apiFetch.mockImplementation(async (url) => (url === '/api/billing' ? sub : {}))
        await act(async () => { renderPro(makeStore({ pro: { active: true } })) })
        expect(screen.getByText('Pro · Jährlich')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /upgraden/ })).not.toBeInTheDocument()
    })
})

describe('the old Max gift: admin toggle', () => {
    it('sends { isMax: true }', async () => {
        const user = { id: 3, username: 'u2', displayName: 'user two', email: 'b@x.de', createdAt: '2026-10-02T10:00:00Z', isPro: false, isMax: false, isAdmin: false, isTester: false, request: null }
        const calls = []
        apiFetch.mockImplementation(async (url, options = {}) => {
            calls.push({ url, method: options.method ?? 'GET', body: options.body && JSON.parse(options.body) })
            if (url === '/api/me') return { isPro: true, isAdmin: true }
            if (url === '/api/admin/requests') return []
            if (url.startsWith('/api/admin/users?')) return { users: [user], total: 1 }
            if (url === '/api/admin/users/3' && options.method === 'PATCH') return { ...user, ...JSON.parse(options.body) }
            if (url === '/api/admin/overview') return { users: 1, withAccess: 1, admins: 1, testers: 0, pendingRequests: 0, newThisWeek: 0, openSharedSessions: 0, actions: [] }
            throw new Error(`unexpected ${url}`)
        })
        const store = makeStore({ isAdmin: true })
        await act(async () => {
            render(
                <Provider store={store}>
                    <MemoryRouter initialEntries={['/admin?tab=users']}>
                        <Routes><Route path="/admin" element={<Admin />} /></Routes>
                    </MemoryRouter>
                </Provider>
            )
        })
        const row = (await screen.findByText('user two')).closest('li')
        const toggle = within(row).getByRole('switch', { name: /Max/ })
        expect(toggle).toHaveAttribute('aria-checked', 'false')
        await act(async () => { fireEvent.click(toggle) })
        expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/admin/users/3', body: { isMax: true } })
        expect(within(row).getByRole('switch', { name: /Max/ })).toHaveAttribute('aria-checked', 'true')
    })
})

describe('admins are not shown supporter texts', () => {
    const renderProfile = async (access) => {
        vi.stubEnv('VITE_PRO', 'on')
        apiFetch.mockImplementation(async (url) => (url === '/api/friends' ? [] : {}))
        const store = makeStore({ proSales: true, ...access })
        await act(async () => {
            render(<Provider store={store}><MemoryRouter initialEntries={['/profile']}><ProfileView onSignOut={() => {}} /></MemoryRouter></Provider>)
        })
    }

    it('an admin without gift or subscription sees the neutral text and no "subscription ends" hint', async () => {
        await renderProfile({ isAdmin: true, pro: { active: true, gift: false, until: null }, max: { active: true, gift: false, until: null } })
        expect(screen.getByText(/Ein-Personen-Projekt/)).toBeInTheDocument()
        expect(screen.queryByText(/Du unterstützt Quidey mit Pro/)).not.toBeInTheDocument()
        expect(screen.queryByText(/Pro-Abo endet dabei sofort/)).not.toBeInTheDocument()
    })

    it('a gifted Pro user keeps the supporter wording', async () => {
        await renderProfile({ pro: { active: true, gift: true, until: null } })
        expect(screen.getByText(/Du unterstützt Quidey mit Pro/)).toBeInTheDocument()
        expect(screen.getByText(/Pro-Abo endet dabei sofort/)).toBeInTheDocument()
    })
})

describe('checkout refused as already subscribed', () => {
    const alreadySubscribed = Object.assign(new Error('x'), { status: 409, code: 'ALREADY_SUBSCRIBED' })

    it('buying reloads billing and access and shows no generic error', async () => {
        let billingCalls = 0
        apiFetch.mockImplementation(async (url) => {
            if (url === '/api/billing') { billingCalls += 1; return billingCalls > 1 ? { ...BILLING, active: true } : BILLING }
            if (url === '/api/billing/checkout') throw alreadySubscribed
            if (url === '/api/me') return { isPro: true, pro: { active: true } }
            return {}
        })
        await act(async () => { renderPro(makeStore()) })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Weiter zur Bezahlung/ })) })
        expect(billingCalls).toBe(2)
        expect(apiFetch.mock.calls.some(([url]) => url === '/api/me')).toBe(true)
        expect(screen.queryByText(/nicht geklappt|Fehler/i)).not.toBeInTheDocument()
        expect(screen.getByText('Danke, dass du Quidey unterstützt!')).toBeInTheDocument()
    })

})
