import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { CrmRelay } from '../../launcher/nuvem/worker/index.mjs'
import { cloudEnabled, cloudRequest } from '../../launcher/nuvem/worker/supabase.mjs'

export { CrmRelay }

const privateApi = '/private/api/applications'
const documentPath = /^\/private\/api\/applications\/[\w-]+\/documents\/[a-z]+$/
const editPath = /^\/private\/api\/applications\/[\w-]+(?:\/events)?$/
const cookieName = '__Host-tracker-session'
const sessionSeconds = 8 * 60 * 60

function equal(value, expected) {
  const left = Buffer.from(value)
  const right = Buffer.from(expected)
  return left.length === right.length && timingSafeEqual(left, right)
}

function reply(status, error) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
}

function signature(value, env) {
  return createHmac('sha256', env.CRM_SESSION_SECRET)
    .update(env.CRM_ORIGIN + '|' + env.CRM_EMAIL + '|' + value).digest('base64url')
}

function ownerAuthenticated(request, env) {
  if (!env.CRM_SESSION_SECRET || !env.CRM_EMAIL) return false
  const cookie = (request.headers.get('Cookie') || '').split(/;\s*/)
    .find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || ''
  const match = /^(\d{10})\.([a-zA-Z0-9_-]{22})\.([a-zA-Z0-9_-]{43})$/.exec(cookie)
  return Boolean(match && Number(match[1]) > Date.now() / 1000 &&
    equal(match[3], signature(match[1] + '.' + match[2], env)))
}

function redirect(location, cookie) {
  const headers = { Location: location, 'Cache-Control': 'no-store' }
  if (cookie) headers['Set-Cookie'] = cookie
  return new Response(null, { status: 303, headers })
}

function sessionCookie(value, lifetime) {
  return `${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${lifetime}`
}

