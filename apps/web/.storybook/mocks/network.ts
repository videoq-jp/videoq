import { http, HttpResponse, type HttpHandler } from 'msw';
import { setupWorker } from 'msw/browser';
import { HttpNetworkFrame } from 'msw/experimental';
import type { AuthFixture } from '../fixtures/auth';
import type { ProcedureMock } from './trpcHttp';

export * from './trpcHttp';

interface ApiScenario {
  auth?: AuthFixture;
  trpc?: ProcedureMock[];
  rest?: HttpHandler[];
}
declare module 'storybook/internal/csf' {
  interface Parameters { api?: ApiScenario }
}

export async function setupMockWorker() {
  const mustBlock = (request: Request) => {
    const url = new URL(request.url);
    return url.pathname === '/api' || url.pathname.startsWith('/api/')
      || !['GET', 'HEAD'].includes(request.method) || url.origin !== window.location.origin;
  };
  // An initial handler survives resetHandlers and runs after explicit story handlers.
  // onUnhandledFrame reports errors but is not a reliable browser network boundary.
  const worker = setupWorker(http.all('*', ({ request }) => {
    if (!mustBlock(request)) return;
    console.error(`[Storybook MSW] Blocked undefined request: ${request.method} ${request.url}`);
    return HttpResponse.error();
  }));
  await worker.start({
    quiet: true,
    onUnhandledFrame({ frame, defaults }) {
      if (frame instanceof HttpNetworkFrame && mustBlock(frame.data.request)) defaults.error();
    },
  });
  return worker;
}
