/* eslint-disable no-restricted-syntax, testing-library/no-node-access -- the static document's hidden controls are addressed by their data-* hooks, which are the contract with pricing-island-dom.ts */
// The suite's global mock returns translation keys; this document must carry the real text.
vi.mock('react-i18next', async () => await vi.importActual('react-i18next'));

import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { fireEvent, waitFor } from '@testing-library/react';
import i18n, { i18nReady } from '@/i18n/config';
import { PricingDocument } from '@/components/PricingDocument';
import { initPricing } from './pricing-island-dom';

const entitlements = { storage_limit_gb: 5, processing_limit_minutes: 120, ai_answers_limit: 300, monthly_upload_limit_gb: 20 };
const catalog = [
  { code: 'free', interval: null, lookup_key: null, unit_amount: 0, currency: 'jpy', entitlements },
  { code: 'basic', interval: 'month', lookup_key: 'basic_month', unit_amount: 1480, currency: 'jpy', entitlements },
  { code: 'basic', interval: 'year', lookup_key: 'basic_year', unit_amount: 14800, currency: 'jpy', entitlements },
  { code: 'pro', interval: 'month', lookup_key: 'pro_month', unit_amount: 4980, currency: 'jpy', entitlements },
  { code: 'pro', interval: 'year', lookup_key: 'pro_year', unit_amount: 49800, currency: 'jpy', entitlements },
];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const trpc = (data: unknown) => json({ result: { data } });
const session = () => json({ user: { id: 'u' }, session: { expiresAt: new Date(Date.now() + 3_600_000).toISOString() } });

interface World { session?: () => Response; account?: () => Response; plans?: () => Response; billing?: (url: string) => Response }
async function setup(world: World, { locale = 'ja', search = '' } = {}) {
  document.documentElement.lang = locale;
  await i18nReady;
  const translations = i18n.cloneInstance({ lng: locale });
  await translations.changeLanguage(locale);
  document.body.innerHTML = renderToStaticMarkup(<I18nextProvider i18n={translations}><PricingDocument /></I18nextProvider>);
  const requests: string[] = [];
  const bodies: Record<string, unknown> = {};
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    requests.push(url);
    if (typeof init?.body === 'string') bodies[url.split('/trpc/')[1]] = JSON.parse(init.body);
    if (url.includes('/api/auth/get-session')) return (world.session ?? (() => json(null)))();
    if (url.includes('billing.plans')) return (world.plans ?? (() => trpc(catalog)))();
    if (url.includes('account.me')) return (world.account ?? (() => trpc({ plan_code: 'free' })))();
    return (world.billing ?? (() => trpc({ url: 'https://billing.example/next' })))(url);
  });
  const assign = vi.fn();
  initPricing(document, { fetchFn: fetchFn, assign, location: { search } });
  return { fetchFn, assign, requests, bodies };
}
const card = (code: string) => document.querySelector<HTMLElement>(`[data-plan="${code}"]`)!;
const shown = (code: string, action: string) => !card(code).querySelector<HTMLElement>(`[data-action="${action}"]`)!.hidden;
const visibleCards = () => [...document.querySelectorAll<HTMLElement>('[data-plan]')].filter(item => !item.hidden).map(item => item.dataset.plan);
const ready = () => waitFor(() => expect(document.querySelector<HTMLElement>('[data-pricing-cards]')!.hidden).toBe(false));

afterEach(() => { document.body.innerHTML = ''; document.documentElement.lang = ''; });

