import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Provider } from 'react-redux'
import { makeStore } from './helpers/store'
import { apiFetch } from '../features/api/api';
import { SET_ACCESS } from '../features/auth/authActionTypes'
import { playPlans, buyInPlay, restorePlayPurchases, managePlaySubscription, PLAY_PRODUCTS } from '../features/pro/pro'
import ProPage from '../components/pro/ProPage'

const { billing } = vi.hoisted(() => ({
    billing: { getPlans: vi.fn(), purchase: vi.fn(), restore: vi.fn(), manage: vi.fn() },
}))

vi.mock('@capacitor/core', async (importOriginal) => ({
    ...(await importOriginal()),
    registerPlugin: () => billing,
}))
vi.mock('../features/native/native', async (importOriginal) => ({
    ...(await importOriginal()),
    isNativeApp: () => true,
}))
vi.mock('../features/api/api', async (importOriginal) => ({
    ...(await importOriginal()),
    apiFetch: vi.fn(),
}))

const PRO_TOKEN = 'pro-token-aaaaaaaaaa'
const OTHER_TOKEN = 'pro-token-bbbbbbbbbb'
const PLANS = [{ basePlanId: 'monthly', price: '3,99 €', offerToken: 'o-pro-m' }, { basePlanId: 'yearly', price: '33,00 €', offerToken: 'o-pro-y' }]
const BILLING = { active: false, gift: false, subscription: null, stripe: false, play: true, playAccountId: 'a'.repeat(64) }

beforeEach(() => {
    apiFetch.mockReset()
    for (const fn of Object.values(billing)) fn.mockReset()
    billing.getPlans.mockImplementation(async ({ productId }) => ({ plans: productId === 'quidey_pro' ? PLANS : [] }))
    billing.restore.mockResolvedValue({ purchases: [] })
    billing.manage.mockResolvedValue({})
    localStorage.clear()
})

const postedTokens = () => apiFetch.mock.calls.filter(([url]) => url === '/api/billing/play').map(([, options]) => JSON.parse(options.body))

describe('Google Play: one product', () => {
    it('names only quidey_pro', () => {
        expect(PLAY_PRODUCTS).toEqual({ pro: 'quidey_pro' })
    })

    it('fetches the plans of quidey_pro', async () => {
        expect(await playPlans()).toEqual({ monthly: { price: '3,99 €', offerToken: 'o-pro-m' }, yearly: { price: '33,00 €', offerToken: 'o-pro-y' } })
        expect(billing.getPlans).toHaveBeenLastCalledWith({ productId: 'quidey_pro' })
    })

    it('plans are null when Play can\'t say', async () => {
        billing.getPlans.mockRejectedValue(new Error('no Play'))
        expect(await playPlans()).toBeNull()
    })

    it('buying purchases quidey_pro without an old token and hands only the token to the server', async () => {
        apiFetch.mockResolvedValue({ active: true })
        billing.purchase.mockResolvedValue({ purchaseToken: PRO_TOKEN })
        expect(await buyInPlay('yearly', 'o-pro-y', 'acct')).toEqual({ active: true })
        expect(billing.purchase).toHaveBeenCalledWith({ productId: 'quidey_pro', offerToken: 'o-pro-y', accountId: 'acct' })
        expect(postedTokens()).toEqual([{ purchaseToken: PRO_TOKEN }])
    })

    it('a closed purchase sheet posts nothing', async () => {
        billing.purchase.mockResolvedValue({})
        expect(await buyInPlay('monthly', 'o-pro-m', 'acct')).toBeNull()
        expect(postedTokens()).toEqual([])
    })

    it('restore hands every token of quidey_pro over and counts what the server accepted', async () => {
        billing.restore.mockResolvedValue({ purchases: [{ purchaseToken: PRO_TOKEN }, { purchaseToken: OTHER_TOKEN }, {}] })
        apiFetch.mockImplementation(async (url, options) => { if (JSON.parse(options.body).purchaseToken === OTHER_TOKEN) throw new Error('refused'); return {} })
        expect(await restorePlayPurchases()).toEqual({ found: 2, accepted: 1 })
        expect(billing.restore).toHaveBeenCalledWith({ productId: 'quidey_pro' })
    })

    it('restore with an unreadable Play finds nothing', async () => {
        billing.restore.mockRejectedValue(new Error('boom'))
        expect(await restorePlayPurchases()).toEqual({ found: 0, accepted: 0 })
    })

    it('manage opens quidey_pro', async () => {
        await managePlaySubscription()
        expect(billing.manage).toHaveBeenLastCalledWith({ productId: 'quidey_pro' })
    })
})

function renderPage(access = {}) {
    const store = makeStore()
    store.dispatch({ type: SET_ACCESS, payload: { isPro: true, accessMode: 'beta', ...access } })
    render(
        <Provider store={store}>
            <MemoryRouter initialEntries={['/pro']}><ProPage /></MemoryRouter>
        </Provider>
    )
}

describe('Google Play: the Pro page in the app', () => {
    it('shows Pro with Play\'s prices, no Max and no Stripe, and buys the chosen plan', async () => {
        apiFetch.mockImplementation(async (url) => (url === '/api/billing' ? BILLING : { active: true }))
        billing.purchase.mockResolvedValue({ purchaseToken: PRO_TOKEN })
        await act(async () => { renderPage() })
        expect(screen.getByRole('heading', { name: 'Pro' })).toBeInTheDocument()
        expect(screen.getByText(/33,00 €/)).toBeInTheDocument()
        expect(screen.queryByText(/\bMax\b/)).not.toBeInTheDocument()
        expect(screen.queryByText(/Stripe/)).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('radio', { name: /Monatlich/ }))
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Mit Google Play abonnieren/ })) })
        expect(billing.purchase).toHaveBeenCalledWith({ productId: 'quidey_pro', offerToken: 'o-pro-m', accountId: 'a'.repeat(64) })
        expect(postedTokens()).toEqual([{ purchaseToken: PRO_TOKEN }])
    })

    it('restore tells the truth: found but not accepted is an error, not "restored"', async () => {
        apiFetch.mockImplementation(async (url) => { if (url === '/api/billing') return BILLING; throw new Error('down') })
        billing.restore.mockResolvedValue({ purchases: [{ purchaseToken: PRO_TOKEN }] })
        await act(async () => { renderPage() })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Käufe wiederherstellen' })) })
        expect(screen.getByRole('status')).toHaveTextContent(/nicht geklappt/)
        expect(screen.queryByText('Deine Käufe sind wiederhergestellt.')).not.toBeInTheDocument()
    })

    it('a Play subscriber manages quidey_pro and is offered no upgrade', async () => {
        const active = { ...BILLING, active: true, subscription: { provider: 'play', tier: 'pro', plan: 'yearly', status: 'active', periodEnd: '2027-11-01T10:00:00Z', cancelAtPeriodEnd: false } }
        apiFetch.mockImplementation(async (url) => (url === '/api/billing' ? active : {}))
        await act(async () => { renderPage({ pro: { active: true } }) })
        expect(screen.queryByRole('button', { name: /upgraden/ })).not.toBeInTheDocument()
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Abo verwalten' })) })
        expect(billing.manage).toHaveBeenCalledWith({ productId: 'quidey_pro' })
    })
})
