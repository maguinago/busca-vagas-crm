import { client } from './supabase.mjs';
import { localeFor } from './locale.mjs';

const tag = /^[a-z0-9][a-z0-9_-]{0,49}$/;
const linkId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const channels = ['application', 'email', 'social', 'portfolio', 'referral', 'other'];
const settings = '/settings/share-links';

function escape(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function view(request, links, status = 200) {
  const language = localeFor(request);
  const pt = language === 'pt-BR';
  const t = pt
    ? { title: 'Links compartilháveis', back: 'Voltar às candidaturas', label: 'Empresa ou nome do link',
      source: 'Origem pública', medium: 'Canal', create: 'Criar link', example: 'Ex.: candidatura, linkedin ou comunidade',
      hint: 'Crie um link por empresa ou canal. Os totais indicam aberturas pelo link.',
      visits: 'Aberturas', last: 'Última abertura', url: 'Link para copiar', empty: 'Nenhum link criado.',
      error: 'Não foi possível concluir a solicitação. Verifique os dados e tente novamente.' }
    : { title: 'Share links', back: 'Back to applications', label: 'Company or link name',
      source: 'Public source', medium: 'Channel', create: 'Create link', example: 'E.g. job-application, linkedin, or community',
      hint: 'Create one link per company or channel. The totals show opens through each link.',
      visits: 'Opens', last: 'Last opened', url: 'Link to copy', empty: 'No links yet.',
      error: 'The link request could not be completed. Check the fields and try again.' };
  const labels = pt ? ['Candidatura', 'E-mail', 'Rede social', 'Portfólio', 'Indicação', 'Outro']
    : ['Application', 'Email', 'Social', 'Portfolio', 'Referral', 'Other'];
  const rows = links.map(link => {
    const url = new URL('/demo', request.url);
    url.search = new URLSearchParams({
      utm_source: link.source, utm_medium: link.medium, utm_campaign: 'labuta-portfolio', utm_content: link.id,
    });
    const date = link.last_visit_at ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(link.last_visit_at)) : '—';
    return `<li><strong>${escape(link.label)}</strong>
<p>${t.visits}: ${link.visits} · ${t.last}: ${escape(date)}</p>
<label>${t.url}<input type="url" readonly value="${escape(url.href)}"></label></li>`;
  }).join('');
  return new Response(`<!doctype html><html lang="${language}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${t.title} · Labuta</title>
<style>:root{font:16px/1.55 system-ui;color:#152b35;background:#f0f4f3}body{margin:0;padding:24px}
main{max-width:680px;margin:auto;padding:24px;background:white;border:1px solid #cbd8d4;border-radius:12px}
a{color:#155a50}label{display:block;margin:10px 0}input,select{display:block;width:100%;box-sizing:border-box;padding:9px;font:inherit}
button{background:#155a50;color:white;border:0;border-radius:6px;padding:9px 12px;font:inherit;cursor:pointer}
ul{list-style:none;padding:0}li{padding:16px 0;border-top:1px solid #dce6e2}li p{margin:4px 0}</style>
<main><a href="/">${t.back}</a><h1>${t.title}</h1><p>${t.hint}</p>
${status !== 200 ? `<p role="alert">${t.error}</p>` : ''}
<form method="post" action="${settings}">
<label>${t.label}<input name="label" required maxlength="100"></label>
<label>${t.source}<input name="source" required maxlength="50" value="job-application" pattern="[a-z0-9][a-z0-9_\\-]*"></label>
<small>${t.example}</small><label>${t.medium}<select name="medium">${channels.map((c, i) => `<option value="${c}">${labels[i]}</option>`).join('')}</select></label>
<button>${t.create}</button></form>
${rows ? `<ul>${rows}</ul>` : `<p>${t.empty}</p>`}</main></html>`, { status, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
  } });
}

export async function sharePage(request, env, account) {
  try {
    const db = await client(env, account);
    if (request.method === 'POST') {
      if (request.headers.get('Origin') !== env.CRM_ORIGIN ||
          !request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded') ||
          Number(request.headers.get('Content-Length')) > 2500) return view(request, [], 403);
      const body = await request.text();
      if (body.length > 2500) return view(request, [], 413);
      const data = new URLSearchParams(body);
      const label = data.get('label')?.trim();
      const source = data.get('source')?.trim();
      const medium = data.get('medium');
      if (!label || label.length > 100 || !tag.test(source || '') || !channels.includes(medium)) return view(request, [], 400);
      const result = await db.request('/rest/v1/crm_share_links', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, source, medium }),
      });
      if (!result.ok) return view(request, [], 503);
      return new Response(null, { status: 303, headers: { Location: settings, 'Cache-Control': 'no-store' } });
    }
    if (request.method !== 'GET') return view(request, [], 405);
    const result = await db.request('/rest/v1/crm_share_links?order=created_at.desc&select=id,label,source,medium,visits,last_visit_at&limit=200');
    return result.ok ? view(request, await result.json()) : view(request, [], 503);
  } catch {
    return view(request, [], 503);
  }
}

export async function recordShareVisit(request, env, account) {
  const result = status => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return result(405);
  if (account) return result(204);
  if (request.headers.get('Origin') !== env.CRM_ORIGIN) return result(403);
  const id = new URL(request.url).searchParams.get('id');
  if (!linkId.test(id || '')) return result(400);
  if (!env.CRM_SUPABASE_URL || !env.CRM_SUPABASE_KEY) return result(503);
  try {
    const saved = await fetch(env.CRM_SUPABASE_URL + '/rest/v1/rpc/crm_record_share_visit', {
      method: 'POST', headers: { apikey: env.CRM_SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ link_id: id }), signal: AbortSignal.timeout(5000),
    });
    return result(saved.ok ? 204 : 503);
  } catch {
    return result(503);
  }
}
