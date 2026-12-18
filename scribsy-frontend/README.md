# Scribsy frontend

[Project overview](../README.md) · [Live sample](https://scribsy.vercel.app/sample-visit) · [Local API setup](../README.md#account-workspace)

Run the commands below from `scribsy-frontend/` with Node.js 22 or 24 and npm.

```bash
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). Choose **Try a sample visit** to edit a prepared note, or **View demo dashboard** to explore a fictional schedule and review queue.

## Which code handles a visit?

| Entry point | Data and behavior |
| --- | --- |
| [Sample visit](src/app/sample-visit/page.tsx) | The browser loads [prepared excerpts](src/lib/sample-visit.ts). Selecting a timestamp highlights a quote on desktop or expands it inline on a phone. [jsPDF](src/lib/sample-export.ts) builds a local PDF. Resetting the sample discards edits. |
| [Demo dashboard](src/lib/demo-data.ts) | The [Next.js route handler](src/app/api/demo/%5B...path%5D/route.ts) serves fictional records and exports. It rejects changes to records, uploads, and AI requests. |
| [Account workspace](src/lib/api.ts) | The client sends requests through the [Next.js rewrite](next.config.js) to FastAPI. Account registration, saved visits, and live inference require the backend. |

Set `BACKEND_URL` before starting development or building for production. Development defaults to `http://127.0.0.1:8000`. Production builds default to Railway. Set `DEMO_ENABLED=false` on the frontend to disable its dashboard demo API. The standalone sample still works.

## What happens to unsaved text?

The [existing note editor](src/components/notes/note-editor.tsx) waits one second after typing stops. Its [save loop](src/hooks/use-note-draft.ts) sends one snapshot at a time and keeps newer edits visible. A failed save leaves the text available for retry.

The [new note form](src/app/notes/new/page.tsx) keeps a recovery copy until the user saves the note. Both editors use [account-scoped keys](src/lib/note-draft.ts) in the current tab's `sessionStorage`. A refresh can offer **Restore** or **Discard**. Copies expire after 24 hours at most, and signing out clears them. Audio files must be reattached.

## Verify a change

Run the [demo isolation tests](tests/demo-api.test.ts) and the other client tests with `npm run test:api`.

For browser checks, install Playwright locally and start a production build against the local API address. These Bash commands use port 3100, the default for the browser scripts.

```bash
npm install --no-save playwright
npx playwright install chromium
BACKEND_URL=http://127.0.0.1:8000 npm run build
npm run start -- -p 3100 --hostname 127.0.0.1
```

In a second terminal, run the scripts from `scribsy-frontend/`. They intercept account and AI requests with fictional fixtures. Keep the frontend demo enabled for the workspace test.

```bash
node tests/browser/workspace-navigation.cjs
node tests/browser/result-review.cjs
node tests/browser/workflow-smoke.cjs
```

- [Workspace navigation](tests/browser/workspace-navigation.cjs) checks signed-out routes, source links, undo, PDF download, demo navigation, and mobile layouts.
- [Result review](tests/browser/result-review.cjs) checks transcript search, keyboard navigation, section approval, and retry after a transcript-only result.
- [Draft recovery](tests/browser/workflow-smoke.cjs) checks slow and failed saves, refresh recovery, finalized notes, and unsaved-work warnings.

Set `WORKFLOW_BASE_URL` to test another local port. The scripts also accept `CHROMIUM_PATH` and `PLAYWRIGHT_MODULE` for an existing browser or Playwright installation.
