# Busca de Vagas CRM

The React interface lives in `dashboard/src` and supports English and Brazilian Portuguese. The private build uses the signed-in account to choose its data source. The public portfolio build uses fictional fixtures.

| Build | Command in `dashboard/` | Output |
| --- | --- | --- |
| Shared signed-in CRM | `npm run build:shared` | `shared-dist/` |
| Public portfolio demo | `npm run build:portfolio` | `portfolio-dist/` |

Install dependencies with `npm ci` before building. The private Worker is `launcher/nuvem/worker/index.mjs`. Copy its Wrangler example to a local configuration and set the deployment origin, login email addresses, and Google Web client ID. Configure passwords and relay tokens as Worker secrets. Give each backend its own relay token. The personal connector uses the local application API. The candidate connector uses the VM's CRM database and document routes. Neither configuration needs the other workspace's records.

The public demo deploys with `dashboard/portfolio/wrangler.toml`. The demo can run independently while the shared Worker handles signed-in workspaces. Production credentials, job records, and real application documents belong in their respective private stores, outside this repository.
