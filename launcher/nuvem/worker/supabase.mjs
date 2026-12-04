import { randomUUID } from 'node:crypto';
import { fitLevels } from '../../../dashboard/src/application-list.js';

const states = new Set([
  'shortlisted', 'prepared', 'attempted', 'submitted', 'action_required', 'interview',
  'offer', 'rejected', 'withdrawn', 'closed',
]);
const stageFor = {
  receipt: 'submitted', request: 'action_required', interview: 'interview',
  offer: 'offer', rejection: 'rejected', withdrawal: 'withdrawn',
};
const eventTypes = new Set([...Object.keys(stageFor), 'update', 'note']);
const sessions = new Map();
const documentLimit = 12 * 1024 * 1024;
const routes = /^\/([\w-]+)(?:\/(events)|\/documents\/(resume|cover|formletter|email|notes)(\/review)?)?$/;

class CloudError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function responseJson(response) {
  if (!response.ok) throw new CloudError(502, 'Cloud storage request failed.');
  return response.json();
}

export async function client(env, account) {
  const suffix = account === 'owner' ? 'OWNER' : 'CANDIDATE';
  const email = env['CRM_SUPABASE_EMAIL_' + suffix];
  const password = env['CRM_SUPABASE_PASSWORD_' + suffix];
  if (!email || !password || !env.CRM_SUPABASE_URL || !env.CRM_SUPABASE_KEY) {
    throw new CloudError(503, 'Cloud storage is unavailable.');
  }
  const base = env.CRM_SUPABASE_URL;
  const key = env.CRM_SUPABASE_KEY;
  const cacheKey = base + '|' + email;
  let session = sessions.get(cacheKey);
  if (!session || session.expires_at < Date.now() / 1000 + 60) {
    session = await responseJson(await fetch(base + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }));
    sessions.set(cacheKey, session);
  }
  return {
    owner: session.user.id,
    request(path, options = {}) {
      return fetch(base + path, {
        ...options,
        headers: { apikey: key, Authorization: 'Bearer ' + session.access_token, ...options.headers },
      });
    },
  };
}

export const profileSourceId = '!job-search-profile';

function tablePath(owner, id, revision) {
  const params = new URLSearchParams({
    select: 'source_id,record', owner_id: 'eq.' + owner, is_demo: 'eq.false',
  });
  params.set('source_id', id ? 'eq.' + id : 'neq.' + profileSourceId);
  if (revision) params.set('record->>revision', 'eq.' + revision);
  return '/rest/v1/crm_applications?' + params;
}

async function rows(db, id) {
  return responseJson(await db.request(tablePath(db.owner, id)));
}

function validAts(ats) {
  return ats && [ats.readiness, ats.parsing].every(score =>
    Number.isFinite(score) && score >= 0 && score <= 100);
}

function validArchiveDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

function documentReview(input) {
  if (typeof input?.general !== 'string' || input.general.length > 6000 ||
      (input.generalArchivedAt != null && (!input.general.trim() || !validArchiveDate(input.generalArchivedAt))) ||
      !Array.isArray(input.comments) || input.comments.length > 100) {
    throw new CloudError(400, 'Invalid document review.');
  }
  const ids = new Set();
  const comments = input.comments.map(comment => {
    const { start, end, line, archivedAt } = comment || {};
    const positioned = start != null || end != null || line != null;
    if (typeof comment?.id !== 'string' || !/^[\w-]{1,64}$/.test(comment.id) || ids.has(comment.id) ||
        typeof comment.anchor !== 'string' || !comment.anchor.trim() || comment.anchor.length > 500 ||
        typeof comment.text !== 'string' || !comment.text.trim() || comment.text.length > 1200 ||
        (comment.page != null && (!Number.isInteger(comment.page) || comment.page < 1 || comment.page > 1000)) ||
        (positioned && (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > 1_000_000 ||
          (line != null && (!Number.isInteger(line) || line < 0 || line > 10_000)))) ||
        (archivedAt != null && !validArchiveDate(archivedAt))) {
      throw new CloudError(400, 'Invalid document review.');
    }
    ids.add(comment.id);
    return {
      id: comment.id, anchor: comment.anchor.trim(), text: comment.text.trim(), page: comment.page ?? null,
      ...(positioned ? { start, end, line: line ?? null } : {}),
      ...(archivedAt ? { archivedAt } : {}),
    };
  });
  return { version: randomUUID(), general: input.general.trim(), comments,
    ...(input.generalArchivedAt ? { generalArchivedAt: input.generalArchivedAt } : {}),
  };
}

