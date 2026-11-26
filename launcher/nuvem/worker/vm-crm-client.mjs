import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import http from 'node:http';

const base = '/internal/vm/crm';
const socketPath = process.env.CRM_VM_SOCKET || '/egresso/crm.sock';
const idPattern = /^[\w-]{1,128}$/;
const kinds = new Set(['resume', 'cover', 'formletter', 'email']);
const [action, first, second, third] = process.argv.slice(2);

function request(method, path, body, options = {}) {
  const headers = body === undefined ? {} : { 'Content-Length': Buffer.byteLength(body), ...options };
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, method, path, headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error(`CRM retornou HTTP ${res.statusCode}.`));
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')); }
        catch { reject(new Error('O CRM retornou uma resposta inválida.')); }
      });
    });
    req.on('error', reject);
    req.setTimeout(30_000, () => req.destroy(new Error('O CRM demorou demais para responder.')));
    req.end(body);
  });
}

async function documentFile(input) {
  const root = await realpath('/projeto/Resultados');
  const target = await realpath(resolve(root, input));
  const inside = relative(root, target);
  const info = await stat(target);
  if (!inside || inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside) || !info.isFile() || info.size > 12 * 1024 * 1024) {
    throw new Error('Escolha um arquivo de Resultados com até 12 MiB.');
  }
  const contentType = { '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/plain' }[extname(target).toLowerCase()];
  if (!contentType) throw new Error('O CRM aceita documentos PDF e de texto.');
  return { target, contentType };
}

async function run() {
  if (action === 'listar' && !first) return request('GET', base);
  if (action === 'emails' && idPattern.test(first || '') && !second) return request('GET', `${base}/${first}/gmail/messages`);
  if (action === 'mensagem' && idPattern.test(first || '') && idPattern.test(second || '') && !third) {
    return request('GET', `${base}/${first}/gmail/messages/${second}`);
  }
  if (action === 'rascunho' && idPattern.test(first || '') && idPattern.test(second || '') && third) {
    const info = await stat(third);
    if (!info.isFile() || info.size > 48000) throw new Error('Escolha um arquivo de resposta de texto.');
    const body = await readFile(third, 'utf8');
    return request('POST', `${base}/${first}/gmail/drafts`, JSON.stringify({ messageId: second, body }), {
      'Content-Type': 'application/json',
    });
  }
  if (action === 'salvar' && first && !second) {
    const input = await readFile(first, 'utf8');
    const record = JSON.parse(input);
    if (typeof record?.id !== 'string' || !idPattern.test(record.id)) throw new Error('O registro precisa de um ID estável.');
    return request('PUT', `${base}/${record.id}`, JSON.stringify(record), { 'Content-Type': 'application/json' });
  }
  if (action === 'documento' && idPattern.test(first || '') && kinds.has(second) && third) {
    const { target, contentType } = await documentFile(third);
    return request('PUT', `${base}/${first}/documents/${second}`, await readFile(target), {
      'Content-Type': contentType, 'X-CRM-Filename': encodeURIComponent(basename(target)),
    });
  }
  if (action === 'limpar-teste' && /^vm-smoke-[0-9a-f-]{36}$/.test(first || '') && !second) return request('DELETE', `${base}/${first}`);
  throw new Error('Use listar, salvar, documento, emails, mensagem ou rascunho.');
}

run().then(result => console.log(JSON.stringify(result))).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
