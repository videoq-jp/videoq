import { TRPCClientError } from '@trpc/client';
import { isPaidLookupKey } from '@videoq/domain/billing-catalog';
import { features } from '@/lib/deployment';
import { requestScope } from './request-scope.server';
import type { PricingDocumentModel } from './pricing-model';

function authorizationStatus(error: unknown): number | undefined {
  if (error instanceof Response) return error.status;
  const data: unknown = error instanceof TRPCClientError ? error.data : undefined;
  return data && typeof data === 'object' && 'httpStatus' in data && typeof data.httpStatus === 'number' ? data.httpStatus : undefined;
}

async function formFields(request: Request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) throw new Response(null, { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) throw new Response(null, { status: 400 });
  let size = 0;
  let body = '';
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      // Drain oversized bodies without retaining them. Cancelling an incoming
      // stream races node-fetch-server's native request end callback.
      if (size <= 8192) body += decoder.decode(value, { stream: true });
    }
    if (size > 8192) throw new Response(null, { status: 413 });
    return new URLSearchParams(body + decoder.decode());
  } finally { reader.releaseLock(); }
}

export async function pricingResponse(): Promise<Response> {
  const scope = requestScope();
  const { request, locale, rpc, runtime } = scope;
  if (!features.marketing) return new Response('Not Found', { status: 404 });
  const url = new URL(request.url);
  const base = `${locale === 'en' ? '/en' : ''}/pricing`;
  const headers = { 'Cache-Control': 'private, no-store', 'X-VideoQ-Release': runtime.release, 'X-Request-Id': scope.requestId };
  const redirect = (location: string) => new Response(null, { status: 303, headers: { ...headers, Location: location } });
  let returnInterval = 'month';
  const login = () => redirect(`${locale === 'en' ? '/en' : ''}/login?next=${encodeURIComponent(`${base}?interval=${returnInterval}`)}`);
  const operation = url.pathname.slice(base.length);
  try {
    if (operation) {
      if (request.method !== 'POST' || !['/checkout', '/portal'].includes(operation)) return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
      if (request.headers.get('Origin') !== (runtime.publicOrigin ?? url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') return new Response(null, { status: 403, headers });
      const fields = await formFields(request);
      if (fields.getAll('lookupKey').length > 1 || fields.getAll('interval').length > 1) return new Response(null, { status: 400, headers });
      returnInterval = fields.get('interval') === 'year' ? 'year' : 'month';
      if (!await scope.session()) return login();
      const key = fields.get('lookupKey');
      if (operation === '/checkout' && (!key || !isPaidLookupKey(key))) return new Response(null, { status: 400, headers });
      const result = operation === '/portal' ? await rpc.billing.portal.mutate({ locale }) : await rpc.billing.checkout.mutate({ locale, lookupKey: key! });
      const target = new URL(result.url);
      if (target.protocol !== 'https:' || target.username || target.password || !['checkout.stripe.com', 'billing.stripe.com'].includes(target.hostname)) throw new Error('Invalid billing destination');
      return redirect(target.href);
    }
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
    const model: PricingDocumentModel = { locale, search: url.search, interval: url.searchParams.get('interval') === 'year' ? 'year' : 'month', plans: [], authenticated: false,
      unavailable: false, canceled: url.searchParams.get('billing') === 'cancel', actionFailed: url.searchParams.get('error') === 'action' };
    let status = 200;
    const [catalog, session] = await Promise.allSettled([rpc.billing.plans.query({ locale }), scope.session()]);
    if (catalog.status === 'fulfilled') model.plans = catalog.value;
    else model.unavailable = true;
    if (session.status === 'fulfilled') {
      model.authenticated = Boolean(session.value);
      if (session.value) {
        try { const account = await rpc.account.me.query(); model.currentPlan = account.plan_code; model.admin = Boolean(account.is_admin); }
        catch (error) { model.unavailable = true; status = authorizationStatus(error) === 403 ? 403 : 503; }
        if (!model.currentPlan) model.unavailable = true;
      }
    } else { model.unavailable = true; status = authorizationStatus(session.reason) === 403 ? 403 : 503; }
    const document = await runtime.publicDocument?.(new Request(new URL(base, url)));
    if (!document?.ok) throw new Error('Pricing template unavailable');
    const ssr = await import.meta.viteRsc.import<typeof import('./pricing-document.ssr')>('./pricing-document.ssr', { environment: 'ssr' });
    const html = await ssr.renderPricingDocument(model, await document.text());
    return new Response(request.method === 'HEAD' ? null : html, { status: model.unavailable ? (status === 200 ? 503 : status) : 200, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
  } catch (error) {
    if (error instanceof Response) return new Response(null, { status: error.status, headers });
    const status = authorizationStatus(error);
    if (operation && request.method === 'POST') {
      if (status === 401) return login();
      if (status === 403) return new Response(null, { status: 403, headers });
      return redirect(`${base}?interval=${returnInterval}&error=action`);
    }
    return new Response('Temporarily unavailable', { status: 503, headers });
  }
}
