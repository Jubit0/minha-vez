'use strict';
// Persistência simples em arquivo JSON. É uma escolha de escopo deste projeto:
// sem banco externo, o estado sobrevive a reinícios e dá para inspecionar o
// arquivo na mão. Em produção eu trocaria por um banco de verdade (ver docs/decisoes.md).
const fs = require('node:fs');
const path = require('node:path');

function hoje() {
  return new Date().toISOString().slice(0, 10);
}

// Massa de demonstração 100% sintética: clínicas, profissionais e pacientes fictícios.
function seed() {
  const data = hoje();
  return {
    clinicas: [
      { id: 'vida-plena', nome: 'Clínica Vida Plena', bairro: 'Centro' },
      { id: 'visao-clara', nome: 'Clínica Visão Clara', bairro: 'Pirajá' },
    ],
    profissionais: [
      {
        id: 'dra-helena-prado',
        clinicaId: 'visao-clara',
        nome: 'Dra. Helena Prado',
        especialidade: 'Oftalmologia',
        email: 'helena@minhavez.demo',
        senha: 'demo1234',
        duracaoMediaMin: 20,
      },
      {
        id: 'dr-rafael-moura',
        clinicaId: 'vida-plena',
        nome: 'Dr. Rafael Moura',
        especialidade: 'Cardiologia',
        email: 'rafael@minhavez.demo',
        senha: 'demo1234',
        duracaoMediaMin: 30,
      },
      {
        id: 'dra-camila-freitas',
        clinicaId: 'vida-plena',
        nome: 'Dra. Camila Freitas',
        especialidade: 'Ortopedia',
        email: 'camila@minhavez.demo',
        senha: 'demo1234',
        duracaoMediaMin: 25,
      },
    ],
    pacientes: [
      {
        id: 'paciente-demo',
        nome: 'Paciente Exemplo Um',
        email: 'paciente@minhavez.demo',
        senha: 'demo1234',
        telefone: null,
      },
    ],
    agendamentos: [
      {
        codigo: 'MV-DEMO01',
        pacienteId: 'paciente-demo',
        pacienteNome: 'Paciente Exemplo Um',
        telefone: null,
        clinicaId: 'visao-clara',
        profissionalId: 'dra-helena-prado',
        data,
        horario: '08:00',
        status: 'aguardando',
        criadoEm: new Date().toISOString(),
      },
      {
        codigo: 'MV-DEMO02',
        pacienteNome: 'Paciente Exemplo Dois',
        telefone: null,
        clinicaId: 'visao-clara',
        profissionalId: 'dra-helena-prado',
        data,
        horario: '08:30',
        status: 'aguardando',
        criadoEm: new Date().toISOString(),
      },
      {
        codigo: 'MV-DEMO03',
        pacienteNome: 'Paciente Exemplo Três',
        telefone: null,
        clinicaId: 'visao-clara',
        profissionalId: 'dra-helena-prado',
        data,
        horario: '09:00',
        status: 'agendado',
        criadoEm: new Date().toISOString(),
      },
    ],
    tokens: {},
  };
}

function criarStore(arquivo) {
  let db;
  if (arquivo && fs.existsSync(arquivo)) {
    db = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } else {
    db = seed();
    salvar();
  }

  function salvar() {
    if (!arquivo) return; // modo memória (testes podem passar arquivo temporário)
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, JSON.stringify(db, null, 2));
  }

  return { db, salvar };
}

module.exports = { criarStore, seed, hoje };
