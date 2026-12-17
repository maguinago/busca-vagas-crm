import { createHmac, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { client } from './supabase.mjs';
import { cookieValue, localeFor, pageTheme, pageThemeStyles } from './locale.mjs';
import { readPlainDraft, namedDraftLinks, replacementDraftBody, linkDraftBody } from './gmail-draft-links.mjs';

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
    write: 'Connect with read and write access', disconnect: 'Revoke Gmail access',
    upgrade: 'Switch to read/write access', downgrade: 'To switch to read-only access, revoke the current grant and reconnect.',
    failure: 'The Gmail request could not be completed.', wrong: 'Choose the Gmail account registered to this workspace.',
    denied: 'Google did not grant Gmail access. Choose Connect Gmail and approve the requested permission.',
    state: 'This connection attempt expired or was interrupted. Start again from Gmail settings.',
    exchange: 'Google could not complete this authorization attempt. Start a new connection from Gmail settings.',
    client: 'Google rejected Labuta’s Gmail client configuration.',
    scope: 'Google did not grant the Gmail permission you selected. Reconnect and select that permission in Google.',
    offline: 'Google did not provide ongoing access. Disconnect Labuta in your Google Account permissions, then reconnect it here.',
    profile: 'Google authorized the connection, but Labuta could not read the mailbox profile. Check that the Gmail API is enabled in the OAuth project.',
    save: 'Google authorized the mailbox, but Labuta could not save the connection.',
    mailboxMode: 'Connected mailbox', readMode: 'Read only', writeMode: 'Read and write',
    reconnect: 'Gmail is no longer authorized. Reconnect your mailbox to resume application email checks.',
    reconnectRead: 'Reconnect with read-only access', reconnectWrite: 'Reconnect with read and write access',
    unverified: 'Labuta could not verify your Gmail authorization. Refresh this page to try again.',
  },
  'pt-BR': {
    title: 'Configurações do Gmail', back: 'Voltar às candidaturas', unavailable: 'A autorização do Gmail está em configuração.',
    disconnected: 'Conecte a caixa de entrada deste espaço.', read: 'Conectar com acesso somente para leitura',
    write: 'Conectar com acesso para leitura e escrita', disconnect: 'Revogar acesso ao Gmail',
    upgrade: 'Mudar para leitura e escrita', downgrade: 'Para usar somente leitura, revogue o acesso atual e reconecte.',
    failure: 'Não foi possível concluir a solicitação ao Gmail.', wrong: 'Escolha a conta Gmail cadastrada neste espaço.',
    denied: 'O Google não concedeu acesso ao Gmail. Reconecte e aprove a permissão solicitada.',
    state: 'Esta tentativa de conexão expirou ou foi interrompida. Inicie outra nas configurações do Gmail.',
    exchange: 'O Google não concluiu esta autorização. Inicie outra conexão nas configurações do Gmail.',
    client: 'O Google rejeitou a configuração OAuth do Gmail do Labuta.',
    scope: 'O Google não concedeu a permissão escolhida. Reconecte e selecione essa permissão no Google.',
    offline: 'O Google não concedeu acesso contínuo. Remova o Labuta nas permissões da sua conta Google e conecte novamente.',
    profile: 'O Google autorizou a conexão, mas o Labuta não conseguiu consultar a conta. Confira se a API do Gmail está ativa no projeto OAuth.',
    save: 'O Google autorizou a conta, mas o Labuta não conseguiu salvar a conexão.',
    mailboxMode: 'Conta conectada', readMode: 'Somente leitura', writeMode: 'Leitura e escrita',
    reconnect: 'O Gmail não está mais autorizado. Reconecte sua conta para retomar a verificação de e-mails das candidaturas.',
    reconnectRead: 'Reconectar com acesso somente para leitura', reconnectWrite: 'Reconectar com acesso para leitura e escrita',
    unverified: 'O Labuta não conseguiu verificar a autorização do Gmail. Atualize esta página para tentar novamente.',
  },
};