it('fills prices and limits from the catalog and offers sign-up when signed out', async () => {
  await setup({});
  await ready();
  await waitFor(() => expect(shown('basic', 'signup')).toBe(true));
  expect(visibleCards()).toEqual(['free', 'basic', 'pro']);
  expect(card('basic').querySelector('[data-price]')!.textContent).toBe('￥1,480/月');
  expect(card('free').querySelector('[data-price]')!.textContent).toBe('¥0');
  // The optional YouTube import limit stays hidden when the catalog omits it.
  expect([...card('basic').querySelectorAll('li')].filter(item => !item.hidden).map(item => item.textContent)).toEqual([
    'ストレージ 5 GB', '文字起こし 120 分/月', '自動回答 300 回/月', '月間アップロード 20 GB',
  ]);
  expect(card('free').querySelector<HTMLAnchorElement>('[data-action="signup"]')!.getAttribute('href')).toBe('/signup');
  expect(card('pro').querySelector<HTMLAnchorElement>('[data-action="signup"]')!.getAttribute('href')).toBe('/signup?next=%2Fpricing%3Finterval%3Dmonth');
  expect(document.querySelector('[data-pricing-loading]')!.hasAttribute('hidden')).toBe(true);
});

it('switches the billing interval without another request', async () => {
  const { requests } = await setup({});
  await ready();
  await waitFor(() => expect(shown('basic', 'signup')).toBe(true));
  const before = requests.length;
  fireEvent.click(document.querySelector<HTMLInputElement>('input[value="year"]')!);
  expect(card('basic').querySelector('[data-price]')!.textContent).toBe('￥14,800/年');
  expect(card('pro').querySelector<HTMLAnchorElement>('[data-action="signup"]')!.getAttribute('href')).toBe('/signup?next=%2Fpricing%3Finterval%3Dyear');
  expect(requests).toHaveLength(before);
});

it('honors ?interval=year and shows the canceled-checkout notice for ?billing=cancel', async () => {
  await setup({}, { search: '?interval=year&billing=cancel' });
  await ready();
  expect(card('pro').querySelector('[data-price]')!.textContent).toBe('￥49,800/年');
  expect(document.querySelector<HTMLInputElement>('input[value="year"]')!.checked).toBe(true);
  expect(document.querySelector<HTMLElement>('[data-pricing-canceled]')!.hidden).toBe(false);
});

it('renders English text and currency for English documents', async () => {
  await setup({}, { locale: 'en' });
  await ready();
  expect([...card('pro').querySelectorAll('li')].map(item => item.textContent)[1]).toBe('120 transcription minutes / month');
  expect(card('pro').querySelector<HTMLAnchorElement>('[data-action="signup"]')!.getAttribute('href')).toBe('/signup?next=%2Fen%2Fpricing%3Finterval%3Dmonth');
});

it('lets a free account subscribe: checkout posts the lookup key and follows the returned URL', async () => {
  const { assign, bodies } = await setup({ session });
  await ready();
  await waitFor(() => expect(shown('basic', 'checkout')).toBe(true));
  expect(shown('free', 'current')).toBe(true);
  expect(card('free').classList.contains('border-blue-900')).toBe(true);
  expect(card('basic').classList.contains('border-blue-900')).toBe(false);
  fireEvent.click(card('basic').querySelector('[data-action="checkout"]')!);
  await waitFor(() => expect(assign).toHaveBeenCalledWith('https://billing.example/next'));
  expect(bodies['billing.checkout']).toEqual({ lookupKey: 'basic_month', locale: 'ja' });
});

it('sends paying accounts to the billing portal', async () => {
  const { assign, bodies } = await setup({ session, account: () => trpc({ plan_code: 'basic' }) });
  await ready();
  await waitFor(() => expect(shown('basic', 'portal-manage')).toBe(true));
  expect(shown('pro', 'portal-change')).toBe(true);
  expect(shown('free', 'portal-change')).toBe(true);
  expect(card('basic').classList.contains('border-blue-900')).toBe(true);
  fireEvent.click(card('pro').querySelector('[data-action="portal-change"]')!);
  await waitFor(() => expect(assign).toHaveBeenCalledWith('https://billing.example/next'));
  expect(bodies['billing.portal']).toEqual({ locale: 'ja' });
});

