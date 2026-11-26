import { lstatSync, readFileSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';

const socket = '/egresso/crm.sock';
const origin = new URL(process.env.CRM_WORKER_ORIGIN);
const token = readFileSync('/run/secrets/crm_vm_token', 'utf8').trim();
const base = '/internal/vm/crm';
const recordPath = /^\/internal\/vm\/crm\/[\w-]{1,128}$/;
const documentPath = /^\/internal\/vm\/crm\/[\w-]{1,128}\/documents\/(?:resume|cover|formletter|email)$/;
const gmailMessages = /^\/internal\/vm\/crm\/[\w-]{1,128}\/gmail\/messages(?:\/[\w-]{1,128})?$/;
const gmailDrafts = /^\/internal\/vm\/crm\/[\w-]{1,128}\/gmail\/drafts$/;
const syntheticPath = /^\/internal\/vm\/crm\/vm-smoke-[0-9a-f-]{36}$/;
const maxDocumentBytes = 12 * 1024 * 1024;

if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/' || !token) throw new Error('Invalid CRM gateway configuration');

function fail(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: message }));
}

const service = createServer(async (req, res) => {
  const path = req.url || '';
  const listing = req.method === 'GET' && path === base;
  const record = req.method === 'PUT' && recordPath.test(path);
  const document = req.method === 'PUT' && documentPath.test(path);
  const mailRead = req.method === 'GET' && gmailMessages.test(path);
  const draft = req.method === 'POST' && gmailDrafts.test(path);
  // Regular records are archived with an upsert. Deletion is reserved for smoke-test cleanup.
  const cleanup = req.method === 'DELETE' && syntheticPath.test(path);
  if (!listing && !record && !document && !cleanup && !mailRead && !draft) return fail(res, 404, 'Operação indisponível.');
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  let body;
  if (record || document || draft) {
    const limit = document ? maxDocumentBytes : draft ? 48000 : 80_000;
    const contentType = req.headers['content-type']?.split(';', 1)[0];
    if ((record || draft) && contentType !== 'application/json' || document && !['application/pdf', 'text/plain'].includes(contentType)) {
      return fail(res, 415, 'Formato indisponível.');
    }
    if (document && (!req.headers['x-crm-filename'] || req.headers['x-crm-filename'].length > 512)) return fail(res, 400, 'Nome do documento inválido.');
    if (Number(req.headers['content-length']) > limit) return fail(res, 413, 'Arquivo acima do limite.');
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) return fail(res, 413, 'Arquivo acima do limite.');
        chunks.push(chunk);
      }
    } catch { return fail(res, 400, 'Não foi possível receber o conteúdo.'); }
    body = Buffer.concat(chunks);
    headers.set('Content-Type', contentType);
    if (document) headers.set('X-CRM-Filename', req.headers['x-crm-filename']);
  }
  try {
    const response = await fetch(origin.origin + path, { method: req.method, headers, body, redirect: 'error', signal: AbortSignal.timeout(25_000) });
    const reply = await response.text();
    res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(reply);
  } catch { fail(res, 502, 'Não foi possível acessar o CRM.'); }
});

if (lstatSync(socket, { throwIfNoEntry: false })?.isSocket()) unlinkSync(socket);
process.umask(0o077);
service.listen(socket, () => console.log('Gateway de gravação do CRM disponível.'));