function escape(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function form(action, text) {
  return `<form method="post" action="${settings}"><input type="hidden" name="action" value="${action}"><button>${text}</button></form>`;
}

function render(language, contents, status = 200, theme = 'system') {
  const t = copy[language];
  return new Response(`<!doctype html><html lang="${language}" data-theme="${theme}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Labuta</title><link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2">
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
    if (failure === 'exchange' || failure === 'refresh') {
      const rejected = await response.json().catch(() => ({}));
      if (['invalid_client', 'unauthorized_client', 'redirect_uri_mismatch'].includes(rejected.error)) {
        throw new GmailError('client');
      }
      if (failure === 'refresh' && rejected.error === 'invalid_grant') throw new GmailError('reconnect');
    }
    if (failure === 'verify' && response.status === 401) throw new GmailError('reconnect');
    if (failure === 'draft-operation' && response.status === 404) throw new GmailError('draft-missing');
    throw new GmailError(failure);
  }
  return response.status === 204 ? null : response.json();
}

function tokens(env, parameters, failure) {
  return requestJson(oauth + '/token', { method: 'POST', body: new URLSearchParams({
    client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET, ...parameters,
  }) }, failure);
}

function gmail(token, path, body, failure, method = 'POST') {
  const headers = { Authorization: 'Bearer ' + token };
  if (body === undefined) return requestJson(mailboxApi + path, { headers }, failure);
  return requestJson(mailboxApi + path, {
    method, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }, failure);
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
  if (state.mode === 'read' && (await connection(db))?.access_mode === 'write') throw new GmailError('downgrade');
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
  const params = new URLSearchParams({ is_demo: 'eq.false', source_id: 'eq.' + id, select: 'record', limit: '1' });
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
    return {
      id, threadId, labelIds: item.labelIds || [],
      fields: Object.fromEntries(item.payload.headers.map(header => [header.name.toLowerCase(), header.value])),
    };
  }));
}

export async function labelLinkedMessages(token, accessMode, messages) {
  if (accessMode !== 'write' || !messages.length) return;
  const name = 'Job search';
  const findLabel = async () => {
    const result = await gmail(token, '/labels');
    return (result.labels || []).find(label => label.name.toLowerCase() === name.toLowerCase())?.id;
  };
  let labelId = await findLabel();
  if (!labelId) {
    try {
      labelId = (await gmail(token, '/labels', { name })).id;
    } catch (error) {
      labelId = await findLabel();
      if (!labelId) throw error;
    }
  }
  if (!labelId) throw new GmailError('failure');
  const ids = messages.filter(message => !message.labelIds.includes(labelId)).map(message => message.id);
  if (ids.length) await gmail(token, '/messages/batchModify', { ids, addLabelIds: [labelId] });
}

export async function labelGmailEvent(env, account, event) {
  const id = /^gmail:([a-z0-9]{12,40})$/i.exec(event?.id || '')?.[1];
  if (!id || typeof event.source !== 'string' || !configured(env)) return;
  const source = URL.parse(event.source);
  if (source?.origin !== 'https://mail.google.com' || !source.pathname.startsWith('/mail/u/') ||
      source.hash !== '#all/' + id) return;
  const db = await client(env, account);
  const saved = await connection(db);
  if (saved?.access_mode !== 'write') return;
  const token = await mailboxToken(env, db, saved);
  const metadata = await gmail(token, '/messages/' + id + '?format=minimal');
  await labelLinkedMessages(token, saved.access_mode, [{ id, labelIds: metadata.labelIds || [] }]);
}

const draftAddress = /^[\w.!#$%&'*+/=?^\x60{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
const messageIdentifier = /^<[^<>\s\x00-\x1f\x7f]+>$/;

function prepareDraft(data, replyToId, reply = null) {
  const to = data.get('to')?.trim();
  const subject = data.get('subject')?.trim();
  const body = data.get('body');
  if ((!reply && !draftAddress.test(to || '')) || (!reply && !subject) ||
      subject.length > (reply ? 980 : 150) || /[\x00-\x1f\x7f]/.test(subject) || !body || body.length > 12000) {
    throw new GmailError('failure');
  }
  const encodedSubject = Array.from(subject).reduce((parts, character) => {
    if (!parts.length || Buffer.byteLength(parts.at(-1) + character) > 42) parts.push('');
    parts[parts.length - 1] += character;
    return parts;
  }, []).map(part => '=?UTF-8?B?' + Buffer.from(part).toString('base64') + '?=').join('\r\n ');
  const threadHeaders = replyToId ? ['In-Reply-To: ' + replyToId, 'References: ' + (reply?.references || [replyToId]).join('\r\n ')] : [];
  const recipients = reply ? ['To: ' + reply.to.join(',\r\n '), ...(reply.cc.length ? ['Cc: ' + reply.cc.join(',\r\n ')] : [])] : [`To: ${to}`];
  const message = [...recipients, 'Subject: ' + encodedSubject, ...threadHeaders, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(body.replace(/\r?\n/g, '\r\n')).toString('base64').match(/.{1,76}/g).join('\r\n')].join('\r\n');
  return Buffer.from(message).toString('base64url');
}

const replyHeaderNames = ['From', 'Reply-To', 'To', 'Cc', 'Subject', 'Message-ID', 'References', 'In-Reply-To'];

function metadataQuery(names, fields) {
  return new URLSearchParams([['format', 'metadata'], ['fields', fields],
    ...names.map(name => ['metadataHeaders', name])]);
}

function mailboxKey(address) {
  const [local, domain] = address.toLowerCase().split('@');
  return ['gmail.com', 'googlemail.com'].includes(domain)
    ? local.split('+')[0].replaceAll('.', '') + '@gmail.com'
    : address.toLowerCase();
}

function parseReplyAddresses(value = '') {
  if (!value.trim()) return [];
  // Support ordinary addr-spec and name-addr lists. Reject unsupported syntax before drafting.
  const entries = value.match(/(?:[^,"<>]+|"(?:\\.|[^"\\])*"|<[^<>]*>)+|,/g) || [];
  if (entries.join('') !== value || entries.some((entry, index) => (entry === ',') !== (index % 2 === 1)) ||
      entries.at(-1) === ',') throw new GmailError('reply-headers');
  return entries.filter((_, index) => index % 2 === 0).map(entry => {
    const address = (/^\s*(?:[^"<>()\r\n]|"(?:\\.|[^"\\])*")*<([^<>]+)>\s*$/.exec(entry)?.[1] ?? entry).trim();
    if (address.length > 254 || !draftAddress.test(address)) throw new GmailError('reply-headers');
    return address;
  });
}

function replyDetails(original, mailbox, replyAll) {
  const headers = Object.fromEntries((original.payload?.headers || []).map(({ name, value }) =>
    [name.toLowerCase(), value.replace(/\r\n[ \t]+/g, ' ')]));
  const parent = headers['message-id']?.trim();
  const subject = headers.subject ?? '';
  if (!parent || parent.length > 900 || !messageIdentifier.test(parent) ||
      subject.length > 980 || /[\x00-\x1f\x7f]/.test(subject)) throw new GmailError('reply-headers');
  const from = parseReplyAddresses(headers.from);
  const self = mailboxKey(mailbox);
  const seen = new Set([self]);
  const ownMessage = original.labelIds?.includes('SENT') || from.some(address => mailboxKey(address) === self);
  if (ownMessage) for (const address of from) seen.add(mailboxKey(address));
  const unique = addresses => addresses.filter(address => {
    const key = mailboxKey(address);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const to = unique(parseReplyAddresses(ownMessage ? headers.to : headers['reply-to'] || headers.from));
  const cc = replyAll ? unique([
    ...(!ownMessage ? parseReplyAddresses(headers.to) : []), ...parseReplyAddresses(headers.cc),
  ]) : [];
  if (!to.length && cc.length) to.push(cc.shift());
  if (!to.length || to.length + cc.length > 100) throw new GmailError('reply-headers');
  const chain = (headers.references || headers['in-reply-to'] || '').split(/\s+/)
    .filter(id => id.length <= 900 && messageIdentifier.test(id) && id !== parent);
  const references = [...new Set(chain), parent];
  if (references.join(' ').length > 12000) throw new GmailError('reply-headers');
  return { to, cc, subject, parent, references };
}

function configured(env) {
  return env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.CRM_SESSION_SECRET &&
    /^[\w-]{43}$/.test(env.GMAIL_ENCRYPTION_KEY || '');
}

async function mailboxToken(env, db, saved) {
  const refresh = await unseal(env, db.owner, saved.encrypted_refresh);
  return (await tokens(env, { grant_type: 'refresh_token', refresh_token: refresh }, 'refresh')).access_token;
}

async function verifyMailbox(token, mailbox) {
  const profile = await gmail(token, '/profile', undefined, 'verify');
  if (profile.emailAddress?.toLowerCase() !== mailbox) throw new GmailError('reconnect');
  return profile.emailAddress;
}

async function connectionState(env, db, saved, mailbox) {
  if (!saved) return 'disconnected';
  if (!mailbox || saved.mailbox?.toLowerCase() !== mailbox) return 'reconnect';
  try {
    await verifyMailbox(await mailboxToken(env, db, saved), mailbox);
    return 'connected';
  } catch (error) {
    return error instanceof GmailError && error.message === 'reconnect' ? 'reconnect' : 'unverified';
  }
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

const ownerMessageId = /^[a-z0-9]{1,80}$/i;
const ownerDraftId = /^[a-z0-9_-]{1,128}$/i;
const maxAttachmentBytes = 25 * 1024 * 1024;
const outcomeNames = { negative: 'Negative', advance: 'Advance', attention: 'Attention' };

function* attachmentParts(part) {
  if (!part) return;
  const disposition = part.headers?.find(header => header.name.toLowerCase() === 'content-disposition')?.value;
  const contentId = part.headers?.find(header => header.name.toLowerCase() === 'content-id')?.value;
  const inline = /^\s*inline\b/i.test(disposition || '') || Boolean(contentId);
  if (part.body && (part.filename || /^\s*attachment\b/i.test(disposition || '') ||
      (inline && !/^(?:text|multipart)\//i.test(part.mimeType || '')))) {
    yield {
      body: part.body,
      metadata: { partId: part.partId ?? '', filename: part.filename || '', mimeType: part.mimeType || 'application/octet-stream',
        size: part.body.size ?? null, inline },
    };
  }
  for (const child of part.parts || []) yield* attachmentParts(child);
}

async function applyOwnerLabels(token, entries, labelsOnly) {
  const categories = ['label', 'receipt', ...Object.keys(outcomeNames)];
  if (!entries || Array.isArray(entries) || typeof entries !== 'object' ||
      Object.entries(entries).some(([key, ids]) => !categories.includes(key) ||
        !Array.isArray(ids) || ids.length > 100 || ids.some(id => typeof id !== 'string' || !ownerMessageId.test(id)))) {
    throw new SyntaxError('Invalid Gmail action manifest.');
  }
  const changes = new Map();
  for (const key of categories) {
    for (const id of new Set(entries[key] || [])) {
      if (!changes.has(id)) changes.set(id, []);
      changes.get(id).push(key);
    }
  }
  const archive = actions => !labelsOnly && actions.some(key => key === 'receipt' || key === 'negative');
  if (changes.size > 100 || [...changes.values()].some(actions =>
    archive(actions) && actions.some(key => key === 'advance' || key === 'attention'))) {
    throw new SyntaxError('Invalid Gmail action manifest.');
  }
  if (!changes.size) return [];
  const list = async () => new Map(((await gmail(token, '/labels')).labels || [])
    .map(label => [label.name.toLowerCase(), label]));
  const known = await list();
  async function getOrCreate(name) {
    const key = name.toLowerCase();
    if (!known.has(key)) {
      try {
        known.set(key, await gmail(token, '/labels', { name }));
      } catch (error) {
        const created = (await list()).get(key);
        if (!created) throw error;
        known.set(key, created);
      }
    }
    return known.get(key);
  }
  const parent = await getOrCreate('Job search');
  const names = Object.fromEntries(await Promise.all(Object.entries(outcomeNames)
    .filter(([key]) => entries[key]?.length)
    .map(async ([key, value]) => [key, (await getOrCreate(parent.name + '/' + value)).id])));
  const groups = new Map();
  for (const [id, actions] of changes) {
    const signature = actions.join(',');
    if (!groups.has(signature)) groups.set(signature, { actions, ids: [] });
    groups.get(signature).ids.push(id);
  }
  for (const { ids, actions } of groups.values()) {
    await gmail(token, '/messages/batchModify', {
      ids,
      addLabelIds: [parent.id, ...actions.filter(key => key in names).map(key => names[key])],
      removeLabelIds: archive(actions) ? ['INBOX'] : [],
    });
  }
  return [...changes].map(([id, actions]) => ({ id, actions }));
}

export async function ownerGmail(request, env) {
  const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return json({ error: 'Method unavailable.' }, 405);
  if (!configured(env)) return json({ error: 'Gmail is not configured.' }, 503);
  try {
    const raw = await request.text();
    if (raw.length > 48000) throw new SyntaxError();
    const input = JSON.parse(raw);
    const action = input?.action;
    if (!['status', 'search', 'read', 'thread', 'attachments', 'attachment', 'labels', 'draft',
      'reply-preview', 'reply-draft', 'draft-link-preview', 'draft-link-edit'].includes(action)) throw new SyntaxError();
    const replyAction = action === 'reply-preview' || action === 'reply-draft';
    const draftLinkAction = action === 'draft-link-preview' || action === 'draft-link-edit';
    const editLinks = action === 'draft-link-edit';
    const validId = id => typeof id === 'string' && ownerMessageId.test(id);
    if (draftLinkAction && (typeof input.draftId !== 'string' || !ownerDraftId.test(input.draftId) || !validId(input.threadId) ||
        (editLinks && (typeof input.revision !== 'string' || !/^[a-f0-9]{64}$/.test(input.revision))))) {
      throw new SyntaxError();
    }
    const body = editLinks ? replacementDraftBody(input.body) : undefined;
    const links = editLinks ? namedDraftLinks(input.links === undefined && body !== undefined ? [] : input.links,
      body !== undefined) : [];
    if ((action === 'thread' || replyAction) && (!validId(input.threadId) ||
        (replyAction && (!validId(input.messageId) || typeof input.replyAll !== 'boolean')) ||
        (action === 'reply-draft' && (typeof input.body !== 'string' || !input.body.trim() || input.body.length > 12000)))) {
      return json({ error: 'Invalid Gmail thread or reply request.' }, 400);
    }
    const attachmentAction = action === 'attachments' || action === 'attachment';
    if (attachmentAction && (typeof input.id !== 'string' || !ownerMessageId.test(input.id) ||
        (action === 'attachment' && (typeof input.partId !== 'string' || input.partId.length > 128 ||
          /[\x00-\x1f\x7f]/.test(input.partId))))) {
      return json({ error: 'Invalid Gmail message ID or attachment part ID.' }, 400);
    }
    const db = await client(env, 'owner');
    const saved = await connection(db);
    if (!saved || !env.CRM_OWNER_EMAIL || saved.mailbox?.toLowerCase() !== env.CRM_OWNER_EMAIL.toLowerCase()) {
      return json({ error: 'Reconnect your personal Gmail in Labuta.' }, 409);
    }
    if ((['labels', 'draft', 'reply-draft'].includes(action) || draftLinkAction) && saved.access_mode !== 'write') {
      return json({ error: 'Enable Gmail write access in Labuta.' }, 403);
    }
    const token = await mailboxToken(env, db, saved);
    if (action === 'status') {
      const emailAddress = await verifyMailbox(token, saved.mailbox.toLowerCase());
      return json({ emailAddress, accessMode: saved.access_mode, capabilities: {
        thread: true, attachments: true, replyPreview: true,
        replyDraft: saved.access_mode === 'write', draftLinkEdit: saved.access_mode === 'write',
        draftBodyEdit: saved.access_mode === 'write', send: false,
      } });
    }
    if (draftLinkAction) {
      await verifyMailbox(token, saved.mailbox.toLowerCase());
      const path = '/drafts/' + input.draftId;
      const current = await gmail(token, path + '?format=raw', undefined, 'draft-operation');
      const snapshot = readPlainDraft(current, input.threadId);
      if (editLinks && (snapshot?.revision !== input.revision || current?.id !== input.draftId)) {
        return json({ error: 'The draft changed or moved. Read it again before editing.' }, 412);
      }
      if (!snapshot || current.id !== input.draftId) {
        return json({ error: 'Choose a plain-text reply draft in the specified thread.' }, 422);
      }
      const { preservedHeaders, ...preview } = snapshot;
      if (!editLinks) return json(preview);
      const raw = linkDraftBody(snapshot, links, body);
      if (!raw) return json({ error: 'Each link must match a unique, non-overlapping span of draft text.' }, 422);
      const updated = await gmail(token, path, {
        id: input.draftId, message: { raw, threadId: input.threadId },
      }, 'draft-operation', 'PUT');
      if (updated?.id !== input.draftId || updated.message?.threadId !== input.threadId) {
        throw new GmailError('failure');
      }
      return json({ draftId: updated.id, threadId: updated.message.threadId, messageId: updated.message.id });
    }
    if (action === 'search') {
      if (typeof input.query !== 'string' || !input.query.trim() || input.query.length > 3000 ||
          !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 40 ||
          (input.pageToken !== undefined && (typeof input.pageToken !== 'string' || input.pageToken.length > 512))) {
        throw new SyntaxError();
      }
      const params = new URLSearchParams({ q: input.query, maxResults: String(input.limit) });
      if (input.pageToken) params.set('pageToken', input.pageToken);
      const listing = await gmail(token, '/messages?' + params);
      const fields = new URLSearchParams([['format', 'metadata'], ['metadataHeaders', 'From'], ['metadataHeaders', 'Subject']]);
      const messages = await Promise.all((listing.messages || []).map(({ id }) =>
        gmail(token, '/messages/' + encodeURIComponent(id) + '?' + fields)));
      return json({ messages, nextPageToken: listing.nextPageToken || null });
    }
    if (action === 'read') {
      if (typeof input.id !== 'string' || !ownerMessageId.test(input.id)) throw new SyntaxError();
      return json(await gmail(token, '/messages/' + input.id + '?format=full&fields=id,threadId,internalDate,snippet,payload'));
    }
    if (action === 'thread' || replyAction) {
      const mailbox = saved.mailbox.toLowerCase();
      await verifyMailbox(token, mailbox);
      if (action === 'thread') {
        const params = metadataQuery(['From', 'To', 'Cc', 'Subject'],
          'id,messages(id,threadId,internalDate,labelIds,payload(headers))');
        return json(await gmail(token, '/threads/' + input.threadId + '?' + params));
      }
      const params = metadataQuery(replyHeaderNames, 'id,threadId,labelIds,payload(headers)');
      const original = await gmail(token, '/messages/' + input.messageId + '?' + params);
      if (original.threadId !== input.threadId || original.labelIds?.some(label => ['DRAFT', 'TRASH'].includes(label))) {
        return json({ error: 'Choose an existing, non-draft message in the specified thread.' }, 422);
      }
      const reply = replyDetails(original, mailbox, input.replyAll);
      const preview = { threadId: original.threadId, messageId: original.id, to: reply.to, cc: reply.cc, subject: reply.subject };
      if (action === 'reply-preview') return json(preview);
      const raw = prepareDraft(new Map([['subject', reply.subject], ['body', input.body]]), reply.parent, reply);
      const draft = await gmail(token, '/drafts', { message: { raw, threadId: original.threadId } });
      return json({ draft_id: draft.id, ...preview }, 201);
    }
    if (attachmentAction) {
      await verifyMailbox(token, saved.mailbox.toLowerCase());
      const messagePath = '/messages/' + input.id;
      const message = await gmail(token, messagePath + '?format=full&fields=payload');
      const parts = [...attachmentParts(message.payload)];
      if (action === 'attachments') return json({ attachments: parts.map(({ metadata }) => metadata) });
      const part = parts.find(({ metadata }) => metadata.partId === input.partId);
      if (!part) return json({ error: 'Attachment part not found in this message.' }, 404);
      if (part.metadata.size > maxAttachmentBytes) return json({ error: 'Attachment exceeds 25 MiB.' }, 413);
      const body = part.body.attachmentId
        ? await gmail(token, messagePath + '/attachments/' + encodeURIComponent(part.body.attachmentId))
        : part.body;
      const data = body.data ?? (body.size === 0 ? '' : null);
      if (typeof data !== 'string' || (!data && body.size !== 0)) throw new GmailError('failure');
      if (body.size > maxAttachmentBytes || data.length > 4 * Math.ceil(maxAttachmentBytes / 3)) {
        return json({ error: 'Attachment exceeds 25 MiB.' }, 413);
      }
      return json({ ...part.metadata, size: body.size ?? part.metadata.size, data });
    }
    if (action === 'labels') return json(await applyOwnerLabels(token, input.entries, input.labelsOnly === true));
    const fields = input.fields;
    if (!fields || ['to', 'subject', 'body'].some(key => typeof fields[key] !== 'string' || !fields[key].trim())) {
      throw new SyntaxError();
    }
    const rawDraft = prepareDraft(new Map(Object.entries(fields)));
    const draft = await gmail(token, '/drafts', { message: { raw: rawDraft } });
    return json({ draft_id: draft.id }, 201);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: 'Invalid Gmail request.' }, 400);
    if (error instanceof GmailError && error.message === 'reconnect') {
      return json({ error: 'Reconnect Gmail in Labuta.' }, 409);
    }
    if (error instanceof GmailError && error.message === 'reply-headers') {
      return json({ error: 'The source message has missing or unsupported reply headers.' }, 422);
    }
    if (error instanceof GmailError && error.message === 'draft-missing') {
      return json({ error: 'Draft no longer exists.' }, 404);
    }
    return json({ error: 'Gmail could not complete this request.' }, 502);
  }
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
    const matched = await matchingMail(token, job.record);
    if (!draft) {
      try {
        await labelLinkedMessages(token, saved.access_mode, matched);
      } catch {
        console.warn('Could not apply the Job search label to linked Gmail messages.');
      }
    }
    const messages = matched.map(({ labelIds, ...message }) => message);
    const selectedId = draft ? input.messageId : messageId;
    if (!selectedId) return json({
      accessMode: saved.access_mode,
      messages: messages.map(item => ({
        ...item,
        url: 'https://mail.google.com/mail/u/' + encodeURIComponent(saved.mailbox) + '/#all/' + encodeURIComponent(item.threadId),
      })),
    });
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
    const issue = url.searchParams.get('issue');
    const alert = ['state', 'denied', 'exchange', 'client', 'scope', 'offline', 'profile', 'save', 'wrong', 'failure', 'downgrade'].includes(issue)
      ? `<p role="alert">${t[issue]}</p>` : '';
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
    if (['read', 'write'].includes(action)) {
      if (action === 'read' && saved?.access_mode === 'write') return redirect(settings + '?issue=downgrade');
      if (saved?.access_mode === action && await connectionState(env, db, saved, mailbox) !== 'reconnect') {
        return redirect(settings);
      }
      return begin(env, session, action, mailbox);
    }
    if (action === 'disconnect' && saved) {
      const refresh = await unseal(env, db.owner, saved.encrypted_refresh);
      const revoked = await fetch(oauth + '/revoke', { method: 'POST', body: new URLSearchParams({ token: refresh }), signal: AbortSignal.timeout(8000) });
      if (!revoked.ok) {
        const detail = await revoked.json().catch(() => ({}));
        if (revoked.status !== 400 || detail.error !== 'invalid_token') throw new GmailError('failure');
      }
      const response = await db.request('/rest/v1/crm_gmail_connections?owner_id=eq.' + db.owner, { method: 'DELETE' });
      if (!response.ok) throw new GmailError('failure');
      return redirect(settings);
    }
    if (action) return view(t.failure, 400);
    const state = await connectionState(env, db, saved, mailbox);
    if (state === 'disconnected') return view(alert + '<p>' + t.disconnected + '</p>' + form('read', t.read) + form('write', t.write));
    const disconnect = form('disconnect', t.disconnect);
    if (state === 'unverified') return view(alert + `<p role="status">${t.unverified}</p>` + disconnect);
    if (state === 'reconnect') {
      const read = saved.access_mode === 'read' ? form('read', t.reconnectRead) : `<p>${t.downgrade}</p>`;
      return view(alert + `<p role="status">${t.reconnect}</p>` + read + form('write', t.reconnectWrite) + disconnect);
    }
    const connected = '<p>' + t.mailboxMode + ' · ' + escape(saved.mailbox) + ' · ' +
      (saved.access_mode === 'write' ? t.writeMode : t.readMode) + '</p>';
    const change = saved.access_mode === 'read' ? form('write', t.upgrade)
      : issue === 'downgrade' ? '' : `<p>${t.downgrade}</p>`;
    return view(alert + connected + change + disconnect);
  } catch (error) {
    const reason = error instanceof GmailError && Object.hasOwn(t, error.message) ? error.message : 'failure';
    if (url.pathname === callback) return redirect(settings + '?issue=' + reason, stateCookie('', 0));
    const text = t[reason];
    return view(`<p role="alert">${text}</p><p><a href="${settings}">${t.title}</a></p>`, 400);
  }
}
