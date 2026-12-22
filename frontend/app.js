'use strict';
// Front do Minha Vez: consome a API local via fetch. Sem framework, sem CDN,
// sem dado mockado — tudo que aparece na tela veio do servidor.

const estado = {
  clinicas: [],
  codigoAtual: null,
  tokenPaciente: sessionStorage.getItem('mv-token-paciente'),
  nomePaciente: sessionStorage.getItem('mv-nome-paciente'),
  tokenProfissional: sessionStorage.getItem('mv-token-profissional'),
  nomeProfissional: sessionStorage.getItem('mv-nome-profissional'),
};

async function api(caminho, opcoes = {}) {
  const cabecalhos = { 'Content-Type': 'application/json', ...(opcoes.headers || {}) };
  const resposta = await fetch(caminho, { ...opcoes, headers: cabecalhos });
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    const mensagem = corpo.erro ? corpo.erro.mensagem : 'Algo deu errado. Tente de novo.';
    throw new Error(mensagem);
  }
  return corpo;
}

function mostrarMensagem(id, texto, tipo) {
  const el = document.getElementById(id);
  el.textContent = texto;
  el.className = 'mensagem ' + (tipo || '');
}

// ---------- Abas ----------
document.querySelectorAll('.abas button').forEach((botao) => {
  botao.addEventListener('click', () => {
    document.querySelectorAll('.abas button').forEach((b) => b.classList.remove('ativa'));
    botao.classList.add('ativa');
    ['agendar', 'acompanhar', 'profissional'].forEach((aba) => {
      document.getElementById('aba-' + aba).hidden = aba !== botao.dataset.aba;
    });
  });
});

// ---------- Agendar ----------
async function carregarClinicas() {
  const selectClinica = document.getElementById('select-clinica');
  try {
    const { clinicas } = await api('/api/clinicas');
    estado.clinicas = clinicas;
    selectClinica.innerHTML = clinicas
      .map((c) => `<option value="${c.id}">${c.nome} — ${c.bairro}</option>`)
      .join('');
    atualizarProfissionais();
  } catch (e) {
    mostrarMensagem('msg-agendar', 'Não consegui carregar as clínicas: ' + e.message, 'erro');
  }
}

function atualizarProfissionais() {
  const clinicaId = document.getElementById('select-clinica').value;
  const clinica = estado.clinicas.find((c) => c.id === clinicaId);
  const select = document.getElementById('select-profissional');
  select.innerHTML = clinica
    ? clinica.profissionais
        .map((p) => `<option value="${p.id}">${p.nome} — ${p.especialidade}</option>`)
        .join('')
    : '';
}

document.getElementById('select-clinica').addEventListener('change', atualizarProfissionais);

document.getElementById('form-agendar').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(evento.target));
  try {
    const cabecalhos = estado.tokenPaciente
      ? { Authorization: 'Bearer ' + estado.tokenPaciente }
      : {};
    const agendamento = await api('/api/agendamentos', {
      method: 'POST',
      headers: cabecalhos,
      body: JSON.stringify(dados),
    });
    mostrarMensagem(
      'msg-agendar',
      `Agendamento confirmado! Seu código é ${agendamento.codigo} — guarde para acompanhar sua vez.`,
      'ok'
    );
    evento.target.reset();
    carregarClinicas();
    if (estado.tokenPaciente) carregarMeusAgendamentos();
  } catch (e) {
    mostrarMensagem('msg-agendar', e.message, 'erro');
  }
});

// ---------- Conta do paciente ----------
function atualizarContaPaciente() {
  const logado = Boolean(estado.tokenPaciente);
  document.getElementById('form-paciente-login').hidden = logado;
  document.getElementById('form-paciente-cadastro').hidden = true;
  document.getElementById('meus-agendamentos').hidden = !logado;
  if (logado) {
    document.getElementById('saudacao-paciente').textContent =
      `Olá, ${estado.nomePaciente}. Seus agendamentos:`;
    carregarMeusAgendamentos();
  }
}

