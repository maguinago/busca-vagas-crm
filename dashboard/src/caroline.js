const statuses = {
  shortlisted: 'Encontrada',
  prepared: 'Preparada',
  submitted: 'Enviada',
  action_required: 'Ação necessária',
  interview: 'Entrevista',
  offer: 'Oferta',
  rejected: 'Resposta negativa',
  closed: 'Encerrada',
}
const statusKeys = Object.fromEntries(Object.entries(statuses).map(([key, value]) => [value, key]))
const fields = {
  organization: 'empresa', role: 'vaga', url: 'link', location: 'local',
  pay: 'remuneracao', resumePath: 'cv', letterPath: 'carta', submitted_info: 'informacoes',
  notes: 'notas', starred: 'destaque', archived: 'arquivada',
}

export const carolineStatuses = Object.keys(statuses)

function document(path, label) {
  return { name: path.split(/[\\/]/).pop(), label, external: true, url: '/documento?arquivo=' + encodeURIComponent(path) }
}

function fromLegacy(record) {
  const converted = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, record[field]]))
  const files = {}
  if (record.cv) files.resume = document(record.cv, 'CV')
  if (record.carta) files.cover = document(record.carta, 'Cover letter')
  return {
    ...converted,
    url: /^https?:\/\//i.test(converted.url || '') ? converted.url : '',
    archived: Boolean(record.arquivada), starred: Boolean(record.destaque),
    id: record.id, revision: record.revisao, status: statusKeys[record.status] || 'shortlisted',
    files, fields: [], events: [],
  }
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

// Call only after the Worker has authorized the user and selected Caroline's relay.
export async function adaptCarolineRequest(request, relayFetch) {
  const path = new URL(request.url).pathname
  const base = '/api/applications'
  const id = /^\/api\/applications\/([\w-]+)$/.exec(path)?.[1]
  const list = request.method === 'GET' && path === base
  let options
  if (!list) {
    if (request.method !== 'POST' || (path !== base && !id)) return json({ error: 'The dashboard request failed.' }, 404)
    const data = await request.json().catch(() => null)
    if (!data || Array.isArray(data) || typeof data !== 'object' || (data.status && !Object.hasOwn(statuses, data.status))) {
      return json({ error: 'The dashboard request failed.' }, 400)
    }
    const body = Object.fromEntries(Object.entries(fields).filter(([key]) => Object.hasOwn(data, key))
      .map(([key, field]) => [field, data[key]]))
    if (data.status) body.status = statuses[data.status]
    if (id) {
      if (typeof data.revision !== 'string' || !data.revision) return json({ error: 'This application changed. Refresh and try again.' }, 409)
      body.id = id
      body.revisao = data.revision
    }
    options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  }
  const response = await relayFetch('/api/candidaturas', options)
  if (!response.ok) {
    const messages = { 401: 'Sign in again to continue.', 403: 'Access denied.', 409: 'This application changed. Refresh and try again.' }
    return json({ error: messages[response.status] || 'The dashboard request failed.' }, response.status)
  }
  const body = await response.json().catch(() => null)
  if (list && Array.isArray(body)) return json({ workspace: 'caroline', applications: body.map(fromLegacy) })
  if (!list && body && typeof body.id === 'string') return json(fromLegacy(body), response.status)
  return json({ error: 'The dashboard request failed.' }, 502)
}
