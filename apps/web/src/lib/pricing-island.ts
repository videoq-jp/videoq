import { API_URL } from './apiConfig';
import { planPurchaseAction } from '@/application/plan-purchase';

// The pricing document's browser half (issue #2010 follow-up). It mirrors PricingPage.tsx
// without React: the markup and every translated string are rendered at build time, and this
// module only fills prices and limits and decides which prepared control to show.

export type Interval = 'month' | 'year';
export type PricingLocale = 'ja' | 'en';
export interface Plan {
  code: 'free' | 'basic' | 'pro';
  interval: Interval | null;
  lookup_key: string | null;
  unit_amount: number;
  currency: 'jpy' | 'usd';
  entitlements: { storage_limit_gb: number; processing_limit_minutes: number; ai_answers_limit: number; monthly_upload_limit_gb: number; youtube_imports_limit?: number };
}
export type CardAction = 'signup' | 'loading' | 'unavailable' | 'current' | 'portal-manage' | 'portal-change' | 'checkout';

/** The placeholder the build puts where a limit's number goes. */
export const LIMIT_SLOT = '%v';

export function formatPrice(amount: number, currency: 'jpy' | 'usd', locale: PricingLocale): string {
  return new Intl.NumberFormat(locale === 'ja' ? 'ja-JP' : 'en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    currencyDisplay: currency === 'usd' ? 'code' : 'symbol',
  }).format(currency === 'usd' ? amount / 100 : amount);
}

/** Free is always listed; paid plans only for the selected billing interval. */
export function visiblePlans(plans: readonly Plan[], interval: Interval): Plan[] {
  return plans.filter(plan => plan.code === 'free' || plan.interval === interval);
}

export interface AccountState {
  /** `session` is null once known signed-out; undefined while it is still loading. */
  session: unknown;
  /** `account` is null when unavailable and undefined while loading; its plan code may be absent. */
  account: { planCode: string | undefined } | null | undefined;
}

/** Which prepared control a plan card shows; the same branches as PricingPage. */
export function cardAction(state: AccountState, plan: Pick<Plan, 'code'>): CardAction {
  if (state.session === null) return 'signup';
  if (state.session === undefined || state.account === undefined) return 'loading';
  if (state.account === null) return 'unavailable';
  const current = state.account.planCode;
  const action = planPurchaseAction(current, plan.code);
  if (action === 'current') return 'current';
  if (action === 'portal') return plan.code === current ? 'portal-manage' : 'portal-change';
  return 'checkout';
}

export function signupHref(plan: Pick<Plan, 'code'>, locale: PricingLocale, interval: Interval): string {
  if (plan.code === 'free') return '/signup';
  return `/signup?next=${encodeURIComponent(`${locale === 'en' ? '/en' : ''}/pricing?interval=${interval}`)}`;
}

/** A signed-in cookie session still counts only while it has not expired (see useAuthSession). */
export function activeSession(body: unknown, now = Date.now()): unknown {
  const session = body as { user?: unknown; session?: { expiresAt?: unknown } } | null;
  if (!session?.user) return null;
  const expires = Date.parse(String(session.session?.expiresAt));
  return expires > now ? session : null;
}

type Fetch = typeof fetch;
const trpcUrl = (procedure: string) => `${API_URL.replace(/\/+$/, '')}/trpc/${procedure}`;
const authUrl = () => `${API_URL.replace(/\/api\/?$/, '').replace(/\/+$/, '') || location.origin}/api/auth/get-session`;

async function trpcResult<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null) as { result?: { data?: T }; error?: unknown } | null;
  if (!response.ok || !body?.result || body.result.data === undefined) throw new Error('pricing request failed');
  return body.result.data;
}

export async function fetchPlans(locale: PricingLocale, fetchFn: Fetch = fetch): Promise<Plan[]> {
  const input = encodeURIComponent(JSON.stringify({ locale }));
  return trpcResult(await fetchFn(`${trpcUrl('billing.plans')}?input=${input}`, { credentials: 'include', headers: { 'Accept-Language': locale } }));
}

/** The signed-in session, or null when signed out. A failed lookup throws. */
export async function fetchSession(fetchFn: Fetch = fetch): Promise<unknown> {
  const response = await fetchFn(authUrl(), { credentials: 'include' });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('session lookup failed');
  return activeSession(await response.json().catch(() => null));
}

export async function fetchAccount(locale: PricingLocale, fetchFn: Fetch = fetch): Promise<{ planCode: string | undefined }> {
  const data = await trpcResult<{ plan_code?: string }>(await fetchFn(trpcUrl('account.me'), { credentials: 'include', headers: { 'Accept-Language': locale } }));
  return { planCode: data.plan_code };
}

/** Starts checkout or opens the billing portal, resolving to the URL to go to. */
export async function requestBillingUrl(procedure: 'billing.checkout' | 'billing.portal', input: object, locale: PricingLocale, fetchFn: Fetch = fetch): Promise<string> {
  const data = await trpcResult<{ url: string }>(await fetchFn(trpcUrl(procedure), {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Accept-Language': locale },
    body: JSON.stringify(input),
  }));
  return data.url;
}
