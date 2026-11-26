import { createHmac, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { client } from './supabase.mjs';
import { cookieValue, localeFor, pageTheme, pageThemeStyles } from './locale.mjs';

const oauth = 'https://oauth2.googleapis.com';
const mailboxApi = 'https://gmail.googleapis.com/gmail/v1/users/me';
const readonly = 'https://www.googleapis.com/auth/gmail.readonly';
const modify = 'https://www.googleapis.com/auth/gmail.modify';
const settings = '/settings/gmail';
const callback = '/auth/gmail/callback';
const stateName = '__Host-labuta-gmail-state';
const bytes = new TextEncoder();

const copy = {
  en: {
    title: 'Gmail settings', back: 'Back to applications', unavailable: 'Gmail authorization is being set up.',
    disconnected: 'Connect the mailbox for this workspace.', read: 'Connect with read-only access',
    write: 'Connect with read and write access', disconnect: 'Disconnect Gmail',
    writeDetails: 'Write access lets you label and archive messages, create drafts, and send a draft you explicitly confirm.',
    search: 'Find application emails', company: 'Application', archive: 'Label and archive selected messages',
    draft: 'Create a Gmail draft', to: 'To', subject: 'Subject', body: 'Message',
    send: 'Send this draft', confirm: 'I have reviewed this draft and want to send it now.',
    noResults: 'No matching incoming mail.', reconnect: 'Gmail authorization has expired. Reconnect your mailbox.',
    failure: 'The Gmail request could not be completed.', wrong: 'Choose the Gmail account registered to this workspace.',
    denied: 'Google did not grant Gmail access. Choose Connect Gmail and approve the requested permission.',
    state: 'This connection attempt expired or was interrupted. Start again from Gmail settings.',
    exchange: 'Google could not complete this authorization attempt. Start a new connection from Gmail settings.',
    client: 'Google rejected Labuta’s Gmail client configuration.',
    scope: 'Google did not grant the Gmail permission you selected. Reconnect and select that permission in Google.',
    offline: 'Google did not provide ongoing access. Disconnect Labuta in your Google Account permissions, then reconnect it here.',
    profile: 'Google authorized the connection, but Labuta could not read the mailbox profile. Check that the Gmail API is enabled in the OAuth project.',
    save: 'Google authorized the mailbox, but Labuta could not save the connection.',
    saved: 'Draft saved in Gmail.', sent: 'Draft sent.', archived: 'Selected messages labelled and archived.',
    review: 'Review this draft in Gmail', changeMode: 'Disconnect first to change your access level.',
    mailboxMode: 'Connected mailbox', readMode: 'Read only', writeMode: 'Read and write',
  },
  'pt-BR': {
    title: 'Configurações do Gmail', back: 'Voltar às candidaturas', unavailable: 'A autorização do Gmail está em configuração.',
    disconnected: 'Conecte a caixa de entrada deste espaço.', read: 'Conectar com acesso somente para leitura',
    write: 'Conectar com acesso para leitura e escrita', disconnect: 'Desconectar Gmail',
    writeDetails: 'O acesso de escrita permite marcar e arquivar mensagens, criar rascunhos e enviar um rascunho após sua confirmação.',
    search: 'Buscar e-mails de candidatura', company: 'Candidatura', archive: 'Marcar e arquivar mensagens selecionadas',
    draft: 'Criar rascunho no Gmail', to: 'Para', subject: 'Assunto', body: 'Mensagem',
    send: 'Enviar este rascunho', confirm: 'Revisei este rascunho e quero enviá-lo agora.',
    noResults: 'Nenhum e-mail recebido corresponde à busca.', reconnect: 'A autorização expirou. Reconecte seu Gmail.',
    failure: 'Não foi possível concluir a solicitação ao Gmail.', wrong: 'Escolha a conta Gmail cadastrada neste espaço.',
    denied: 'O Google não concedeu acesso ao Gmail. Reconecte e aprove a permissão solicitada.',
    state: 'Esta tentativa de conexão expirou ou foi interrompida. Inicie outra nas configurações do Gmail.',
    exchange: 'O Google não concluiu esta autorização. Inicie outra conexão nas configurações do Gmail.',
    client: 'O Google rejeitou a configuração OAuth do Gmail do Labuta.',
    scope: 'O Google não concedeu a permissão escolhida. Reconecte e selecione essa permissão no Google.',
    offline: 'O Google não concedeu acesso contínuo. Remova o Labuta nas permissões da sua conta Google e conecte novamente.',
    profile: 'O Google autorizou a conexão, mas o Labuta não conseguiu consultar a conta. Confira se a API do Gmail está ativa no projeto OAuth.',
    save: 'O Google autorizou a conta, mas o Labuta não conseguiu salvar a conexão.',
    saved: 'Rascunho salvo no Gmail.', sent: 'Rascunho enviado.', archived: 'Mensagens selecionadas marcadas e arquivadas.',
    review: 'Revisar rascunho no Gmail', changeMode: 'Desconecte primeiro para mudar o nível de acesso.',
    mailboxMode: 'Conta conectada', readMode: 'Somente leitura', writeMode: 'Leitura e escrita',
  },
};

function escape(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function form(action, body, text) {
  return `<form method="post" action="${settings}"><input type="hidden" name="action" value="${action}">${body}<button>${text}</button></form>`;
}

function render(language, contents, status = 200, theme = 'system') {
  const t = copy[language];
  return new Response(`<!doctype html><html lang="${language}" data-theme="${theme}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Labuta</title><link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>:root{font:16px/1.55 system-ui;color:#152b35;background:#f0f4f3}body{margin:0;padding:24px}
main{max-width:680px;margin:auto;padding:24px;background:white;border:1px solid #cbd8d4;border-radius:12px}
a{color:#155a50}form,section{margin:16px 0}label{display:block;margin:8px 0}
input:not([type=checkbox]),select,textarea{display:block;width:100%;box-sizing:border-box;padding:8px;font:inherit}
button{background:#155a50;color:white;border:0;border-radius:6px;padding:9px 12px;font:inherit;cursor:pointer}
li{margin:7px 0}small{display:block}h1{margin-bottom:12px}${pageThemeStyles}</style>
<main><a href="/">${t.back}</a><h1>${t.title}</h1>${contents}</main></html>`, { status, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'",
  } });
}

function redirect(location, cookie) {
  const headers = { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (cookie) headers['Set-Cookie'] = cookie;
  return new Response(null, { status: 303, headers });
}

function stateCookie(value, age) {
  return `${stateName}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
}

function mac(env, session, value) {
  return createHmac('sha256', env.CRM_SESSION_SECRET).update('gmail:' + session + ':' + value).digest('base64url');
}

function begin(env, session, mode, mailbox) {
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(24).toString('base64url');
  const value = [mode, Date.now() + 600_000, state, verifier].join('.');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: env.GMAIL_CLIENT_ID, redirect_uri: env.CRM_ORIGIN + callback, response_type: 'code',
    scope: mode === 'write' ? modify : readonly, access_type: 'offline', prompt: 'consent',
    login_hint: mailbox, state, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  return redirect(url.href, stateCookie(value + '.' + mac(env, session, value), 600));
}

function readState(request, env, session) {
  const value = cookieValue(request, stateName);
  const parts = /^(read|write)\.(\d+)\.([\w-]{32})\.([\w-]{43})\.([\w-]{43})$/.exec(value);
  if (!parts || Number(parts[2]) < Date.now() || new URL(request.url).searchParams.get('state') !== parts[3]) return null;
  const wanted = mac(env, session, parts.slice(1, 5).join('.'));
  return timingSafeEqual(Buffer.from(parts[5]), Buffer.from(wanted)) ? { mode: parts[1], verifier: parts[4] } : null;
}

async function cryptKey(env) {
  return crypto.subtle.importKey('raw', Buffer.from(env.GMAIL_ENCRYPTION_KEY, 'base64url'), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(env, owner, refresh) {
  const iv = randomBytes(12);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes.encode(owner) },
    await cryptKey(env), bytes.encode(refresh));
  return iv.toString('base64url') + '.' + Buffer.from(sealed).toString('base64url');
}

async function unseal(env, owner, value) {
  const [iv, sealed] = value.split('.').map(part => Buffer.from(part, 'base64url'));
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: bytes.encode(owner) }, await cryptKey(env), sealed);
  return new TextDecoder().decode(clear);
}

class GmailError extends Error {}

async function requestJson(url, config, failure = 'failure') {
  const response = await fetch(url, { ...config, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) {
    if (failure === 'exchange') {
      const rejected = await response.json().catch(() => ({}));
      if (['invalid_client', 'unauthorized_client', 'redirect_uri_mismatch'].includes(rejected.error)) {
        throw new GmailError('client');
      }
    }
    throw new GmailError(failure);
  }
  return response.status === 204 ? null : response.json();
}

function tokens(env, parameters, failure) {
  return requestJson(oauth + '/token', { method: 'POST', body: new URLSearchParams({
    client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET, ...parameters,
  }) }, failure);
}

function gmail(token, path, body, failure) {
  const headers = { Authorization: 'Bearer ' + token };
  if (body === undefined) return requestJson(mailboxApi + path, { headers }, failure);
  return requestJson(mailboxApi + path, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

async function connection(db) {
  const result = await db.request('/rest/v1/crm_gmail_connections?owner_id=eq.' + db.owner);
  if (!result.ok) throw new GmailError('failure');
  return (await result.json())[0];
}

async function connect(request, env, db, session, mailbox) {
  const state = readState(request, env, session);
  const query = new URL(request.url).searchParams;
  if (!state) throw new GmailError('state');
  if (query.has('error')) throw new GmailError('denied');
  const code = query.get('code');
  if (!code) throw new GmailError('exchange');
  const received = await tokens(env, {
    grant_type: 'authorization_code', code, code_verifier: state.verifier, redirect_uri: env.CRM_ORIGIN + callback,
  }, 'exchange');
  const scopes = received.scope?.split(' ') || [];
  if (!scopes.includes(state.mode === 'write' ? modify : readonly) ||
      (state.mode === 'read' && scopes.includes(modify))) throw new GmailError('scope');
  if (!received.refresh_token) throw new GmailError('offline');
  const profile = await gmail(received.access_token, '/profile', undefined, 'profile');
  if (profile.emailAddress?.toLowerCase() !== mailbox) throw new GmailError('wrong');
  const result = await db.request('/rest/v1/crm_gmail_connections?on_conflict=owner_id', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ owner_id: db.owner, mailbox, access_mode: state.mode,
      encrypted_refresh: await seal(env, db.owner, received.refresh_token), updated_at: new Date().toISOString() }),
  });
  if (!result.ok) throw new GmailError('save');
  return redirect(settings, stateCookie('', 0));
}

async function applications(db, id) {
  const params = new URLSearchParams({ is_demo: 'eq.false', select: 'source_id,record', limit: id ? '1' : '500' });
  if (id) params.set('source_id', 'eq.' + id);
  const response = await db.request('/rest/v1/crm_applications?' + params);
  if (!response.ok) throw new GmailError('failure');
  return response.json();
}

async function matchingMail(token, job) {
  if (!job) throw new GmailError('failure');
  const company = String(job.organization || '').replace(/["\\{}]/g, ' ').trim();
  if (company.length < 2) return [];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(job.submitted_at || '') ? 'after:' + job.submitted_at.replaceAll('-', '/') : 'newer_than:180d';
  const query = new URLSearchParams({ q: `"${company}" ${date} -in:sent`, maxResults: '12' });
  const result = await gmail(token, '/messages?' + query);
  return Promise.all((result.messages || []).map(async ({ id, threadId }) => {
    const attributes = new URLSearchParams([['format', 'metadata'], ...['From','Subject','Date'].map(key => ['metadataHeaders', key])]);
    const item = await gmail(token, '/messages/' + encodeURIComponent(id) + '?' + attributes);
    return { id, threadId, fields: Object.fromEntries(item.payload.headers.map(header => [header.name.toLowerCase(), header.value])) };
  }));
}

function prepareDraft(data, replyToId) {
  const to = data.get('to')?.trim();
  const subject = data.get('subject')?.trim();
  const body = data.get('body');
  if (!/^[\w.!#$%&'*+/=?^\x60{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(to || '') ||
      !subject || subject.length > 150 || /[\r\n]/.test(subject) || !body || body.length > 12000) throw new GmailError('failure');
  const encodedSubject = Array.from(subject).reduce((parts, character) => {
    if (!parts.length || Buffer.byteLength(parts.at(-1) + character) > 42) parts.push('');
    parts[parts.length - 1] += character;
    return parts;
  }, []).map(part => '=?UTF-8?B?' + Buffer.from(part).toString('base64') + '?=').join('\r\n ');
  const threadHeaders = replyToId ? ['In-Reply-To: ' + replyToId, 'References: ' + replyToId] : [];
  const message = [`To: ${to}`, 'Subject: ' + encodedSubject, ...threadHeaders, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(body.replace(/\r?\n/g, '\r\n')).toString('base64').match(/.{1,76}/g).join('\r\n')].join('\r\n');
  return Buffer.from(message).toString('base64url');
}

function configured(env) {
  return env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.CRM_SESSION_SECRET &&
    /^[\w-]{43}$/.test(env.GMAIL_ENCRYPTION_KEY || '');
}

async function mailboxToken(env, db, saved) {
  const refresh = await unseal(env, db.owner, saved.encrypted_refresh);
  return (await tokens(env, { grant_type: 'refresh_token', refresh_token: refresh }, 'reconnect')).access_token;
}

function plainMessage(message) {
  const parts = [message.payload];
  while (parts.length) {
    const part = parts.shift();
    if (!part) continue;
    if (part.mimeType === 'text/plain' && !part.filename && part.body?.data) {
      return Buffer.from(part.body.data, 'base64url').toString('utf8').slice(0, 12000);
    }
    parts.push(...(part.parts || []));
  }
  return (message.snippet || '').slice(0, 12000);
}

export async function agentGmail(request, env, account, path) {
  const [, id, action, messageId] = /^\/([\w-]{1,128})\/gmail\/(messages|drafts)(?:\/([\w-]{1,128}))?$/.exec(path) || [];
  const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
  const draft = action === 'drafts' && request.method === 'POST' && !messageId;
  if (!id || (!draft && (action !== 'messages' || request.method !== 'GET'))) {
    return json({ error: 'Gmail operation unavailable.' }, 404);
  }
  if (!configured(env)) return json({ error: 'Gmail is not configured.' }, 503);
  try {
    const db = await client(env, account);
    const [job] = await applications(db, id);
    if (!job) return json({ error: 'Application not found.' }, 404);
    const saved = await connection(db);
    if (!saved) return json({ error: 'Connect Gmail in this workspace first.' }, 409);
    if (draft && saved.access_mode !== 'write') return json({ error: 'Gmail write access is required for drafts.' }, 403);
    let input;
    if (draft) {
      if (!request.headers.get('Content-Type')?.startsWith('application/json') ||
          Number(request.headers.get('Content-Length')) > 48000) return json({ error: 'Invalid draft request.' }, 400);
      const raw = await request.text();
      if (raw.length > 48000) return json({ error: 'Invalid draft request.' }, 400);
      input = JSON.parse(raw);
      if (typeof input?.body !== 'string' || !input.body.trim() || input.body.length > 12000 ||
          typeof input.messageId !== 'string' || !/^[\w-]{1,128}$/.test(input.messageId)) {
        return json({ error: 'A message ID and reply text are required.' }, 400);
      }
    }
    const token = await mailboxToken(env, db, saved);
    const messages = await matchingMail(token, job.record);
    const selectedId = draft ? input.messageId : messageId;
    if (!selectedId) return json({ accessMode: saved.access_mode, messages });
    const selected = messages.find(item => item.id === selectedId);
    if (!selected) return json({ error: 'Message not found among the results for this application.' }, 404);
    const original = await gmail(token, '/messages/' + encodeURIComponent(selected.id) + '?format=full');
    if (!draft) return json({ ...selected, body: plainMessage(original) });
    const headers = Object.fromEntries((original.payload?.headers || []).map(header => [header.name.toLowerCase(), header.value]));
    const sender = headers['reply-to'] || headers.from || '';
    const to = /<([^<>]+)>\s*$/.exec(sender)?.[1] || sender;
    const replyToId = headers['message-id']?.trim();
    if (!replyToId || !/^<[^<>\s]+>$/.test(replyToId)) return json({ error: 'Original email has no valid Message-ID.' }, 422);
    const subject = /^re:/i.test(headers.subject || '') ? headers.subject : 'Re: ' + (headers.subject || job.record.role);
    const raw = prepareDraft(new Map([['to', to], ['subject', subject], ['body', input.body]]), replyToId);
    const created = await gmail(token, '/drafts', { message: { raw, threadId: selected.threadId } });
    return json({ draftId: created.id, threadId: selected.threadId }, 201);
  } catch (error) {
    if (error instanceof GmailError && error.message === 'reconnect') return json({ error: 'Reconnect Gmail in this workspace.' }, 409);
    if (error instanceof SyntaxError) return json({ error: 'Invalid draft request.' }, 400);
    return json({ error: 'Gmail could not complete this request.' }, 502);
  }
}

function workspaceContents(t, saved, jobs, notice, matches, application, draft) {
  const options = jobs.map(({ source_id, record }) => `<option value="${escape(source_id)}" ${application === source_id ? 'selected' : ''}>${escape(record.organization)} · ${escape(record.role)}</option>`).join('');
  const write = saved.access_mode === 'write';
  let results = '';
  if (matches) {
    const list = matches.map(({ id, threadId, fields }) => `<li><label>${write ? `<input type="checkbox" name="message" value="${escape(id)}"> ` : ''}
<a href="https://mail.google.com/mail/u/${encodeURIComponent(saved.mailbox)}/#all/${encodeURIComponent(threadId)}" target="_blank" rel="noreferrer">${escape(fields.subject || '—')}</a>
<small>${escape(fields.from)} · ${escape(fields.date)}</small></label></li>`).join('');
    const html = `<ul>${list}</ul>`;
    results = !list ? `<p>${t.noResults}</p>` : write
      ? form('archive', `<input type="hidden" name="application" value="${escape(application)}">${html}`, t.archive) : html;
  }
  return `<p>${t.mailboxMode} · ${escape(saved.mailbox)} · ${write ? t.writeMode : t.readMode}</p>
${notice ? `<p role="status">${notice}</p>` : ''}
${options ? form('search', `<label>${t.company}<select name="application">${options}</select></label>`, t.search) : ''}
${results}
${write ? form('draft', `<label>${t.to}<input type="email" name="to" required maxlength="254"></label>
<label>${t.subject}<input name="subject" required maxlength="150"></label>
<label>${t.body}<textarea name="body" rows="7" required maxlength="12000"></textarea></label>`, t.draft) : ''}
${write && draft ? `<a href="https://mail.google.com/mail/u/${encodeURIComponent(saved.mailbox)}/#drafts" target="_blank" rel="noreferrer">${t.review}</a>
${form('send', `<input type="hidden" name="draft" value="${escape(draft)}"><label><input type="checkbox" name="confirm" value="yes" required> ${t.confirm}</label>`, t.send)}` : ''}
<p>${t.changeMode}</p>${form('disconnect', '', t.disconnect)}`;
}

export async function gmailPage(request, env, account, session) {
  const language = localeFor(request);
  const t = copy[language];
  const url = new URL(request.url);
  const view = (html, status) => render(language, html, status, pageTheme(request));
  if (!configured(env)) return view(`<p>${t.unavailable}</p>`, 503);
  const mailbox = (account === 'owner' ? env.CRM_OWNER_EMAIL : env.CRM_EMAIL)?.toLowerCase();
  try {
    const db = await client(env, account);
    if (url.pathname === callback && request.method === 'GET') return await connect(request, env, db, session, mailbox);
    const saved = await connection(db);
    let notice;
    const issue = url.searchParams.get('issue');
    const alert = ['state', 'denied', 'exchange', 'client', 'scope', 'offline', 'profile', 'save', 'wrong', 'failure'].includes(issue)
      ? `<p role="alert">${t[issue]}</p>` : '';
    let application;
    let matches;
    let draft;
    let data;
    if (request.method === 'POST') {
      if (request.headers.get('Origin') !== url.origin ||
          !request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded') ||
          Number(request.headers.get('Content-Length')) > 48000) return view(t.failure, 403);
      const raw = await request.text();
      if (raw.length > 48000) return view(t.failure, 413);
      data = new URLSearchParams(raw);
    } else if (request.method !== 'GET') return view(t.failure, 405);
    const action = data?.get('action');
    if (!saved) {
      if (['read', 'write'].includes(action) && request.method === 'POST') return begin(env, session, action, mailbox);
      return view(`${alert}<p>${t.disconnected}</p>${form('read', '', t.read)}
<p>${t.writeDetails}</p>${form('write', '', t.write)}`);
    }
    if (action === 'disconnect') {
      const refresh = await unseal(env, db.owner, saved.encrypted_refresh);
      await fetch(oauth + '/revoke', { method: 'POST', body: new URLSearchParams({ token: refresh }), signal: AbortSignal.timeout(8000) });
      const response = await db.request('/rest/v1/crm_gmail_connections?owner_id=eq.' + db.owner, { method: 'DELETE' });
      if (!response.ok) throw new GmailError('failure');
      return redirect(settings);
    }
    const jobs = await applications(db);
    if (action) {
      if (action !== 'search' && saved.access_mode !== 'write') return view(t.failure, 403);
      const token = await mailboxToken(env, db, saved);
      application = data.get('application');
      if (action === 'search' || action === 'archive') {
        matches = await matchingMail(token, jobs.find(job => job.source_id === application)?.record);
      }
      if (action === 'archive') {
        const selected = matches.filter(item => data.getAll('message').includes(item.id));
        if (!selected.length) throw new GmailError('failure');
        const labels = await gmail(token, '/labels');
        const label = labels.labels.find(item => item.name === 'Job search') ||
          await gmail(token, '/labels', { name: 'Job search' });
        await gmail(token, '/messages/batchModify', {
          ids: selected.map(item => item.id), addLabelIds: [label.id], removeLabelIds: ['INBOX'],
        });
        notice = t.archived;
      }
      if (action === 'draft') {
        draft = (await gmail(token, '/drafts', { message: { raw: prepareDraft(data) } })).id;
        notice = t.saved;
      }
      if (action === 'send') {
        const id = data.get('draft');
        if (data.get('confirm') !== 'yes' || !/^[\w-]{1,250}$/.test(id || '')) throw new GmailError('failure');
        await gmail(token, '/drafts/send', { id });
        notice = t.sent;
      }
    }
    return view(workspaceContents(t, saved, jobs, notice, matches, application, draft));
  } catch (error) {
    const reason = error instanceof GmailError && Object.hasOwn(t, error.message) ? error.message : 'failure';
    if (url.pathname === callback) return redirect(settings + '?issue=' + reason, stateCookie('', 0));
    const text = t[reason];
    return view(`<p role="alert">${text}</p><p><a href="${settings}">${t.title}</a></p>`, 400);
  }
}