async function carregarMeusAgendamentos() {
  const lista = document.getElementById('lista-meus');
  try {
    const { agendamentos } = await api('/api/paciente/agendamentos', {
      headers: { Authorization: 'Bearer ' + estado.tokenPaciente },
    });
    document.getElementById('meus-vazio').hidden = agendamentos.length > 0;
    lista.innerHTML = agendamentos
      .map(
        (a) =>
          `<li><button type="button" class="link-codigo" data-codigo="${a.codigo}">${a.codigo}</button> — ${a.profissional} (${a.especialidade}), ${a.data} às ${a.horario} · ${a.status}</li>`
      )
      .join('');
    lista.querySelectorAll('.link-codigo').forEach((botao) => {
      botao.addEventListener('click', () => consultarCodigo(botao.dataset.codigo));
    });
  } catch (e) {
    mostrarMensagem('msg-paciente-login', e.message, 'erro');
  }
}

function salvarSessaoPaciente(token, nome) {
  estado.tokenPaciente = token;
  estado.nomePaciente = nome;
  sessionStorage.setItem('mv-token-paciente', token);
  sessionStorage.setItem('mv-nome-paciente', nome);
  atualizarContaPaciente();
}

document.getElementById('form-paciente-login').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(evento.target));
  try {
    const { token, paciente } = await api('/api/paciente/login', {
      method: 'POST',
      body: JSON.stringify(dados),
    });
    salvarSessaoPaciente(token, paciente.nome);
  } catch (e) {
    mostrarMensagem('msg-paciente-login', e.message, 'erro');
  }
});

document.getElementById('btn-mostrar-cadastro').addEventListener('click', () => {
  document.getElementById('form-paciente-cadastro').hidden = false;
  document.getElementById('form-paciente-login').hidden = true;
});

document.getElementById('form-paciente-cadastro').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(evento.target));
  try {
    const { token, paciente } = await api('/api/paciente/cadastro', {
      method: 'POST',
      body: JSON.stringify(dados),
    });
    mostrarMensagem('msg-paciente-cadastro', 'Conta criada. Bem-vindo(a)!', 'ok');
    salvarSessaoPaciente(token, paciente.nome);
  } catch (e) {
    mostrarMensagem('msg-paciente-cadastro', e.message, 'erro');
  }
});

document.getElementById('btn-sair-paciente').addEventListener('click', () => {
  estado.tokenPaciente = null;
  estado.nomePaciente = null;
  sessionStorage.removeItem('mv-token-paciente');
  sessionStorage.removeItem('mv-nome-paciente');
  atualizarContaPaciente();
});

// ---------- Acompanhar pelo código ----------
function textoPosicao(a) {
  switch (a.status) {
    case 'chamado':
      return 'É a sua vez! Dirija-se ao consultório.';
    case 'aguardando':
      return a.posicao === 1
        ? 'Você é o próximo da fila.'
        : `Você está na posição ${a.posicao} da fila.`;
    case 'agendado':
      return 'Consulta agendada. Faça check-in ao chegar na clínica.';
    case 'atendido':
      return 'Atendimento concluído. Obrigado!';
    case 'cancelado':
      return 'Este agendamento foi cancelado.';
    case 'falta':
      return 'Falta registrada neste agendamento.';
    default:
      return a.status;
  }
}

// Visual da posição: número gigante, fila em bolinhas e barra de espera.
function desenharPosicao(a) {
  const palco = document.querySelector('.posicao-palco');
  const numero = document.getElementById('posicao-numero');
  const rotulo = document.getElementById('posicao-rotulo');
  const fila = document.getElementById('fila-visual');
  const barra = document.getElementById('espera-barra');
  palco.classList.toggle('vez-agora', a.status === 'chamado');

  if (a.status === 'chamado') {
    rotulo.textContent = 'Chamando agora';
    numero.textContent = '🎉';
    fila.innerHTML = '<span class="pessoa voce">VOCÊ</span>';
    barra.style.width = '100%';
    return;
  }
  if (a.status === 'aguardando' && a.posicao) {
    rotulo.textContent = a.posicao === 1 ? 'Você é o próximo' : 'Sua posição na fila';
    numero.textContent = a.posicao + 'º';
    const frente = Math.min(a.pessoasNaFrente, 5);
    let bolinhas = '';
    for (let i = 0; i < frente; i++) bolinhas += '<span class="pessoa frente">👤</span>';
    if (a.pessoasNaFrente > 5) bolinhas += `<span class="seta">+${a.pessoasNaFrente - 5}</span>`;
    bolinhas += '<span class="seta">›</span><span class="pessoa voce">VOCÊ</span>';
    fila.innerHTML = bolinhas;
    // Barra: quanto menor a espera, mais cheia (referência visual de ~60 min).
    const pct = Math.max(8, Math.min(96, 100 - (a.esperaEstimadaMin / 60) * 100));
    requestAnimationFrame(() => { barra.style.width = pct + '%'; });
    return;
  }
  const icones = { agendado: '🗓️', atendido: '✅', cancelado: '✕', falta: '⚠️' };
  rotulo.textContent = 'Status do agendamento';
  numero.textContent = icones[a.status] || '–';
  fila.innerHTML = '';
  barra.style.width = a.status === 'atendido' ? '100%' : '0';
}

