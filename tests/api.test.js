'use strict';
// Testes de integração da API: sobem o servidor real numa porta efêmera,
// com arquivo de dados temporário (seed de demonstração), e exercitam o fluxo
// principal de ponta a ponta. Rodar com `npm test`.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarServidor } = require('../backend/server');

let servidor;
let base;
let arquivoDados;
const hoje = new Date().toISOString().slice(0, 10);

before(async () => {
  arquivoDados = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'minha-vez-')), 'db.json');
  servidor = criarServidor({ arquivoDados });
  await new Promise((resolve) => servidor.listen(0, resolve));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => {
  servidor.close();
  fs.rmSync(path.dirname(arquivoDados), { recursive: true, force: true });
});

async function chamar(caminho, opcoes = {}) {
  const resposta = await fetch(base + caminho, {
    ...opcoes,
    headers: { 'Content-Type': 'application/json', ...(opcoes.headers || {}) },
  });
  return { status: resposta.status, corpo: await resposta.json().catch(() => ({})) };
}

function post(caminho, corpo, token) {
  return chamar(caminho, {
    method: 'POST',
    body: JSON.stringify(corpo || {}),
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
}

test('health e listagem de clínicas com profissionais', async () => {
  const health = await chamar('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.corpo.status, 'ok');

  const { status, corpo } = await chamar('/api/clinicas');
  assert.equal(status, 200);
  assert.equal(corpo.clinicas.length, 2);
  const visaoClara = corpo.clinicas.find((c) => c.id === 'visao-clara');
  assert.equal(visaoClara.profissionais[0].especialidade, 'Oftalmologia');
  // Senha nunca vaza na listagem pública.
  assert.equal(visaoClara.profissionais[0].senha, undefined);
});

test('fluxo principal: agendar, check-in, posição na fila e chamar próximo', async () => {
  // Seed: MV-DEMO01 e MV-DEMO02 já aguardando com a Dra. Helena hoje.
  const criado = await post('/api/agendamentos', {
    pacienteNome: 'Maria Teste',
    clinicaId: 'visao-clara',
    profissionalId: 'dra-helena-prado',
    data: hoje,
    horario: '09:30',
  });
  assert.equal(criado.status, 201);
  assert.match(criado.corpo.codigo, /^MV-[0-9A-F]{6}$/);
  assert.equal(criado.corpo.status, 'agendado');
  const codigo = criado.corpo.codigo;

  const checkin = await post(`/api/agendamentos/${codigo}/checkin`);
  assert.equal(checkin.status, 200);
  assert.equal(checkin.corpo.status, 'aguardando');
  assert.equal(checkin.corpo.posicao, 3); // atrás dos dois do seed
  assert.equal(checkin.corpo.pessoasNaFrente, 2);
  assert.equal(checkin.corpo.esperaEstimadaMin, 40); // 2 pessoas × 20 min

  const login = await post('/api/profissional/login', {
    email: 'helena@minhavez.demo',
    senha: 'demo1234',
  });
  assert.equal(login.status, 200);
  const token = login.corpo.token;

  const fila = await chamar('/api/profissional/fila', {
    headers: { Authorization: 'Bearer ' + token },
  });
  assert.equal(fila.status, 200);
  assert.ok(fila.corpo.agendamentos.length >= 3);

  const chamada = await post('/api/profissional/chamar-proximo', {}, token);
  assert.equal(chamada.status, 200);
  assert.equal(chamada.corpo.chamado.codigo, 'MV-DEMO01');

  // Depois da chamada, a Maria avança uma posição.
  const posicao = await chamar(`/api/agendamentos/${codigo}`);
  assert.equal(posicao.corpo.posicao, 2);
  assert.equal(posicao.corpo.esperaEstimadaMin, 20);

  // Chamar de novo conclui o anterior e chama o próximo.
  const segunda = await post('/api/profissional/chamar-proximo', {}, token);
  assert.equal(segunda.corpo.chamado.codigo, 'MV-DEMO02');
  assert.equal(segunda.corpo.anteriorAtendido, 'MV-DEMO01');

  const fim = await post('/api/profissional/finalizar', {}, token);
  assert.equal(fim.corpo.atendido, 'MV-DEMO02');
});

test('cancelar agendamento e remarcar', async () => {
  const criado = await post('/api/agendamentos', {
    pacienteNome: 'João Teste',
    clinicaId: 'vida-plena',
    profissionalId: 'dr-rafael-moura',
    data: hoje,
    horario: '10:00',
  });
  const codigo = criado.corpo.codigo;

  const remarcado = await post(`/api/agendamentos/${codigo}/remarcar`, {
    data: hoje,
    horario: '11:00',
  });
  assert.equal(remarcado.status, 200);
  assert.equal(remarcado.corpo.horario, '11:00');

  const cancelado = await post(`/api/agendamentos/${codigo}/cancelar`);
  assert.equal(cancelado.status, 200);
  assert.equal(cancelado.corpo.status, 'cancelado');

  // Cancelar de novo é conflito de estado, não sucesso silencioso.
  const deNovo = await post(`/api/agendamentos/${codigo}/cancelar`);
  assert.equal(deNovo.status, 409);
  assert.equal(deNovo.corpo.erro.codigo, 'estado_invalido');
});

test('cadastro e login de paciente, com agendamento vinculado à conta', async () => {
  const cadastro = await post('/api/paciente/cadastro', {
    nome: 'Ana Teste',
    email: 'ana@exemplo.com',
    senha: 'senha-segura',
  });
  assert.equal(cadastro.status, 201);
  const token = cadastro.corpo.token;

  const duplicado = await post('/api/paciente/cadastro', {
    nome: 'Ana Teste',
    email: 'ana@exemplo.com',
    senha: 'senha-segura',
  });
  assert.equal(duplicado.status, 409);
  assert.equal(duplicado.corpo.erro.codigo, 'email_em_uso');

  const loginErrado = await post('/api/paciente/login', {
    email: 'ana@exemplo.com',
    senha: 'errada123',
  });
  assert.equal(loginErrado.status, 401);

  const criado = await post(
    '/api/agendamentos',
    {
      pacienteNome: 'Ana Teste',
      clinicaId: 'vida-plena',
      profissionalId: 'dra-camila-freitas',
      data: hoje,
      horario: '14:00',
    },
    token
  );
  assert.equal(criado.status, 201);

  const meus = await chamar('/api/paciente/agendamentos', {
    headers: { Authorization: 'Bearer ' + token },
  });
  assert.equal(meus.status, 200);
  assert.equal(meus.corpo.agendamentos.length, 1);
  assert.equal(meus.corpo.agendamentos[0].codigo, criado.corpo.codigo);

  const semToken = await chamar('/api/paciente/agendamentos');
  assert.equal(semToken.status, 401);
});

test('profissional marca falta e a fila anda', async () => {
  const login = await post('/api/profissional/login', {
    email: 'helena@minhavez.demo',
    senha: 'demo1234',
  });
  const token = login.corpo.token;

  // MV-DEMO03 está "agendado" no seed.
  const falta = await post('/api/profissional/falta', { codigo: 'MV-DEMO03' }, token);
  assert.equal(falta.status, 200);
  assert.equal(falta.corpo.falta, 'MV-DEMO03');

  const consulta = await chamar('/api/agendamentos/MV-DEMO03');
  assert.equal(consulta.corpo.status, 'falta');

  const deNovo = await post('/api/profissional/falta', { codigo: 'MV-DEMO03' }, token);
  assert.equal(deNovo.status, 409);
});

test('validação e erros padronizados', async () => {
  const semNome = await post('/api/agendamentos', {
    pacienteNome: 'Al',
    clinicaId: 'visao-clara',
    profissionalId: 'dra-helena-prado',
    data: hoje,
    horario: '15:00',
  });
  assert.equal(semNome.status, 400);
  assert.equal(semNome.corpo.erro.codigo, 'validacao');

  const dataPassada = await post('/api/agendamentos', {
    pacienteNome: 'Maria Teste',
    clinicaId: 'visao-clara',
    profissionalId: 'dra-helena-prado',
    data: '2020-01-01',
    horario: '15:00',
  });
  assert.equal(dataPassada.status, 400);

  // Horário ocupado: MV-DEMO01 ocupa 08:00 com a Dra. Helena (já atendido no
  // fluxo principal, então uso um horário ainda ativo do seed/fluxo: 09:30).
  const ocupado = await post('/api/agendamentos', {
    pacienteNome: 'Outra Pessoa',
    clinicaId: 'visao-clara',
    profissionalId: 'dra-helena-prado',
    data: hoje,
    horario: '09:30',
  });
  assert.equal(ocupado.status, 409);
  assert.equal(ocupado.corpo.erro.codigo, 'horario_ocupado');

  const naoExiste = await chamar('/api/agendamentos/MV-XXXXXX');
  assert.equal(naoExiste.status, 404);
  assert.equal(naoExiste.corpo.erro.codigo, 'nao_encontrado');

  const rotaInexistente = await chamar('/api/nao-existe');
  assert.equal(rotaInexistente.status, 404);
});

test('área do profissional exige login válido', async () => {
  const semToken = await chamar('/api/profissional/fila');
  assert.equal(semToken.status, 401);
  assert.equal(semToken.corpo.erro.codigo, 'nao_autorizado');

  const loginErrado = await post('/api/profissional/login', {
    email: 'helena@minhavez.demo',
    senha: 'senha-errada',
  });
  assert.equal(loginErrado.status, 401);

  const tokenFalso = await post('/api/profissional/chamar-proximo', {}, 'token-inventado');
  assert.equal(tokenFalso.status, 401);
});

test('frontend é servido na raiz', async () => {
  const resposta = await fetch(base + '/');
  assert.equal(resposta.status, 200);
  const html = await resposta.text();
  assert.match(html, /Minha Vez/);
});