function canonical(id, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      data.id !== id || !states.has(data.status) ||
      typeof data.organization !== 'string' || !data.organization.trim() ||
      typeof data.role !== 'string' || !data.role.trim()) {
    throw new CloudError(400, 'Invalid application record.');
  }
  const record = { ...data, revision: randomUUID(), files: {} };
  for (const [kind, file] of Object.entries(data.files || {})) {
    if (!/^(resume|cover|formletter|email|notes)$/.test(kind) || !file || typeof file.name !== 'string') continue;
    record.files[kind] = {
      label: file.label, name: file.name, usage: file.usage, ats_score: file.ats_score,
      url: '/api/applications/' + id + '/documents/' + kind,
    };
    if (kind === 'resume' && validAts(file.ats)) {
      record.files[kind].ats = { readiness: file.ats.readiness, parsing: file.ats.parsing };
    }
    if (file.review) record.files[kind].review = file.review;
  }
  record.archived = Boolean(data.archived);
  if (Object.hasOwn(data, 'fit') && !fitLevels.includes(data.fit)) {
    throw new CloudError(400, 'Invalid match rank.');
  }
  record.starred = Object.hasOwn(data, 'fit') ? data.fit === 'ideal' : Boolean(data.starred);
  if (Object.hasOwn(data, 'fit_reason')) {
    if (typeof data.fit_reason !== 'string' || data.fit_reason.length > 500) {
      throw new CloudError(400, 'Invalid match rationale.');
    }
    record.fit_reason = data.fit_reason.trim();
  }
  record.events = Array.isArray(data.events) ? data.events : [];
  record.fields = Array.isArray(data.fields) ? data.fields : [];
  if (!/^https?:\/\//i.test(record.url || '')) record.url = '';
  return record;
}

async function insert(db, id, record, replace = false) {
  const query = replace ? '?on_conflict=owner_id,source_id' : '';
  const preferences = 'return=representation' + (replace ? ',resolution=merge-duplicates' : '');
  const response = await db.request('/rest/v1/crm_applications' + query, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: preferences },
    body: JSON.stringify({ owner_id: db.owner, source_id: id, record }),
  });
  return (await responseJson(response))[0].record;
}

async function edit(db, id, old, record) {
  const updated = await responseJson(await db.request(tablePath(db.owner, id, old.revision), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ record }),
  }));
  if (!updated.length) throw new CloudError(409, 'This application changed. Refresh and try again.');
  return updated[0].record;
}

function activity(record, event) {
  if (!eventTypes.has(event.type) || !/^\d{4}-\d\d-\d\d$/.test(event.date || '') ||
      typeof event.summary !== 'string' || !event.summary.trim()) {
    throw new CloudError(400, 'Invalid application activity.');
  }
  const id = event.id || randomUUID();
  if (record.events.some(item => item.id === id)) return record;
  const entry = {
    id, event_type: event.type, event_date: event.date, summary: event.summary,
    next_action: event.next_action || '', deadline: event.deadline || null,
    source: /^https?:\/\//i.test(event.source || '') ? event.source : '',
  };
  const newer = record.events.some(item => item.event_date > entry.event_date &&
    !['receipt', 'update', 'note'].includes(item.event_type));
  const receiptAllowed = ['shortlisted', 'prepared', 'attempted'].includes(record.status);
  const status = !newer && (event.type !== 'receipt' || receiptAllowed) && stageFor[event.type];
  return {
    ...record, status: status || record.status,
    events: [entry, ...record.events].sort((a, b) => b.event_date.localeCompare(a.event_date)),
  };
}

async function document(request, db, id, kind, internal, existing) {
  const path = '/storage/v1/object/crm-documents/' + db.owner + '/' + id + '/' + kind;
  if (internal && request.method === 'PUT') {
    const contentType = request.headers.get('Content-Type')?.split(';')[0];
    const name = decodeURIComponent(request.headers.get('X-CRM-Filename') || kind).slice(0, 250);
    if (!['application/pdf', 'text/plain'].includes(contentType)) throw new CloudError(415, 'Unsupported document type.');
    if (Number(request.headers.get('Content-Length')) > documentLimit) throw new CloudError(413, 'Document is too large.');
    const body = await request.arrayBuffer();
    if (body.byteLength > documentLimit) throw new CloudError(413, 'Document is too large.');
    await responseJson(await db.request(path, { method: 'POST', headers: {
      'Content-Type': contentType, 'x-upsert': 'true',
    }, body }));
    return json({ url: '/api/applications/' + id + '/documents/' + kind, name });
  }
  if (request.method !== 'GET' || !existing?.files?.[kind]) throw new CloudError(404, 'Document not found.');
  const object = await db.request(path.replace('/object/', '/object/authenticated/'));
  if (!object.ok) throw new CloudError(404, 'Document not found.');
  const type = object.headers.get('Content-Type')?.split(';')[0] === 'application/pdf'
    ? 'application/pdf' : 'text/plain; charset=utf-8';
  return new Response(object.body, { headers: {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'",
    'Content-Disposition': "inline; filename*=UTF-8''" + encodeURIComponent(existing.files[kind].name),
  } });
}

