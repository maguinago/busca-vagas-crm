# Labuta Job Search

[Open the visitor demo](https://labuta.pages.dev/demo)

Labuta serves one React app for the signed-in workspaces and the visitor demo. The Worker identifies the signed-in account before querying Supabase. Visitors see fictional applications and can try changes in their browser.

## Build locally

In `dashboard/`, run `npm ci` followed by `npm run build:pages`. The build uses React, Tailwind, shadcn UI, and Vite. The resulting static assets and server entry are in `dashboard/shared-dist/`.

| Build | Command in `dashboard/` | Output |
| --- | --- | --- |
| Labuta on Cloudflare Pages | `npm run build:pages` | `shared-dist/` |

Cloudflare Pages builds from `main` with `dashboard/` as the root directory and `shared-dist/` as the output. The build bundles `dashboard/pages/entry.mjs` into an advanced-mode Pages Function. Keep session credentials, writer tokens, and tenant credentials in encrypted production variables. Real applications and documents live in Supabase.

## Project structure

- `dashboard/src/` contains the application tracker, its private job-search profile, and the guest interface.
- `launcher/nuvem/worker/` contains sign-in, workspace authorization, Gmail integration, and the routes used by the scoped VM gateway.
- `supabase/migrations/` contains the schema, row-level security policies, and fictional fixtures for the visitor demo.
- `docs/` contains the application and CV review workflows used by the agents.

GPT is used through Codex for role research, evidence-based drafting, and browser assistance. The VM runs browser tasks and sends workspace-scoped updates through the gateway. Candidate data and runtime secrets are supplied at runtime.

The [shared application workflow](docs/application-workflow.md) and [CV review guide](docs/cv-review.md) are the source for local agent instructions, the Oracle VM, and future plugin releases. Local `AGENTS.md` points to this checkout. To publish a workflow update to the VM, copy both committed Markdown files into its `/projeto/Referencias` volume and verify the copies against that commit. Bundle the same files when releasing the plugin. Keep candidate preferences, account details, and runtime setup in the corresponding local guide.
