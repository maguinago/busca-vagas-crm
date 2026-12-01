import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { googleClientId, googleEmail } from './google.mjs';
import { adaptCarolineRequest } from '../../../dashboard/src/caroline.js';
import { cloudEnabled, cloudRequest } from './supabase.mjs';
import { profileRequest } from './profile.mjs';
import { agentGmail, gmailPage, labelGmailEvent, ownerGmail } from './gmail.mjs';
import { localeFor, languageCookie, cookieValue, pageTheme, pageThemeStyles } from './locale.mjs';

const readPaths = new Set(['/', '/interface.js', '/api/candidaturas', '/documento']);
const sessionSeconds = 8 * 60 * 60;
const cookieName = '__Host-crm_session';
const ownerDocuments = /^\/api\/applications\/[\w-]+\/documents\/[a-z]+$/;
const ownerEdits = /^\/api\/applications\/[\w-]+(?:\/events)?$/;

function equal(value, expected) {
  const left = Buffer.from(value);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function message(status, body, headers = {}) {
  return new Response(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

async function serveAssets(request, env, isDemo = false) {
  const url = new URL(request.url);
  if (isDemo || url.pathname === '/settings/profile') url.pathname = '/';
  const asset = await env.ASSETS.fetch(new Request(url, request));
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('Referrer-Policy', 'same-origin');
  headers.set('X-Frame-Options', 'DENY');
  return new Response(asset.body, { status: asset.status, headers });
}

function signature(value, env) {
  return createHmac('sha256', env.CRM_SESSION_SECRET || env.CRM_PASSWORD)
    .update(`crm-session:${env.CRM_ORIGIN}:${value}`).digest('base64url');
}

function sessionCookie(env, account, sameSite = 'Lax') {
  const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
  const value = `${account}.${expires}.${randomBytes(16).toString('base64url')}`;
  return `${cookieName}=${value}.${signature(value, env)}; Path=/; Max-Age=${sessionSeconds}; Secure; HttpOnly; SameSite=${sameSite}`;
}

function accountForEmail(email, env) {
  if (email && email === env.CRM_EMAIL?.toLowerCase()) return 'candidate';
  if (email && email === env.CRM_OWNER_EMAIL?.toLowerCase()) return 'owner';
  return null;
}

function signedInAccount(request, env) {
  if (!env.CRM_SESSION_SECRET && !env.CRM_PASSWORD) return null;
  const cookie = request.headers.get('Cookie')?.split(/;\s*/).find(value => value.startsWith(cookieName + '='));
  const match = cookie?.slice(cookieName.length + 1).match(/^((candidate|owner)\.(\d{10})\.[A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/);
  return match && Number(match[3]) > Date.now() / 1000 && equal(match[4], signature(match[1], env)) ? match[2] : null;
}

function loginPage(request, failure = '', clientId = '', origin = '') {
  const lang = localeFor(request);
  const en = lang === 'en';
  const copy = en
    ? { title: 'Sign in', email: 'Email', password: 'CRM password', demo: 'Continue as visitor', google: 'Could not sign in with this Google account.', invalid: 'The email or password is incorrect.' }
    : { title: 'Entrar', email: 'E-mail', password: 'Senha do painel', demo: 'Continuar como visitante', google: 'Não foi possível entrar com esta conta Google.', invalid: 'E-mail ou senha incorretos.' };
  const error = copy[failure] || '';
  const google = clientId ? `<script src="https://accounts.google.com/gsi/client" async></script>
<div id="g_id_onload" data-client_id="${clientId}" data-login_uri="${origin}/auth/google" data-ux_mode="redirect" data-auto_prompt="false"></div>
<div class="g_id_signin" data-type="standard" data-text="signin_with" data-locale="${lang}"></div>` : '';
  return message(200, `<!doctype html><html lang="${lang}" data-theme="${pageTheme(request)}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Labuta</title><link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2">
<style>
  :root{font:16px/1.45 system-ui,sans-serif;background:#f0f4f3;color:#132630;color-scheme:light}
  body{margin:0;padding:24px;min-height:100vh;min-height:100svh;display:grid;place-items:center;box-sizing:border-box}
  main{box-sizing:border-box;width:min(100%,400px);padding:28px;background:white;border:1px solid #cbd8d4;border-radius:12px}
  h1{font-size:1.75rem;margin:0 0 20px}form,label{display:grid;gap:6px}form{gap:14px}
  input,button{box-sizing:border-box;width:100%;padding:10px;border:1px solid #b8c9c5;border-radius:6px;font:inherit}
  button{color:white;background:#155a50;border-color:#155a50;cursor:pointer}p{margin:0 0 16px;color:#982a27}.g_id_signin{margin-bottom:18px}
  .visitor{display:block;margin-top:14px;padding:10px;border:1px solid #b8c9c5;border-radius:6px;text-align:center;color:#155a50;text-decoration:none}
  nav{display:flex;justify-content:flex-end;gap:14px;margin-bottom:18px;font-size:.875rem}nav a{color:#155a50}
  ${pageThemeStyles}
</style>
<main><nav aria-label="${en ? 'Language' : 'Idioma'}"><a href="/login?lang=en" lang="en"${en ? ' aria-current="true"' : ''}>English</a><a href="/login?lang=pt-BR" lang="pt-BR"${en ? '' : ' aria-current="true"'}>Português</a></nav>
<h1>Labuta</h1>${error ? `<p role="alert">${error}</p>` : ''}${google}
<form method="post" action="/login">
  <label>${copy.email}<input name="email" type="email" autocomplete="username" required maxlength="254"></label>
  <label>${copy.password}<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label>
  <button type="submit">${copy.title}</button>
</form><a class="visitor" href="/demo">${copy.demo}</a></main></html>`, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline' https://accounts.google.com/gsi/style; script-src https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; connect-src https://accounts.google.com/gsi/; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'Set-Cookie': languageCookie(lang),
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.origin !== env.CRM_ORIGIN) return message(404, 'Página indisponível.');
    const internal = /^\/internal\/(vm|owner)\/crm(?=\/|$)/.exec(url.pathname);
    if (internal) {
      const owner = internal[1] === 'owner';
      const token = owner ? env.CRM_OWNER_RELAY_TOKEN : env.RELAY_TOKEN;
      if (!token || !equal(request.headers.get('Authorization') || '', 'Bearer ' + token)) {
        return message(403, 'Acesso restrito.');
      }
      if (!['GET', 'PUT', 'POST', 'DELETE'].includes(request.method)) return message(405, 'Método indisponível.');
      if (!url.pathname.includes('/documents/') && Number(request.headers.get('Content-Length')) > 2_000_000) {
        return message(413, 'Dados acima do tamanho permitido.');
      }
      const account = owner ? 'owner' : 'candidate';
      const path = url.pathname.slice(internal[0].length);
      if (owner && path === '/gmail') return ownerGmail(request, env);
      if (path === '/profile') return profileRequest(request, env, account, true);
      if (/^\/[\w-]+\/gmail(?:\/|$)/.test(path)) return agentGmail(request, env, account, path);
      if (request.method === 'POST' && /^\/[\w-]+\/events$/.test(path)) {
        const eventRequest = request.clone();
        const response = await cloudRequest(request, env, account, path, true);
        if (response.ok) {
          try {
            await labelGmailEvent(env, account, await eventRequest.json());
          } catch {
            console.warn('Could not apply the Job search label to a linked Gmail activity.');
          }
        }
        return response;
      }
      return cloudRequest(request, env, account, path, true);
    }
    const googleId = googleClientId(env);
    if (url.pathname === '/__bridge' || url.pathname === '/__bridge/owner') {
      if (!env.CRM_RELAY) return message(404, 'Página indisponível.');
      const owner = url.pathname === '/__bridge/owner';
      const relayToken = owner ? env.CRM_OWNER_RELAY_TOKEN : env.RELAY_TOKEN;
      const protocols = request.headers.get('Sec-WebSocket-Protocol')?.split(/,\s*/);
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket' || !relayToken ||
          protocols?.length !== 2 || protocols[0] !== 'crm-relay' || !equal(protocols[1], relayToken)) {
        return message(403, 'Acesso restrito.');
      }
      return env.CRM_RELAY.getByName(owner ? 'owner' : 'zapson').fetch(request);
    }

    if (url.pathname === '/auth/google' && request.method === 'POST') {
      if (!googleId || (!env.CRM_SESSION_SECRET && !env.CRM_PASSWORD)) return message(404, 'Página indisponível.');
      let email;
      try { email = await googleEmail(request, googleId); } catch { /* The password form remains available. */ }
      const account = accountForEmail(email, env);
      if (!account) {
        return loginPage(request, 'google', googleId, url.origin);
      }
      return message(303, null, { Location: '/', 'Set-Cookie': sessionCookie(env, account, 'Lax') });
    }
    if (['/login', '/entrar'].includes(url.pathname) && request.method === 'POST') {
      if (request.headers.get('Origin') !== url.origin) return message(403, 'Origem inválida.');
      if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return message(415, 'Formato inválido.');
      const body = await request.text();
      if (body.length > 4096) return message(413, 'Dados acima do tamanho permitido.');
      const form = new URLSearchParams(body);
      const account = accountForEmail(form.get('email')?.trim().toLowerCase(), env);
      const password = account === 'candidate' ? env.CRM_PASSWORD : account === 'owner' ? env.CRM_OWNER_PASSWORD : null;
      if (!password || (!env.CRM_SESSION_SECRET && !env.CRM_PASSWORD) ||
          !equal(form.get('password') || '', password)) return loginPage(request, 'invalid', googleId, url.origin);
      return message(303, null, {
        Location: '/',
        'Set-Cookie': sessionCookie(env, account),
      });
    }
    const account = signedInAccount(request, env);
    if (request.method === 'GET' && url.pathname === '/entrar') return message(308, null, { Location: '/login' + url.search });
    if (request.method === 'GET' && url.pathname === '/login') {
      return account ? message(303, null, { Location: '/' }) : loginPage(request, '', googleId, url.origin);
    }
    if (request.method === 'GET' && url.pathname === '/api/demo/applications') {
      if (!env.CRM_SUPABASE_URL || !env.CRM_SUPABASE_KEY) return message(503, 'Demonstração indisponível.');
      try {
        const demoUrl = env.CRM_SUPABASE_URL + '/rest/v1/crm_applications?is_demo=eq.true&select=record&order=source_id';
        const result = await fetch(demoUrl, { headers: { apikey: env.CRM_SUPABASE_KEY } });
        if (!result.ok) return message(503, 'Demonstração indisponível.');
        return Response.json((await result.json()).map(item => item.record), { headers: { 'Cache-Control': 'no-store' } });
      } catch {
        return message(503, 'Demonstração indisponível.');
      }
    }
    if (env.ASSETS && request.method === 'GET' && (url.pathname === '/demo' || url.pathname === '/favicon.svg' || url.pathname.startsWith('/assets/'))) {
      return serveAssets(request, env, url.pathname === '/demo');
    }
    if (!account && request.method === 'GET' && url.pathname === '/') {
      return message(303, null, { Location: '/login' });
    }
    if (!account && request.method === 'GET' && ['/settings/gmail', '/auth/gmail/callback'].includes(url.pathname)) {
      return message(303, null, { Location: '/login' });
    }
    if (!account) {
      return message(401, 'Entre com o e-mail e a senha do painel.');
    }
    if (url.pathname === '/auth/logout' && request.method === 'POST' && request.headers.get('Origin') === url.origin) {
      return message(303, null, { Location: '/login', 'Set-Cookie': `${cookieName}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax` });
    }
    if (url.pathname === '/settings/gmail' || url.pathname === '/auth/gmail/callback') {
      return gmailPage(request, env, account, cookieValue(request, cookieName));
    }
    if (url.pathname === '/api/profile') return profileRequest(request, env, account);
    const relatedMail = /^\/api\/applications\/([\w-]{1,128})\/related-emails$/.exec(url.pathname);
    if (relatedMail && request.method === 'GET') {
      return agentGmail(request, env, account, `/${relatedMail[1]}/gmail/messages`);
    }
    if (env.ASSETS && request.method === 'GET' && ['/', '/settings/profile'].includes(url.pathname)) {
      return serveAssets(request, env);
    }
    const owner = account === 'owner';
    const applicationsPath = /^\/api\/applications(?=\/|$)/.exec(url.pathname);
    if (applicationsPath && cloudEnabled(env, account)) {
      if (!['GET', 'POST'].includes(request.method)) return message(405, 'Método indisponível.');
      if (request.method === 'POST') {
        if (request.headers.get('Origin') !== url.origin) return message(403, 'Origem inválida.');
        if (!request.headers.get('Content-Type')?.startsWith('application/json')) return message(415, 'Envie dados JSON.');
        if (Number(request.headers.get('Content-Length')) > 80_000) return message(413, 'Dados acima do tamanho permitido.');
      }
      return cloudRequest(request, env, account, url.pathname.slice(applicationsPath[0].length));
    }
    if (!env.CRM_RELAY) return message(404, 'Página indisponível.');
    const relay = env.CRM_RELAY.getByName(owner ? 'owner' : 'zapson');
    const candidateApi = !owner && /^\/api\/applications(?:\/[\w-]+)?$/.test(url.pathname);
    const read = request.method === 'GET' && (owner
      ? url.pathname === '/api/applications' || ownerDocuments.test(url.pathname)
      : candidateApi || readPaths.has(url.pathname));
    const edit = request.method === 'POST' && (owner ? ownerEdits.test(url.pathname) : candidateApi || url.pathname === '/api/candidaturas');
    if (!read && !edit) return message(404, 'Página indisponível.');
    if (edit && request.headers.get('Origin') !== url.origin) return message(403, 'Origem inválida.');
    if (edit && !/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) {
      return message(415, 'Envie dados JSON.');
    }
    const headers = edit ? { 'Content-Type': 'application/json' } : {};
    const body = edit ? await request.text() : undefined;
    if (body && Buffer.byteLength(body) > (owner ? 80_000 : 40_000)) return message(413, 'Dados acima do tamanho permitido.');
    const forwarded = new Request(url.href, { method: request.method, headers, body });
    if (candidateApi) return adaptCarolineRequest(forwarded, (path, options) => relay.fetch(new Request(new URL(path, url.origin), options)));
    return relay.fetch(forwarded);
  },
};

export class CrmRelay {
  constructor(state) {
    this.state = state;
    this.pending = new Map();
  }

  async fetch(request) {
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      for (const socket of this.state.getWebSockets()) socket.close(1000, 'Replaced');
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0], headers: { 'Sec-WebSocket-Protocol': 'crm-relay' } });
    }

    const socket = this.state.getWebSockets().find(item => item.readyState === WebSocket.OPEN);
    if (!socket || this.pending.size >= 10) return message(503, 'O painel está temporariamente indisponível.');
    const body = request.method === 'POST' ? await request.text() : '';
    const url = new URL(request.url);
    const id = crypto.randomUUID();
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(message(504, 'O painel não respondeu a tempo.'));
      }, 15_000);
      this.pending.set(id, { socket, timer, resolve });
      try {
        socket.send(JSON.stringify({ id, method: request.method, path: url.pathname + url.search, body }));
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve(message(503, 'O painel está temporariamente indisponível.'));
      }
    });
  }

  webSocketMessage(socket, data) {
    let reply;
    try { reply = JSON.parse(data); } catch { return; }
    const pending = this.pending.get(reply?.id);
    if (!pending || pending.socket !== socket) return;
    clearTimeout(pending.timer);
    this.pending.delete(reply.id);
    try {
      const decoded = Buffer.from(reply.body || '', 'base64');
      pending.resolve(message(reply.status, decoded, reply.headers));
    } catch {
      pending.resolve(message(502, 'Resposta inválida do painel.'));
    }
  }

  webSocketClose(socket) {
    for (const [id, pending] of this.pending) {
      if (pending.socket !== socket) continue;
      clearTimeout(pending.timer);
      this.pending.delete(id);
      pending.resolve(message(503, 'O painel está temporariamente indisponível.'));
    }
  }

  webSocketError(socket) {
    this.webSocketClose(socket);
  }
}
