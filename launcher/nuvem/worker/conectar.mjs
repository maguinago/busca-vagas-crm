import { readFileSync } from 'node:fs';
import http from 'node:http';

const origin = new URL(process.env.BUSCA_VAGAS_CRM_URL);
const socketPath = process.env.BUSCA_VAGAS_CRM_SOCKET;
if (!socketPath) throw new Error('Configure o socket do painel.');
const token = readFileSync('/run/secrets/crm_origin_token', 'utf8').trim();
const endpoint = new URL('/__bridge', origin);
endpoint.protocol = 'wss:';
const limit = 12 * 1024 * 1024;
const paths = new Set(['/', '/interface.js', '/api/candidaturas', '/documento']);
const responseHeaders = ['content-type', 'content-security-policy', 'referrer-policy', 'x-content-type-options'];

function requestCrm({ id, method, path, body }) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) throw new Error('Invalid path');
  const { pathname } = new URL(path, 'http://crm:8765');
  if (!paths.has(pathname) || (method !== 'GET' && !(method === 'POST' && pathname === '/api/candidaturas'))) {
    throw new Error('Invalid route');
  }
  const headers = { Host: origin.host, 'X-CRM-Origin-Token': token };
  if (method === 'POST') {
    if (typeof body !== 'string' || body.length > 40_000) throw new Error('Invalid body');
    headers.Origin = origin.origin;
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(body);
  }
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, method, path, headers }, res => {
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > limit) return res.destroy(new Error('Response too large'));
        chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => {
        const headers = Object.fromEntries(responseHeaders.flatMap(name => res.headers[name] ? [[name, res.headers[name]]] : []));
        resolve({ id, status: res.statusCode, headers, body: Buffer.concat(chunks).toString('base64') });
      });
    });
    req.setTimeout(12_000, () => req.destroy(new Error('Timeout')));
    req.on('error', reject);
    req.end(method === 'POST' ? body : undefined);
  });
}

let retry = 1000;
function connect() {
  const socket = new WebSocket(endpoint, ['crm-relay', token]);
  socket.addEventListener('open', () => {
    retry = 1000;
    console.log('Conector do CRM conectado.');
  });
  socket.addEventListener('close', () => {
    setTimeout(connect, retry);
    retry = Math.min(30_000, retry * 2);
  });
  socket.addEventListener('error', () => socket.close());
  socket.addEventListener('message', async event => {
    let request;
    try { request = JSON.parse(event.data); } catch { return; }
    if (typeof request?.id !== 'string') return;
    let reply;
    try {
      reply = await requestCrm(request);
    } catch {
      reply = { id: request.id, status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' }, body: Buffer.from('Não foi possível abrir o conteúdo.').toString('base64') };
    }
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(reply));
  });
}

connect();