it('reports a failed purchase and lets the visitor try again', async () => {
  let fail = true;
  const { assign } = await setup({ session, billing: () => fail ? json({ error: {} }, 500) : trpc({ url: 'https://billing.example/retry' }) });
  await ready();
  await waitFor(() => expect(shown('basic', 'checkout')).toBe(true));
  const button = card('basic').querySelector<HTMLButtonElement>('[data-action="checkout"]')!;
  fireEvent.click(button);
  await waitFor(() => expect(document.querySelector<HTMLElement>('[data-pricing-action-error]')!.hidden).toBe(false));
  expect(assign).not.toHaveBeenCalled();
  expect(button.disabled).toBe(false);
  fail = false;
  fireEvent.click(button);
  await waitFor(() => expect(assign).toHaveBeenCalledWith('https://billing.example/retry'));
  expect(document.querySelector<HTMLElement>('[data-pricing-action-error]')!.hidden).toBe(true);
});

it('shows an error and retries when the catalog cannot be loaded', async () => {
  let ok = false;
  await setup({ plans: () => ok ? trpc(catalog) : new Response('<html>', { status: 502 }) });
  await waitFor(() => expect(document.querySelector<HTMLElement>('[data-pricing-error]')!.hidden).toBe(false));
  expect(document.querySelector<HTMLElement>('[data-pricing-cards]')!.hidden).toBe(true);
  ok = true;
  fireEvent.click(document.querySelector('[data-pricing-retry]')!);
  await ready();
  expect(document.querySelector<HTMLElement>('[data-pricing-error]')!.hidden).toBe(true);
  expect(visibleCards()).toEqual(['free', 'basic', 'pro']);
});

it('shows the plan as unavailable, with an error, when the account cannot be read', async () => {
  await setup({ session, account: () => json({ error: {} }, 500) });
  await ready();
  await waitFor(() => expect(shown('basic', 'unavailable')).toBe(true));
  expect(document.querySelector<HTMLElement>('[data-pricing-error]')!.hidden).toBe(false);
});

it('treats a failed session lookup as signed out, without an error', async () => {
  await setup({ session: () => json(null, 500) });
  await ready();
  await waitFor(() => expect(shown('basic', 'signup')).toBe(true));
  expect(document.querySelector<HTMLElement>('[data-pricing-error]')!.hidden).toBe(true);
});

it('disables the subscribe button for a plan without a lookup key', async () => {
  const noKey = catalog.map(item => item.code === 'basic' ? { ...item, lookup_key: null } : item);
  const { assign } = await setup({ session, plans: () => trpc(noKey) });
  await ready();
  await waitFor(() => expect(shown('basic', 'checkout')).toBe(true));
  const button = card('basic').querySelector<HTMLButtonElement>('[data-action="checkout"]')!;
  expect(button.disabled).toBe(true);
  expect(card('pro').querySelector<HTMLButtonElement>('[data-action="checkout"]')!.disabled).toBe(false);
  fireEvent.click(button);
  expect(assign).not.toHaveBeenCalled();
});

it('reads the account again when the page is restored from the back-forward cache', async () => {
  let plan = 'free';
  await setup({ session, account: () => trpc({ plan_code: plan }) });
  await ready();
  await waitFor(() => expect(shown('basic', 'checkout')).toBe(true));
  plan = 'basic';
  fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => expect(shown('basic', 'portal-manage')).toBe(true));
  expect(shown('free', 'portal-change')).toBe(true);
});

it('shows the YouTube import limit when the catalog includes it (#2174)', async () => {
  const withImports = catalog.map(plan => ({ ...plan, entitlements: { ...plan.entitlements, youtube_imports_limit: 50 } }));
  await setup({ plans: () => trpc(withImports) });
  await ready();
  await waitFor(() => expect(card('basic').querySelector<HTMLElement>('[data-limit="youtube_imports_limit"]')!.hidden).toBe(false));
  expect(card('basic').querySelector('[data-limit="youtube_imports_limit"]')!.textContent).toBe('YouTube取り込み 50 回/月');
});