function exibirAgendamento(a) {
  estado.codigoAtual = a.codigo;
  document.getElementById('cartao-posicao').hidden = false;
  desenharPosicao(a);
  document.getElementById('posicao-texto').textContent = textoPosicao(a);
  let detalhe = `${a.pacienteNome} · ${a.profissional} (${a.especialidade}) · ${a.clinica} · ${a.data} às ${a.horario} · status: ${a.status}`;
  if (a.status === 'aguardando') {
    detalhe += ` · ${a.pessoasNaFrente} pessoa(s) na frente · espera estimada de ~${a.esperaEstimadaMin} min`;
  }
  document.getElementById('posicao-detalhe').textContent = detalhe;
  document.getElementById('btn-checkin').hidden = a.status !== 'agendado';
  document.getElementById('btn-cancelar').hidden = ['atendido', 'cancelado', 'falta', 'chamado'].includes(a.status);
  document.getElementById('form-remarcar').hidden = a.status !== 'agendado';
}

async function consultarCodigo(codigo) {
  try {
    const a = await api('/api/agendamentos/' + encodeURIComponent(codigo.trim().toUpperCase()));
    exibirAgendamento(a);
    mostrarMensagem('msg-acompanhar', '', '');
  } catch (e) {
    document.getElementById('cartao-posicao').hidden = true;
    mostrarMensagem('msg-acompanhar', e.message, 'erro');
    // A mensagem fica dentro do cartão; se ele estiver oculto, mostra via alerta do form.
    if (document.getElementById('cartao-posicao').hidden) {
      document.getElementById('cartao-posicao').hidden = false;
      desenharPosicao({ status: 'cancelado' });
      document.getElementById('posicao-rotulo').textContent = 'Ops';
      document.getElementById('posicao-numero').textContent = '🔍';
      document.getElementById('posicao-texto').textContent = 'Não encontramos esse código.';
      document.getElementById('posicao-detalhe').textContent = 'Confira o código do agendamento e tente de novo.';
    }
  }
}

document.getElementById('form-acompanhar').addEventListener('submit', (evento) => {
  evento.preventDefault();
  consultarCodigo(new FormData(evento.target).get('codigo'));
});

document.getElementById('btn-atualizar-posicao').addEventListener('click', () => {
  if (estado.codigoAtual) consultarCodigo(estado.codigoAtual);
});

async function acaoAgendamento(acao, corpo) {
  try {
    const a = await api(`/api/agendamentos/${estado.codigoAtual}/${acao}`, {
      method: 'POST',
      body: JSON.stringify(corpo || {}),
    });
    exibirAgendamento(a);
    mostrarMensagem('msg-acompanhar', 'Pronto, atualizado.', 'ok');
    if (estado.tokenPaciente) carregarMeusAgendamentos();
  } catch (e) {
    mostrarMensagem('msg-acompanhar', e.message, 'erro');
  }
}

document.getElementById('btn-checkin').addEventListener('click', () => acaoAgendamento('checkin'));
document.getElementById('btn-cancelar').addEventListener('click', () => {
  if (confirm('Cancelar este agendamento?')) acaoAgendamento('cancelar');
});
document.getElementById('form-remarcar').addEventListener('submit', (evento) => {
  evento.preventDefault();
  acaoAgendamento('remarcar', Object.fromEntries(new FormData(evento.target)));
});

// ---------- Profissional ----------
function cabecalhoProfissional() {
  return { Authorization: 'Bearer ' + estado.tokenProfissional };
}

