# Busca de Vagas CRM

Labuta serves one React app for the signed-in workspaces and the visitor demo. The Worker identifies the signed-in account before querying Supabase. Visitors see fictional applications and can try changes in their browser.

| Build | Command in `dashboard/` | Output |
| --- | --- | --- |
| Labuta on Cloudflare Pages | `npm run build:pages` | `shared-dist/` |

Cloudflare Pages builds from `main` with `dashboard/` as the root directory and `shared-dist/` as the output. The build bundles `dashboard/pages/entry.mjs` into an advanced-mode Pages Function. Keep session credentials, writer tokens, and tenant credentials in encrypted production variables. Real applications and documents live in Supabase.
