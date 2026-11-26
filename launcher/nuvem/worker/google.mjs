import { createPublicKey, timingSafeEqual, verify } from 'node:crypto';

export function googleClientId(env) {
  return /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID || '') ? env.GOOGLE_CLIENT_ID : '';
}

export async function googleEmail(request, clientId) {
  const text = await request.text();
  if (text.length > 12_000) return null;
  const type = request.headers.get('Content-Type') || '';
  const form = type.startsWith('application/x-www-form-urlencoded') ? Object.fromEntries(new URLSearchParams(text))
    : type.startsWith('application/json') ? JSON.parse(text) : null;
  const cookie = request.headers.get('Cookie')?.split(/;\s*/).find(item => item.startsWith('g_csrf_token='))?.slice(13);
  if (!cookie || typeof form?.g_csrf_token !== 'string') return null;
  const csrf = Buffer.from(form.g_csrf_token);
  const csrfCookie = Buffer.from(cookie);
  if (csrf.length !== csrfCookie.length || !timingSafeEqual(csrf, csrfCookie)) return null;

  if (typeof form.credential !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(form.credential)) return null;
  const [header, payload, signature] = form.credential.split('.');
  const metadata = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
  if (metadata.alg !== 'RS256' || typeof metadata.kid !== 'string') return null;
  const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Google keys unavailable');
  const jwk = (await response.json()).keys.find(key => key.kid === metadata.kid && key.kty === 'RSA' && key.alg === 'RS256');
  if (!jwk || !verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(signature, 'base64url'))) return null;
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) || claims.aud !== clientId ||
      !Number.isFinite(claims.exp) || claims.exp <= Date.now() / 1000 || claims.email_verified !== true ||
      typeof claims.email !== 'string' || typeof claims.sub !== 'string' || !claims.sub) return null;
  return claims.email.toLowerCase();
}
