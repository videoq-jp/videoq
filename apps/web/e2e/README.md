# Scenario tests

`login-upload-chat.spec.ts` drives the real web app in Chromium through one user journey:
request a login link, open it, upload a video, and ask the course chat about it.

The API is replaced in the browser by `fake-api.ts`, which answers with the same wire
formats as the real server (Better Auth JSON, tRPC batches, multipart upload, SSE chat).
No backend, production credentials, or paid services are used. A request the fake does
not know fails the test, so new API calls in the journey must be added to the fake.

## Run locally

```sh
npx playwright install chromium   # once
npm run test:e2e --workspace @videoq/web
```

Playwright starts Vite on port 5179 (`E2E_PORT` to change it) and reuses a server that is
already running there.

## When it runs and who checks a failure

`.github/workflows/web-scenario.yml` runs after every push to main that touches the web app
or shared packages, and daily at 09:07 JST. It does not run on pull requests.

- A failure after a push: the author of the merged pull request checks it the same day,
  and fixes or reverts by the next business day.
- A failure of the daily run with no new merge: the maintainer who receives the Actions
  failure notification checks it that morning.

The run summary records the total duration and the duration of each step
(log in, upload, chat). The trace of a failed run is kept as the `web-scenario-results`
artifact for 14 days.
