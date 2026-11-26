const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, timingSafeEqual } = require('node:crypto');

const pasta = __dirname;
const projeto = fs.realpathSync(process.env.BUSCA_VAGAS_RESULTADOS || path.resolve(pasta, '..'));
const pastaDoBanco = process.env.BUSCA_VAGAS_RESULTADOS ? path.join(projeto, 'CRM') : pasta;
const banco = path.join(pastaDoBanco, 'candidaturas.json');
const porta = Number(process.env.BUSCA_VAGAS_PORTA || 8765);
const enderecoPublico = process.env.BUSCA_VAGAS_CRM_URL ? new URL(process.env.BUSCA_VAGAS_CRM_URL) : null;
const socketPublico = process.env.BUSCA_VAGAS_CRM_SOCKET;
const segredoDoPainel = enderecoPublico ? fs.readFileSync(process.env.BUSCA_VAGAS_CRM_TOKEN_FILE, 'utf8').trim() : '';
if (enderecoPublico && (enderecoPublico.protocol !== 'https:' || enderecoPublico.href !== enderecoPublico.origin + '/' || segredoDoPainel.length < 32)) {
  throw new Error('Configure a origem HTTPS e o segredo do Worker.');
}
const status = new Set(['Encontrada', 'Preparada', 'Enviada', 'Ação necessária', 'Entrevista', 'Oferta', 'Resposta negativa', 'Encerrada']);
const arquivos = { '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
const estaticos = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/interface.js': ['interface.js', 'text/javascript; charset=utf-8'],
};

function resposta(res, codigo, dados) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(dados));
}

function registros() {
  return fs.existsSync(banco) ? JSON.parse(fs.readFileSync(banco, 'utf8')) : [];
}

function salvar(registros) {
  const temporario = path.join(pastaDoBanco, '.candidaturas-' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temporario, JSON.stringify(registros, null, 2) + '\n', { flag: 'wx' });
    fs.renameSync(temporario, banco);
  } finally {
    if (fs.existsSync(temporario)) fs.unlinkSync(temporario);
  }
}

async function lerJson(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new Error('Envie dados JSON.');
  let corpo = '';
  for await (const parte of req) {
    corpo += parte;
    if (corpo.length > 40_000) throw new Error('Dados acima do tamanho permitido.');
  }
  return JSON.parse(corpo);
}

function validar(entrada, atual) {
  const campos = ['empresa', 'vaga', 'link', 'local', 'remuneracao', 'cv', 'carta', 'informacoes', 'notas', 'status'];
  const dados = {};
  for (const campo of campos) {
    const valor = entrada[campo] ?? atual?.[campo] ?? '';
    if (typeof valor !== 'string') throw new Error('Campo inválido.');
    dados[campo] = valor.trim().slice(0, 8000);
  }
  if (!dados.empresa || !dados.vaga || !status.has(dados.status)) throw new Error('Preencha empresa, vaga e status.');
  if (dados.link && !['https:', 'http:'].includes(new URL(dados.link).protocol)) throw new Error('Use um link HTTP ou HTTPS.');
  const arquivada = entrada.arquivada ?? atual?.arquivada ?? false;
  const destaque = entrada.destaque ?? atual?.destaque ?? false;
  if (typeof destaque !== 'boolean' || typeof arquivada !== 'boolean') throw new Error('Opções inválidas.');
  return { ...dados, arquivada, destaque, id: atual?.id ?? randomUUID(), revisao: randomUUID() };
}

function dentroDoProjeto(relativo) {
  if (path.isAbsolute(relativo) || !arquivos[path.extname(relativo).toLowerCase()]) throw new Error('Arquivo indisponível.');
  const real = fs.realpathSync(path.resolve(projeto, relativo));
  const volta = path.relative(projeto, real);
  if (!volta || volta.startsWith('..' + path.sep) || volta === '..' || path.isAbsolute(volta) || !fs.statSync(real).isFile()) {
    throw new Error('Arquivo indisponível.');
  }
  return real;
}

const servidor = http.createServer(async (req, res) => {
  const host = req.headers.host;
  if (enderecoPublico) {
    const credencial = Buffer.from(req.headers['x-crm-origin-token'] || '');
    const esperada = Buffer.from(segredoDoPainel);
    if (host !== enderecoPublico.host || credencial.length !== esperada.length || !timingSafeEqual(credencial, esperada)) {
      return resposta(res, 403, { erro: 'Acesso restrito.' });
    }
    if (req.method !== 'GET' && req.headers.origin !== enderecoPublico.origin) {
      return resposta(res, 403, { erro: 'Origem inválida.' });
    }
  } else {
    if (host !== '127.0.0.1:' + porta && host !== 'localhost:' + porta) return resposta(res, 403, { erro: 'Acesso local apenas.' });
    if (req.headers.origin && req.headers.origin !== 'http://' + host) return resposta(res, 403, { erro: 'Origem inválida.' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");

  try {
    const url = new URL(req.url, 'http://' + host);
    if (req.method === 'GET' && Object.hasOwn(estaticos, url.pathname)) {
      const [nome, tipo] = estaticos[url.pathname];
      res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(pasta, nome)));
    }
    if (req.method === 'GET' && url.pathname === '/api/candidaturas') return resposta(res, 200, registros());
    if (req.method === 'GET' && url.pathname === '/documento') {
      const relativo = url.searchParams.get('arquivo') || '';
      if (enderecoPublico && !registros().some(item => item.cv === relativo || item.carta === relativo)) {
        return resposta(res, 404, { erro: 'Arquivo indisponível.' });
      }
      const arquivo = dentroDoProjeto(relativo);
      res.writeHead(200, { 'Content-Type': arquivos[path.extname(arquivo).toLowerCase()], 'Cache-Control': 'no-store' });
      return fs.createReadStream(arquivo).on('error', () => res.destroy()).pipe(res);
    }
    if (req.method === 'POST' && url.pathname === '/api/candidaturas') {
      const dados = await lerJson(req);
      const lista = registros();
      const indice = dados.id ? lista.findIndex(item => item.id === dados.id) : -1;
      if (dados.id && indice === -1) return resposta(res, 404, { erro: 'Candidatura indisponível.' });
      if (indice !== -1 && dados.revisao !== lista[indice].revisao) {
        return resposta(res, 409, { erro: 'A candidatura mudou. Atualize a página antes de editar.' });
      }
      const novo = validar(dados, lista[indice]);
      if (indice === -1) lista.push(novo); else lista[indice] = novo;
      salvar(lista);
      return resposta(res, indice === -1 ? 201 : 200, novo);
    }
    return resposta(res, 404, { erro: 'Página indisponível.' });
  } catch (erro) {
    if (!res.headersSent) resposta(res, 400, { erro: erro.code === 'ENOENT' ? 'Arquivo indisponível.' : erro.message });
    else res.destroy();
  }
});
if (enderecoPublico) {
  if (!socketPublico) throw new Error('Configure o socket do painel.');
  if (fs.lstatSync(socketPublico, { throwIfNoEntry: false })?.isSocket()) fs.unlinkSync(socketPublico);
  servidor.listen(socketPublico, () => console.log('Painel de candidaturas em ' + enderecoPublico.origin));
} else {
  servidor.listen(porta, '127.0.0.1', () => console.log('Painel de candidaturas em http://127.0.0.1:' + porta));
}