function loginPage(status = 200, error = '') {
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>Owner sign-in · Job Search</title>
  <style>
  body{margin:0;font:16px/1.5 system-ui;color:#15283d;background:#f4f7fa;display:grid;min-height:100svh;place-items:center}
  main{box-sizing:border-box;width:min(92%,27rem);padding:2rem;border:1px solid #dce3eb;background:white;border-radius:1rem}
  h1{margin:0;font-size:1.55rem}p{color:#53647a}label{display:block;margin-top:1rem;font-weight:600}
  input,button,.visitor{box-sizing:border-box;width:100%;padding:.64rem;font:inherit;border-radius:.4rem}
  input{margin-top:.3rem;border:1px solid #8b99a8}button{margin:1.2rem 0;border:0;background:#155a9e;color:white;cursor:pointer}
  .visitor{display:block;border:1px solid #8b99a8;color:#155a9e;text-align:center;text-decoration:none}
  .visitor:hover{background:#edf4fb}.visitor:focus-visible{outline:2px solid #155a9e;outline-offset:2px}
  .error{color:#9f1d27}
  </style></head><body><main><h1>Owner sign-in</h1><p>Sign in to open your private application tracker.</p>
  ${error ? `<p class="error" role="alert">${error}</p>` : ''}
  <form action="/private/session" method="post">
    <label>Email<input type="email" name="email" required maxlength="254" autocomplete="username"></label>
    <label>Password<input type="password" name="password" required maxlength="256" autocomplete="current-password"></label>
    <button type="submit">Sign in</button>
  </form><a class="visitor" href="/?workspace=demo">Continue as visitor</a>
  <p>Explore sample applications, documents, and recruiter updates.</p></main></body></html>`
  return new Response(page, { status, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  } })
}

async function login(request, env, origin) {
  if (!env.CRM_PASSWORD || !env.CRM_SESSION_SECRET || !env.CRM_EMAIL) return loginPage(503, 'Owner sign-in is unavailable.')
  if (request.headers.get('Origin') !== origin) return reply(403, 'Invalid request origin.')
  const { success } = await env.LOGIN_RATE.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' })
  if (!success) return loginPage(429, 'Too many sign-in attempts. Try again in a minute.')
  if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type') || '') ||
      Number(request.headers.get('Content-Length')) > 4096) return reply(400, 'Invalid sign-in form.')
  const body = await request.text()
  if (body.length > 4096) return reply(400, 'Invalid sign-in form.')
  const form = new URLSearchParams(body)
  const emailOk = equal((form.get('email') || '').trim().toLowerCase(), env.CRM_EMAIL.toLowerCase())
  const passwordOk = equal(form.get('password') || '', env.CRM_PASSWORD)
  if (!emailOk || !passwordOk) return loginPage(401, 'The email or password is incorrect.')
  const value = Math.floor(Date.now() / 1000 + sessionSeconds) + '.' + randomBytes(16).toString('base64url')
  return redirect('/?workspace=private', sessionCookie(value + '.' + signature(value, env), sessionSeconds))
}

function relayAuthenticated(request, env) {
  const protocols = request.headers.get('Sec-WebSocket-Protocol')?.split(/,\s*/)
  return Boolean(request.method === 'GET' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket' &&
    env.RELAY_TOKEN && protocols?.length === 2 && protocols[0] === 'crm-relay' && equal(protocols[1], env.RELAY_TOKEN))
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const trustedOrigin = Boolean(env.CRM_ORIGIN && url.origin === env.CRM_ORIGIN)
    const authenticated = trustedOrigin && ownerAuthenticated(request, env)
    if (url.pathname === '/api/demo/applications' && request.method === 'GET') {
      if (!trustedOrigin || !env.CRM_SUPABASE_URL || !env.CRM_SUPABASE_KEY) return reply(503, 'Demo data is unavailable.')
      try {
        const endpoint = env.CRM_SUPABASE_URL + '/rest/v1/crm_applications?is_demo=eq.true&select=record&order=source_id'
        const source = await fetch(endpoint, { headers: { apikey: env.CRM_SUPABASE_KEY } })
        if (!source.ok) return reply(503, 'Demo data is unavailable.')
        return Response.json((await source.json()).map(row => row.record))
      } catch {
        return reply(503, 'Demo data is unavailable.')
      }
    }
    if (trustedOrigin && url.pathname === '/' && ['GET', 'HEAD'].includes(request.method)) {
      const destination = url.searchParams.get('workspace') === 'private' ? '/login' : '/demo'
      return redirect('https://labuta.pages.dev' + destination)
    }
    if (url.pathname === '/' && request.method === 'GET') {
      const workspace = url.searchParams.get('workspace')
      const wantsPrivate = workspace === 'private'
      if (authenticated && !wantsPrivate && workspace !== 'demo') return redirect('/?workspace=private')
      if (!authenticated && wantsPrivate) return redirect('/')
      if (authenticated) {
        const asset = await env.ASSETS.fetch(request)
        const headers = new Headers(asset.headers)
        headers.set('Cache-Control', 'no-store')
        return new Response(asset.body, { status: asset.status, headers })
      }
    }
    if (url.pathname !== '/__bridge' && !url.pathname.startsWith('/private/')) return env.ASSETS.fetch(request)
    if (!trustedOrigin) return reply(404, 'Page unavailable.')
    if (url.pathname === '/__bridge') {
      if (!relayAuthenticated(request, env)) return reply(403, 'Access denied.')
      return env.CRM_RELAY.getByName('portfolio').fetch(request)
    }
    if (url.pathname === '/private/enter' && request.method === 'GET') {
      return authenticated ? redirect('/?workspace=private') : loginPage()
    }
    if (url.pathname === '/private/session' && request.method === 'POST') return login(request, env, url.origin)
    if (url.pathname === '/private/logout' && request.method === 'POST') {
      return request.headers.get('Origin') === url.origin
        ? redirect('/', sessionCookie('', 0)) : reply(403, 'Invalid request origin.')
    }
    if (!authenticated) return reply(401, 'Sign in as the owner to view the private workspace.')

    const read = request.method === 'GET' && (url.pathname === privateApi || documentPath.test(url.pathname))
    const change = request.method === 'POST' && editPath.test(url.pathname)
    if (!read && !change) return reply(404, 'Page unavailable.')
    if (change && request.headers.get('Origin') !== url.origin) return reply(403, 'Invalid request origin.')
    if (change && !/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) return reply(415, 'Send JSON.')
    if (change && Number(request.headers.get('Content-Length')) > 80_000) return reply(413, 'Request is too large.')
    if (cloudEnabled(env, 'owner')) {
      return cloudRequest(request, env, 'owner', url.pathname.slice(privateApi.length), false, true)
    }
    const body = change ? await request.text() : undefined
    if (body && Buffer.byteLength(body) > 80_000) return reply(413, 'Request is too large.')
    url.pathname = url.pathname.slice('/private'.length)
    url.search = ''
    const response = await env.CRM_RELAY.getByName('portfolio').fetch(new Request(url.href, {
      method: request.method, headers: change ? { 'Content-Type': 'application/json' } : undefined, body,
    }))
    return response.status >= 500 ? reply(response.status, 'The private tracker is temporarily unavailable.') : response
  },
}
