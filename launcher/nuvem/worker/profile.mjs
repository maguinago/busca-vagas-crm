import { randomUUID } from 'node:crypto';
import { client, profileSourceId } from './supabase.mjs';
import { searchSites } from '../../../dashboard/src/searchSites.js';

const limits = {
  targetRoles: 2200, preferredLevels: 500, starCriteria: 2400, workLocations: 1600,
  compensation: 2400, employmentTypes: 1600, availability: 1600, nationality: 1200,
  workAuthorization: 2200, identity: 2200, education: 5000, languages: 1800,
  screeningAnswers: 18000, masterNotes: 50000, careerEvidence: 60000, reviewQueue: 50000,
};
const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const siteIds = new Set(searchSites.map(([id]) => id));

function validField(key, value) {
  if (key === 'searchSites') return Array.isArray(value) && value.length <= siteIds.size &&
    new Set(value).size === value.length && value.every(site => siteIds.has(site));
  return Object.hasOwn(limits, key) && typeof value === 'string' && value.length <= limits[key];
}

export async function profileRequest(request, env, account, internal = false) {
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method unavailable.' }, 405);
  if (request.method === 'POST' && ((!internal && request.headers.get('Origin') !== new URL(request.url).origin) ||
    !request.headers.get('Content-Type')?.startsWith('application/json'))) {
    return json({ error: 'Invalid profile request.' }, 403);
  }
  try {
    const db = await client(env, account);
    const path = '/rest/v1/crm_applications?' + new URLSearchParams({
      select: 'record', owner_id: 'eq.' + db.owner, source_id: 'eq.' + profileSourceId, is_demo: 'eq.false',
    });
    if (request.method === 'GET') {
      const result = await db.request(path);
      if (!result.ok) throw new Error();
      return json((await result.json())[0]?.record || { revision: null, record: {} });
    }
    if (Number(request.headers.get('Content-Length')) > 240000) {
      return json({ error: 'Profile exceeds the size limit.' }, 413);
    }
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 240000) return json({ error: 'Profile exceeds the size limit.' }, 413);
    const { revision, record } = JSON.parse(raw);
    if (!(revision === null || (typeof revision === 'string' && /^[0-9a-f-]{36}$/i.test(revision))) ||
      typeof record !== 'object' || !record || Array.isArray(record) ||
      Object.entries(record).some(([key, value]) => !validField(key, value))) {
      return json({ error: 'Invalid profile fields.' }, 400);
    }
    const data = { record, revision: randomUUID() };
    const result = await db.request(revision === null ? '/rest/v1/crm_applications?select=record'
      : path + '&record->>revision=eq.' + revision, {
      method: revision === null ? 'POST' : 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(revision === null ? { owner_id: db.owner, source_id: profileSourceId, record: data } : { record: data }),
    });
    if (result.status === 409) return json({ error: 'The profile changed. Reload before saving.' }, 409);
    if (!result.ok) throw new Error();
    const [saved] = await result.json();
    return saved ? json(saved.record) : json({ error: 'The profile changed. Reload before saving.' }, 409);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: 'Invalid profile request.' }, 400);
    return json({ error: 'The private profile is unavailable.' }, 503);
  }
}
