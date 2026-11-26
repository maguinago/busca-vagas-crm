const form = document.querySelector('#vaga');
const lista = document.querySelector('#lista');
const links = document.querySelector('#links');
const retorno = document.querySelector('#retorno');
const arquivo = document.querySelector('#arquivar');
let dados = [];
let selecionada = null;
let filtro = 'ativas';

function texto(tag, valor) {
  const elemento = document.createElement(tag);
  elemento.textContent = valor;
  return elemento;
}

function adicionarLink(rotulo, href) {
  const link = texto('a', rotulo);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  links.append(link);
}

function abrir(registro, criando = false) {
  selecionada = registro;
  form.reset();
  form.hidden = !registro && !criando;
  document.querySelector('#vazio').hidden = !form.hidden;
  document.querySelector('#detalhe').textContent = registro?.vaga || (criando ? 'Nova vaga' : 'Detalhes da vaga');
  links.replaceChildren();
  arquivo.hidden = !registro;
  arquivo.textContent = registro?.arquivada ? 'Restaurar' : 'Arquivar';
  if (registro) {
    for (const elemento of form.elements) {
      if (!(elemento.name in registro)) continue;
      if (elemento.type === 'checkbox') elemento.checked = registro[elemento.name];
      else elemento.value = registro[elemento.name];
    }
    if (registro.link && /^(https?):\/\//i.test(registro.link)) adicionarLink('Anúncio', registro.link);
    if (registro.cv) adicionarLink('Currículo', '/documento?arquivo=' + encodeURIComponent(registro.cv));
    if (registro.carta) adicionarLink('Carta', '/documento?arquivo=' + encodeURIComponent(registro.carta));
  }
}

function renderizar() {
  const busca = document.querySelector('#busca').value.toLocaleLowerCase();
  const visiveis = dados.filter(item => item.arquivada === (filtro === 'arquivo')
    && (filtro !== 'destaques' || item.destaque)
    && (item.empresa + ' ' + item.vaga).toLocaleLowerCase().includes(busca));
  lista.replaceChildren();
  if (!visiveis.length) lista.append(texto('p', 'Nenhuma vaga nesta lista.'));
  for (const item of visiveis) {
    const botao = document.createElement('button');
    botao.className = 'item';
    botao.append(texto('strong', (item.destaque ? '★ ' : '') + item.empresa), texto('span', item.vaga + ' · ' + item.status));
    botao.addEventListener('click', () => { resultado(''); abrir(item); });
    lista.append(botao);
  }
}

function resultado(mensagem) { retorno.textContent = mensagem; }

async function api(dadosParaSalvar) {
  const opcoes = dadosParaSalvar ? { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dadosParaSalvar) } : {};
  const res = await fetch('/api/candidaturas', opcoes);
  const body = await res.json();
  if (!res.ok) throw new Error(body.erro);
  return body;
}

async function salvar(alteracoes) {
  try {
    const registro = await api({ id: selecionada?.id, revisao: selecionada?.revisao, ...alteracoes });
    dados = await api();
    abrir(registro);
    renderizar();
    resultado('Atualização salva.');
  } catch (erro) { resultado(erro.message); }
}

form.addEventListener('submit', evento => {
  evento.preventDefault();
  salvar({ ...Object.fromEntries(new FormData(form)), destaque: form.elements.destaque.checked });
});
arquivo.addEventListener('click', () => salvar({ arquivada: !selecionada.arquivada }));
document.querySelector('#nova').addEventListener('click', () => { resultado(''); abrir(null, true); form.elements.empresa.focus(); });
document.querySelector('#busca').addEventListener('input', renderizar);
for (const botao of document.querySelectorAll('[data-filtro]')) {
  botao.addEventListener('click', () => {
    filtro = botao.dataset.filtro;
    for (const outro of document.querySelectorAll('[data-filtro]')) outro.setAttribute('aria-pressed', String(outro === botao));
    renderizar();
  });
}
api().then(itens => { dados = itens; renderizar(); }).catch(erro => resultado(erro.message));