export function cloudEnabled(env, account) {
  return (env.CRM_CLOUD_ACCOUNTS || '').split(',').includes(account);
}

export async function cloudRequest(request, env, account, relativePath, internal = false, portfolio = false) {
  try {
    const db = await client(env, account);
    const method = request.method;
    if (!relativePath && method === 'GET') {
      const applications = (await rows(db)).map(row => row.record);
      return json(portfolio ? applications : { applications, workspace: account === 'owner' ? 'owner' : 'caroline' });
    }
    if (!relativePath && method === 'POST' && !internal && account === 'candidate') {
      const id = randomUUID();
      const input = await request.json();
      return json(await insert(db, id, canonical(id, { ...input, id, status: input.status || 'shortlisted', files: {}, created_at: new Date().toISOString() })), 201);
    }
    const [, id, events, kind, reviewPath] = routes.exec(relativePath) || [];
    if (!id) throw new CloudError(404, 'Application not found.');
    if (internal && method === 'PUT' && !events && !reviewPath) {
      if (kind) return await document(request, db, id, kind, true);
      return json(await insert(db, id, canonical(id, await request.json()), true));
    }
    const existing = (await rows(db, id))[0]?.record;
    if (!existing) throw new CloudError(404, 'Application not found.');
    if (reviewPath) {
      const file = existing.files?.[kind];
      if (!file) throw new CloudError(404, 'Document not found.');
      if (method === 'GET') return json(file.review || { version: null, general: '', comments: [] });
      if (method !== 'POST') throw new CloudError(405, 'Method unavailable.');
      const raw = await request.text();
      if (new TextEncoder().encode(raw).length > 72_000) throw new CloudError(413, 'Document review is too large.');
      const input = JSON.parse(raw);
      if (input?.version !== (file.review?.version ?? null)) {
        throw new CloudError(409, 'Document review changed. Reopen it before saving.');
      }
      const review = documentReview(input);
      const record = canonical(id, { ...existing, files: { ...existing.files, [kind]: { ...file, review } } });
      return json(await edit(db, id, existing, record));
    }
    if (internal && kind && method === 'POST') {
      const { revision, ats, file } = await request.json();
      if (revision !== existing.revision) throw new CloudError(409, 'This application changed. Refresh and try again.');
      const previous = existing.files?.[kind];
      let metadata;
      if (file && !previous && typeof file.name === 'string' && file.name.trim()) {
        const object = await db.request('/storage/v1/object/authenticated/crm-documents/' + db.owner + '/' + id + '/' + kind, { method: 'HEAD' });
        if (!object.ok) throw new CloudError(404, 'Upload the document before linking it.');
        metadata = file;
      } else if (kind === 'resume' && previous && validAts(ats)) {
        metadata = { ...previous, ats };
      } else {
        throw new CloudError(400, 'Invalid document metadata.');
      }
      const record = canonical(id, { ...existing, files: { ...existing.files, [kind]: metadata } });
      return json((await edit(db, id, existing, record)).files[kind]);
    }
    if (kind) return await document(request, db, id, kind, internal, existing);
    if (method === 'GET' && !events) return json(existing);
    if (internal && method === 'DELETE' && !events) {
      const prefixes = Object.keys(existing.files).map(key => db.owner + '/' + id + '/' + key);
      if (prefixes.length) await responseJson(await db.request('/storage/v1/object/crm-documents', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes }),
      }));
      const result = await db.request(tablePath(db.owner, id), { method: 'DELETE' });
      if (!result.ok) throw new CloudError(502, 'Cloud storage request failed.');
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }
    if (method !== 'POST') throw new CloudError(405, 'Method unavailable.');
    const input = await request.json();
    if (input.revision && input.revision !== existing.revision) throw new CloudError(409, 'This application changed. Refresh and try again.');
    const editable = ['status', 'starred', 'fit', 'fit_reason', 'archived', 'submitted_at', 'notes', 'submitted_info',
      'organization', 'role', 'url', 'location', 'pay'];
    if (!events && typeof input.starred === 'boolean' && !Object.hasOwn(input, 'fit')) {
      if (input.starred) input.fit = 'ideal';
      else if (existing.starred) input.fit = 'unranked';
    }
    const update = events ? activity(existing, input) : {
      ...existing, ...Object.fromEntries(editable.filter(key => Object.hasOwn(input, key)).map(key => [key, input[key]])),
    };
    return json(await edit(db, id, existing, canonical(id, update)));
  } catch (error) {
    if (error instanceof CloudError) return json({ error: error.message }, error.status);
    if (error instanceof SyntaxError || error instanceof URIError) return json({ error: 'Invalid request.' }, 400);
    return json({ error: 'Cloud storage is unavailable.' }, 503);
  }
}
