# Busca de Vagas CRM

Labuta serves one React app for the signed-in workspaces and the visitor demo. The Worker identifies the signed-in account before querying Supabase. Visitors see fictional applications and can try changes in their browser.

| Build | Command in `dashboard/` | Output |
| --- | --- | --- |
| Labuta on Cloudflare Pages | `npm run build:pages` | `shared-dist/` |

Cloudflare Pages builds from `main` with `dashboard/` as the root directory and `shared-dist/` as the output. The build bundles `dashboard/pages/entry.mjs` into an advanced-mode Pages Function. Keep session credentials, writer tokens, and tenant credentials in encrypted production variables. Real applications and documents live in Supabase.

The [shared application workflow](docs/application-workflow.md) and [CV review guide](docs/cv-review.md) are the source for local agent instructions, the Oracle VM, and future plugin releases. Local `AGENTS.md` points to this checkout. To publish a workflow update to the VM, copy both committed Markdown files into its `/projeto/Referencias` volume and verify the copies against that commit. Bundle the same files when releasing the plugin. Keep candidate preferences, account details, and runtime setup in the corresponding local guide.
