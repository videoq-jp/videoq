import { activeSession, cardAction, fetchAccount, fetchPlans, fetchSession, formatPrice, requestBillingUrl, signupHref, visiblePlans, type Plan } from './pricing-island';

const entitlements = { storage_limit_gb: 1, processing_limit_minutes: 2, ai_answers_limit: 3, monthly_upload_limit_gb: 4 };
const plan = (code: Plan['code'], interval: Plan['interval']): Plan => ({ code, interval, lookup_key: `${code}_${interval}`, unit_amount: 1000, currency: 'jpy', entitlements });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('cardAction', () => {
  const signedIn = (planCode: string | undefined) => ({ session: {}, account: { planCode } });
  it.each([
    ['signed out', { session: null, account: null }, 'free', 'signup'],
    ['session loading', { session: undefined, account: undefined }, 'basic', 'loading'],
    ['account loading', { session: {}, account: undefined }, 'basic', 'loading'],
    ['account unavailable', { session: {}, account: null }, 'basic', 'unavailable'],
    ['free user sees free', signedIn('free'), 'free', 'current'],
    ['free user buys basic', signedIn('free'), 'basic', 'checkout'],
    ['free user buys pro', signedIn('free'), 'pro', 'checkout'],
    ['basic user manages basic', signedIn('basic'), 'basic', 'portal-manage'],
    ['basic user changes to pro', signedIn('basic'), 'pro', 'portal-change'],
    ['basic user changes to free', signedIn('basic'), 'free', 'portal-change'],
    ['unknown plan goes to the portal', signedIn(undefined), 'basic', 'portal-change'],
  ] as const)('%s', (_name, state, code, expected) => {
    expect(cardAction(state, { code })).toBe(expected);
  });
});

it('lists free and only the selected interval', () => {
  const plans = [plan('free', null), plan('basic', 'month'), plan('basic', 'year'), plan('pro', 'month'), plan('pro', 'year')];
  expect(visiblePlans(plans, 'year').map(item => `${item.code}:${item.interval}`)).toEqual(['free:null', 'basic:year', 'pro:year']);
});

it('formats prices like the application page', () => {
  expect(formatPrice(1480, 'jpy', 'ja')).toBe('￥1,480');
  expect(formatPrice(1480, 'jpy', 'en')).toBe('¥1,480');
  expect(formatPrice(1200, 'usd', 'en')).toBe('USD\u00a012.00');
});

it('sends signed-out visitors back to pricing in the same language and interval', () => {
  expect(signupHref({ code: 'free' }, 'ja', 'year')).toBe('/signup');
  expect(signupHref({ code: 'pro' }, 'ja', 'year')).toBe('/signup?next=%2Fpricing%3Finterval%3Dyear');
  expect(signupHref({ code: 'pro' }, 'en', 'month')).toBe('/signup?next=%2Fen%2Fpricing%3Finterval%3Dmonth');
});

describe('activeSession', () => {
  const user = { id: 'u' };
  it('needs a user and an unexpired session', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(activeSession(null, now)).toBeNull();
    expect(activeSession({ user: null }, now)).toBeNull();
    expect(activeSession({ user, session: { expiresAt: '2025-12-31T00:00:00Z' } }, now)).toBeNull();
    expect(activeSession({ user }, now)).toBeNull();
    expect(activeSession({ user, session: { expiresAt: '2026-01-02T00:00:00Z' } }, now)).not.toBeNull();
  });
});

describe('requests', () => {
  it('reads the catalog from the tRPC query endpoint', async () => {
    const fetchFn = vi.fn(async () => json({ result: { data: [plan('free', null)] } }));
    expect(await fetchPlans('en', fetchFn as never)).toHaveLength(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/trpc\/billing\.plans\?input=%7B%22locale%22%3A%22en%22%7D$/);
    expect(init).toMatchObject({ credentials: 'include' });
  });

  it('treats a non-tRPC or failed response as an error', async () => {
    await expect(fetchPlans('ja', (async () => new Response('<html>', { status: 502 })))).rejects.toThrow();
    await expect(fetchPlans('ja', (async () => json({ error: {} }, 500)))).rejects.toThrow();
  });

  it('reads the session: signed out on 401/403, error on other failures', async () => {
    expect(await fetchSession((async () => json(null, 401)))).toBeNull();
    expect(await fetchSession((async () => json(null, 403)))).toBeNull();
    expect(await fetchSession((async () => json(null)))).toBeNull();
    await expect(fetchSession((async () => json(null, 500)))).rejects.toThrow();
    const future = new Date(Date.now() + 60_000).toISOString();
    expect(await fetchSession((async () => json({ user: { id: 'u' }, session: { expiresAt: future } })))).not.toBeNull();
  });

  it('reads the account plan, which may be absent', async () => {
    expect(await fetchAccount('ja', (async () => json({ result: { data: { plan_code: 'pro' } } })))).toEqual({ planCode: 'pro' });
    expect(await fetchAccount('ja', (async () => json({ result: { data: {} } })))).toEqual({ planCode: undefined });
  });

  it('posts checkout and portal inputs as JSON and returns the URL', async () => {
    const fetchFn = vi.fn(async () => json({ result: { data: { url: 'https://stripe.example/session' } } }));
    expect(await requestBillingUrl('billing.checkout', { lookupKey: 'basic_month', locale: 'ja' }, 'ja', fetchFn as never)).toBe('https://stripe.example/session');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/trpc\/billing\.checkout$/);
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(JSON.parse(init.body as string)).toEqual({ lookupKey: 'basic_month', locale: 'ja' });
  });
});
