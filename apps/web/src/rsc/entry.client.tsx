import 'virtual:react-router/unstable_rsc/inject-hmr-runtime';
import { startTransition, StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { createFromReadableStream, createTemporaryReferenceSet, encodeReply, setServerCallback } from '@vitejs/plugin-rsc/browser';
import { unstable_createCallServer as createCallServer, unstable_getRSCStream as getRSCStream, unstable_RSCHydratedRouter as RSCHydratedRouter, type unstable_RSCPayload as RSCPayload } from 'react-router/dom';

// Keep the recovery UI out of initial rendering. The controller starts before
// the first Flight read and lives only as long as this document.
let recovery: Promise<ReturnType<typeof import('./flight-navigation-recovery').createFlightRecoveryFetch>> | undefined;
function routerFetch(request: Request) {
  if (request.method !== 'GET' || !new URL(request.url).pathname.endsWith('.rsc')) return fetch(request);
  recovery ??= import('./flight-navigation-recovery').then(module => module.createFlightRecoveryFetch());
  return recovery.then(controller => controller.fetch(request));
}
if (import.meta.hot) import.meta.hot.dispose(() => { void recovery?.then(controller => controller.dispose()); });

// Server actions intentionally keep their original POST transport.
setServerCallback(createCallServer({ createFromReadableStream, createTemporaryReferenceSet, encodeReply }));
void createFromReadableStream<RSCPayload>(getRSCStream() as ReadableStream<Uint8Array>).then(payload => {
  startTransition(async () => {
    // Preserve the installed framework entry's deferred form-state handling.
    // eslint-disable-next-line @typescript-eslint/await-thenable
    const formState = payload.type === 'render' ? await payload.formState : undefined;
    hydrateRoot(document, <StrictMode><RSCHydratedRouter createFromReadableStream={createFromReadableStream} payload={payload} fetch={routerFetch} /></StrictMode>, { formState });
  });
});
