// Quidey Pro: the one paid plan, for heavier AI use, and the way to support the development
// (3,99 € a month or 33 € a year; Pro and Max were merged into it). Web: Stripe (checkout and customer portal pages, GET/POST /api/billing…). Android app:
// Google Play Billing through the app's plugin "QuideyBilling" (android/…/BillingPlugin.java):
// Google Play only allows its own billing for that, and the app never points to another way.
//
// What Pro means, from the server (/api/me → state.auth.access): pro { active, gift, until } (max is the old Max, now the same as pro);
// accessMode 'beta' (testers, Pro and admins get in) or 'open' (everybody, with the free plan's
// limits: access.limits / access.usage; null for Pro, testers and admins).
import { registerPlugin } from '@capacitor/core';
import { useSelector } from 'react-redux';
import { selectAccess } from '../auth/tester';
import { apiFetch, CACHE_MEDIUM, LIMIT_EVENT } from '../api/api';
import { isNativeApp } from '../native/native';

// The prices as shown (the real ones live at Stripe / in the Play Console: keep them the same)
export const PRICES = { monthly: 3.99, yearly: 33 };
export const yearlySaves = () => Math.round((PRICES.monthly * 12 - PRICES.yearly) * 100) / 100;
export const yearlySavesPercent = () => Math.round((yearlySaves() / (PRICES.monthly * 12)) * 100);
export const yearlyPerMonth = () => Math.floor((PRICES.yearly / 12) * 100) / 100;

export const formatEuro = (value, language) => new Intl.NumberFormat(language === 'en' ? 'en-IE' : 'de-DE', { style: 'currency', currency: 'EUR' }).format(value);

// The subscription in Google Play (base plans 'monthly' and 'yearly')
export const PLAY_PRODUCTS = { pro: 'quidey_pro' };
const PRODUCT = PLAY_PRODUCTS.pro;
const QuideyBilling = registerPlugin('QuideyBilling');

// In the app, Google Play sells it; on the web, Stripe
export const sellsThroughPlay = () => isNativeApp();

// GET /api/billing: { active, gift, until, subscription, canManageStripe, stripe, play, prices, playAccountId }
export const fetchBilling = () => apiFetch('/api/billing', { cacheMs: CACHE_MEDIUM });

// Web: on to Stripe's checkout page for 'monthly' | 'yearly' (leaves the page)
export async function startCheckout(plan, language) {
    const { url } = await apiFetch('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ plan, language }) });
    window.location.assign(url);
}

// Web: Stripe's customer portal (plan, payment method, invoices, cancel)
export async function openPortal() {
    const { url } = await apiFetch('/api/billing/portal', { method: 'POST' });
    window.location.assign(url);
}

// App: the plans as Google Play sells them, with Play's own prices in the person's currency:
// { monthly: { price, offerToken }, yearly: { price, offerToken } } (null when Play can't say, {}
// when the product has no plans)
export async function playPlans() {
    try {
        const { plans } = await QuideyBilling.getPlans({ productId: PRODUCT });
        return Object.fromEntries((plans ?? []).map((plan) => [plan.basePlanId, { price: plan.price, offerToken: plan.offerToken }]));
    } catch {
        return null;
    }
}

const sendPlayToken = (purchaseToken) => apiFetch('/api/billing/play', { method: 'POST', body: JSON.stringify({ purchaseToken }) });

// App: buys a plan in Google Play and hands the purchase to the server, which checks it with Google
// (only the token goes). Resolves the new status, or null when the purchase was closed without buying.
export async function buyInPlay(plan, offerToken, accountId) {
    const result = await QuideyBilling.purchase({ productId: PRODUCT, offerToken, accountId });
    if (!result?.purchaseToken) return null;
    return sendPlayToken(result.purchaseToken);
}

// App: purchases Google Play knows on this phone are handed over again (another device, a new
// install, a purchase whose answer got lost). Resolves { found, accepted }: how many tokens Play
// knows and how many the server accepted. Quietly { 0, 0 } outside the app.
export async function restorePlayPurchases() {
    const none = { found: 0, accepted: 0 };
    if (!isNativeApp()) return none;
    let tokens;
    try {
        const { purchases } = await QuideyBilling.restore({ productId: PRODUCT });
        tokens = new Set((purchases ?? []).map((purchase) => purchase?.purchaseToken).filter(Boolean));
    } catch {
        return none;
    }
    let accepted = 0;
    for (const token of tokens) {
        try {
            await sendPlayToken(token);
            accepted += 1;
        } catch { /* counted as not accepted */ }
    }
    return { found: tokens.size, accepted };
}

// App: Google Play's page of my subscription (change, cancel)
export function managePlaySubscription() {
    return QuideyBilling.manage({ productId: PRODUCT }).catch(() => {});
}

// Fired by apiFetch when the free plan is full: { limit, max } (App shows LimitDialog)
export { LIMIT_EVENT };

// The former Max, now the same as Pro (paid, gifted, or as an admin)
export const selectHasMax = (state) => Boolean(state.auth.access.pro?.active);

// May I use the AI assistant? Pro, or a tester (a few messages a day, the server counts them).
export const selectHasAssistant = (state) => Boolean(state.auth.access.pro?.active || state.auth.access.isTester);

// Do I really support Quidey (a gift, or a running paid subscription)? pro.active is also true for
// admins, who count as Pro without a gift or a subscription: they are not shown "thank you" texts.
export const selectIsSupporter = (state) => {
    const { pro, max, isAdmin } = state.auth.access;
    if (!pro?.active) return false;
    if (!isAdmin) return true;
    const running = (until) => Boolean(until) && new Date(until) > new Date();
    return Boolean(pro.gift || max?.gift || running(pro.until) || running(max?.until));
};

// My plan in short: { pro, limited, limits, usage, accessMode }
export function usePlan() {
    const access = useSelector(selectAccess);
    return {
        pro: Boolean(access.pro?.active),
        limited: Boolean(access.limits),
        limits: access.limits,
        usage: access.usage,
        accessMode: access.accessMode,
    };
}
