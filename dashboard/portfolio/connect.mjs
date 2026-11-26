const site = new URL(process.env.CRM_PORTFOLIO_ORIGIN)
if (site.protocol !== 'https:' || !site.hostname.endsWith('.workers.dev') ||
    site.username || site.password || site.pathname !== '/' || site.search || site.hash) {
  throw new Error('CRM_PORTFOLIO_ORIGIN must be the HTTPS origin of the Worker.')
}
const token = process.env.CRM_RELAY_TOKEN
if (!/^[a-f0-9]{64}$/.test(token || '')) throw new Error('Invalid relay secret.')
const bridgePath = process.env.CRM_PORTFOLIO_BRIDGE_PATH || '/__bridge'
if (!['/__bridge', '/__bridge/owner'].includes(bridgePath)) throw new Error('Invalid relay endpoint.')
const endpoint = new URL(bridgePath, site)
endpoint.protocol = 'wss:'
const api = '/api/applications'
const local = 'http://127.0.0.1:8765'
const limit = 12 * 1024 * 1024
const responseHeaders = ['content-type', 'content-disposition', 'content-security-policy', 'referrer-policy', 'x-content-type-options']

async function forward({ id, path, method, body }) {
  const read = method === 'GET' && (path === api || /^\/api\/applications\/[\w-]+\/documents\/[a-z]+$/.test(path))
  const change = method === 'POST' && /^\/api\/applications\/[\w-]+(?:\/events)?$/.test(path)
  if (!read && !change) throw new Error('Invalid route.')
  if (change && (typeof body !== 'string' || Buffer.byteLength(body) > 80_000)) throw new Error('Invalid body.')
  const res = await fetch(local + path, {
    method,
    body: change ? body : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
    headers: change ? { 'Content-Type': 'application/json', Origin: local } : {},
  })
  if (Number(res.headers.get('Content-Length')) > limit) {
    await res.body?.cancel()
    throw new Error('Response too large.')
  }
  const chunks = []
  let size = 0
  if (res.body) {
    for await (const chunk of res.body) {
      size += chunk.length
      if (size > limit) throw new Error('Response too large.')
      chunks.push(chunk)
    }
  }
  return {
    id, status: res.status, body: Buffer.concat(chunks).toString('base64'),
    headers: Object.fromEntries(responseHeaders.flatMap(name => res.headers.has(name) ? [[name, res.headers.get(name)]] : [])),
  }
}

let retry = 1000
function connect() {
  const socket = new WebSocket(endpoint, ['crm-relay', token])
  socket.addEventListener('open', () => {
    retry = 1000
    console.log('Private tracker relay connected.')
  })
  socket.addEventListener('close', () => {
    setTimeout(connect, retry)
    retry = Math.min(30_000, retry * 2)
  })
  socket.addEventListener('error', () => socket.close())
  socket.addEventListener('message', async event => {
    let request
    try { request = JSON.parse(event.data) } catch { return }
    if (typeof request?.id !== 'string') return
    let response
    try {
      response = await forward(request)
    } catch {
      response = { id: request.id, status: 502, headers: {}, body: '' }
    }
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(response))
  })
}

connect()