async function carregarFila() {
  try {
    const { agendamentos } = await api('/api/profissional/fila', { headers: cabecalhoProfissional() });
    const corpo = document.getElementById('fila-corpo');
    document.getElementById('fila-vazia').hidden = agendamentos.length > 0;
    const conta = (status) => agendamentos.filter((a) => a.status === status).length;
    document.getElementById('kpi-total').textContent = agendamentos.length;
    document.getElementById('kpi-aguardando').textContent = conta('aguardando') + conta('agendado');
    document.getElementById('kpi-chamado').textContent = conta('chamado');
    document.getElementById('kpi-atendidos').textContent = conta('atendido');
    corpo.innerHTML = agendamentos
      .map((a) => {
        const podeFalta = ['agendado', 'aguardando', 'chamado'].includes(a.status);
        return `<tr class="${a.status === 'chamado' ? 'chamado' : ''}">
          <td><strong>${a.horario}</strong></td><td>${a.pacienteNome}</td><td>${a.codigo}</td>
          <td><span class="pilula ${a.status}">${a.status}</span></td><td class="posicao-celula">${a.posicao === null ? '—' : a.posicao === 0 ? '📣' : a.posicao + 'º'}</td>
          <td>${podeFalta ? `<button type="button" class="btn-falta" data-codigo="${a.codigo}">Marcar falta</button>` : ''}</td>
        </tr>`;
      })
      .join('');
    corpo.querySelectorAll('.btn-falta').forEach((botao) => {
      botao.addEventListener('click', async () => {
        try {
          await api('/api/profissional/falta', {
            method: 'POST',
            headers: cabecalhoProfissional(),
            body: JSON.stringify({ codigo: botao.dataset.codigo }),
          });
          mostrarMensagem('msg-fila', `Falta registrada para ${botao.dataset.codigo}.`, 'ok');
          carregarFila();
        } catch (e) {
          mostrarMensagem('msg-fila', e.message, 'erro');
        }
      });
    });
  } catch (e) {
    mostrarMensagem('msg-fila', e.message, 'erro');
  }
}

function atualizarPainelProfissional() {
  const logado = Boolean(estado.tokenProfissional);
  document.getElementById('form-login').hidden = logado;
  document.getElementById('cartao-login-pro').hidden = logado;
  document.getElementById('painel-fila').hidden = !logado;
  if (logado) {
    document.getElementById('painel-titulo').textContent =
      `Fila de hoje — ${estado.nomeProfissional}`;
    carregarFila();
  }
}

document.getElementById('form-login').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(evento.target));
  try {
    const { token, profissional } = await api('/api/profissional/login', {
      method: 'POST',
      body: JSON.stringify(dados),
    });
    estado.tokenProfissional = token;
    estado.nomeProfissional = profissional.nome;
    sessionStorage.setItem('mv-token-profissional', token);
    sessionStorage.setItem('mv-nome-profissional', profissional.nome);
    atualizarPainelProfissional();
  } catch (e) {
    mostrarMensagem('msg-login', e.message, 'erro');
  }
});

document.getElementById('btn-chamar').addEventListener('click', async () => {
  try {
    const r = await api('/api/profissional/chamar-proximo', {
      method: 'POST',
      headers: cabecalhoProfissional(),
      body: '{}',
    });
    mostrarMensagem('msg-fila', `Chamando ${r.chamado.pacienteNome} (${r.chamado.codigo}).`, 'ok');
    carregarFila();
  } catch (e) {
    mostrarMensagem('msg-fila', e.message, 'erro');
    carregarFila();
  }
});

document.getElementById('btn-finalizar').addEventListener('click', async () => {
  try {
    const r = await api('/api/profissional/finalizar', {
      method: 'POST',
      headers: cabecalhoProfissional(),
      body: '{}',
    });
    mostrarMensagem('msg-fila', `Atendimento de ${r.atendido} finalizado.`, 'ok');
    carregarFila();
  } catch (e) {
    mostrarMensagem('msg-fila', e.message, 'erro');
  }
});

document.getElementById('btn-atualizar').addEventListener('click', carregarFila);

document.getElementById('btn-sair-pro').addEventListener('click', () => {
  estado.tokenProfissional = null;
  estado.nomeProfissional = null;
  sessionStorage.removeItem('mv-token-profissional');
  sessionStorage.removeItem('mv-nome-profissional');
  atualizarPainelProfissional();
});

// ---------- Início ----------
carregarClinicas();
atualizarContaPaciente();
atualizarPainelProfissional();

// Parallax leve do hero: só atualiza uma variável CSS via rAF.
(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let agendado = false;
  const atualizar = () => {
    agendado = false;
    const y = Math.min(window.scrollY || 0, 640);
    document.documentElement.style.setProperty('--rolagem', y + 'px');
  };
  window.addEventListener('scroll', () => {
    if (!agendado) { agendado = true; requestAnimationFrame(atualizar); }
  }, { passive: true });
  atualizar();
})();
