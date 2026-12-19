import {
  LIMIT_SLOT, cardAction, fetchAccount, fetchPlans, fetchSession, formatPrice, requestBillingUrl, signupHref, visiblePlans,
  type AccountState, type CardAction, type Interval, type Plan, type PricingLocale,
} from './lib/pricing-island';

interface PricingDeps {
  fetchFn?: typeof fetch;
  assign?: (url: string) => void;
  location?: Pick<Location, 'search'>;
}

const ACTIONS: CardAction[] = ['signup', 'loading', 'unavailable', 'current', 'portal-manage', 'portal-change', 'checkout'];

/** Wires the prepared pricing document (PricingDocument.tsx) to the billing API. */
export function initPricing(root: Document, deps: PricingDeps = {}): void {
  const intervals = root.querySelector<HTMLFieldSetElement>('[data-pricing-interval]');
  const cards = root.querySelector<HTMLElement>('[data-pricing-cards]');
  if (!intervals || !cards) return;
  const fetchFn = deps.fetchFn ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const assign = deps.assign ?? ((url: string) => location.assign(url));
  const search = new URLSearchParams((deps.location ?? location).search);
  const locale: PricingLocale = root.documentElement.lang === 'en' ? 'en' : 'ja';
  const part = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector);
  const loading = part('[data-pricing-loading]');
  const errorBox = part('[data-pricing-error]');
  const actionError = part('[data-pricing-action-error]');
  const radios = [...intervals.querySelectorAll<HTMLInputElement>('input[name="billing-interval"]')];

  let interval: Interval = search.get('interval') === 'year' ? 'year' : 'month';
  let plans: Plan[] | undefined;
  const state: AccountState = { session: undefined, account: undefined };
  let pending = false;

  part('[data-pricing-canceled]')!.hidden = search.get('billing') !== 'cancel';

  const render = () => {
    for (const radio of radios) {
      radio.checked = radio.value === interval;
      const label = radio.closest('label');
      if (label) label.className = `${radio.checked ? intervals.dataset.solid : intervals.dataset.outline} cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-4`;
    }
    if (!plans) return;
    loading!.hidden = true;
    cards.hidden = false;
    const shown = visiblePlans(plans, interval);
    for (const section of cards.querySelectorAll<HTMLElement>('[data-plan]')) {
      const plan = shown.find(item => item.code === section.dataset.plan);
      section.hidden = !plan;
    }
    // Keep the catalog's order, as the application page does.
    for (const plan of shown) cards.append(cards.querySelector(`[data-plan="${plan.code}"]`)!);
    for (const plan of shown) {
      const section = cards.querySelector<HTMLElement>(`[data-plan="${plan.code}"]`)!;
      const current = state.account?.planCode === plan.code && state.session !== null && state.session !== undefined;
      section.classList.toggle('border-2', current);
      section.classList.toggle('border-blue-900', current);
      if (plan.code !== 'free') {
        const price = section.querySelector<HTMLElement>('[data-price]')!;
        price.textContent = `${formatPrice(plan.unit_amount, plan.currency, locale)}${interval === 'year' ? price.dataset.perYear : price.dataset.perMonth}`;
      }
      for (const item of section.querySelectorAll<HTMLElement>('[data-limit]')) {
        const value = plan.entitlements[item.dataset.limit as keyof Plan['entitlements']];
        // Optional limits (YouTube imports) stay hidden when the deployment does not offer them.
        item.hidden = value === undefined;
        item.textContent = value === undefined ? '' : item.dataset.template!.replace(LIMIT_SLOT, String(value));
      }
      const active = cardAction(state, plan);
      for (const name of ACTIONS) {
        const control = section.querySelector<HTMLElement>(`[data-action="${name}"]`)!;
        control.hidden = name !== active;
        if (name === 'checkout') (control as HTMLButtonElement).disabled = pending || !plan.lookup_key;
        if (name === 'portal-manage' || name === 'portal-change') (control as HTMLButtonElement).disabled = pending;
        if (name === 'signup') (control as HTMLAnchorElement).href = signupHref(plan, locale, interval);
      }
    }
  };

  const failures = { plans: false, account: false };
  const showFailures = () => { errorBox!.hidden = !(failures.plans || failures.account); };

  const loadPlans = async () => {
    failures.plans = false;
    try { plans = await fetchPlans(locale, fetchFn); }
    catch { failures.plans = true; loading!.hidden = true; }
    showFailures(); render();
  };
  const loadAccount = async () => {
    failures.account = false;
    // A failed session lookup reads as signed out, as it does on the application page.
    state.session = await fetchSession(fetchFn).catch(() => null);
    state.account = state.session ? undefined : null;
    render();
    if (state.session) {
      try { state.account = await fetchAccount(locale, fetchFn); }
      catch { state.account = null; failures.account = true; }
    }
    showFailures(); render();
  };

  intervals.addEventListener('change', event => {
    if (event.target instanceof HTMLInputElement && event.target.name === 'billing-interval') {
      interval = event.target.value === 'year' ? 'year' : 'month';
      render();
    }
  });
  part('[data-pricing-retry]')?.addEventListener('click', () => {
    if (failures.plans) { loading!.hidden = false; void loadPlans(); }
    if (failures.account) void loadAccount();
  });
  cards.addEventListener('click', event => { void purchase(event); });
  const purchase = async (event: Event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-action]') : null;
    if (!button || pending) return;
    const action = button.dataset.action;
    const plan = plans && visiblePlans(plans, interval).find(item => item.code === button.closest<HTMLElement>('[data-plan]')?.dataset.plan);
    if (!plan || (action !== 'checkout' && action !== 'portal-manage' && action !== 'portal-change')) return;
    if (action === 'checkout' && !plan.lookup_key) return;
    pending = true; actionError!.hidden = true; render();
    try {
      assign(action === 'checkout'
        ? await requestBillingUrl('billing.checkout', { lookupKey: plan.lookup_key, locale }, locale, fetchFn)
        : await requestBillingUrl('billing.portal', { locale }, locale, fetchFn));
    } catch {
      actionError!.hidden = false;
    }
    pending = false; render();
  };
  // Restoring a page from the back-forward cache must not keep a stale selection or plan.
  window.addEventListener('pageshow', event => {
    const selected = radios.find(radio => radio.checked);
    if (selected && selected.value !== interval) { interval = selected.value === 'year' ? 'year' : 'month'; render(); }
    // A restored page may predate a purchase made on another page: read the account again.
    if (event.persisted) void loadAccount();
  });

  render();
  void loadPlans();
  void loadAccount();
}
