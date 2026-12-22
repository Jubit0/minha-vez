'use strict';
// Minha Vez — API REST sem dependências externas (só módulos nativos do Node).
// Rodar: `node backend/server.js` ou `npm start`. Porta via env PORT (padrão 3000).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { criarStore, hoje } = require('./store');

const FRONTEND = path.join(__dirname, '..', 'frontend');
const STATUS_FINAIS = ['atendido', 'cancelado', 'falta'];

function erro(res, status, codigo, mensagem) {
  enviarJson(res, status, { erro: { codigo, mensagem } });
}

function enviarJson(res, status, corpo) {
  const texto = JSON.stringify(corpo);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(texto);
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (parte) => {
      dados += parte;
      if (dados.length > 100_000) reject(new Error('corpo grande demais'));
    });
    req.on('end', () => {
      if (!dados) return resolve({});
      try {
        resolve(JSON.parse(dados));
      } catch {
        reject(new Error('json invalido'));
      }
    });
    req.on('error', reject);
  });
}

function gerarCodigo(db) {
  let codigo;
  do {
    codigo = 'MV-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  } while (db.agendamentos.some((a) => a.codigo === codigo));
  return codigo;
}

// Fila de um profissional num dia: quem fez check-in (aguardando) ou já foi
// chamado, na ordem do horário marcado. Posição do paciente = quantos aguardando
// estão na frente dele + 1.
function filaDoDia(db, profissionalId, data) {
  return db.agendamentos
    .filter(
      (a) =>
        a.profissionalId === profissionalId &&
        a.data === data &&
        ['aguardando', 'chamado'].includes(a.status)
    )
    .sort((a, b) => a.horario.localeCompare(b.horario));
}

function posicaoNaFila(db, agendamento) {
  const profissional = db.profissionais.find((p) => p.id === agendamento.profissionalId);
  const duracao = (profissional && profissional.duracaoMediaMin) || 20;
  if (agendamento.status === 'chamado') return { posicao: 0, pessoasNaFrente: 0, esperaEstimadaMin: 0 };
  if (agendamento.status !== 'aguardando') return { posicao: null, pessoasNaFrente: null, esperaEstimadaMin: null };
  const fila = filaDoDia(db, agendamento.profissionalId, agendamento.data).filter(
    (a) => a.status === 'aguardando'
  );
  const indice = fila.findIndex((a) => a.codigo === agendamento.codigo);
  return { posicao: indice + 1, pessoasNaFrente: indice, esperaEstimadaMin: indice * duracao };
}

function visaoPaciente(db, a) {
  const profissional = db.profissionais.find((p) => p.id === a.profissionalId);
  const clinica = db.clinicas.find((c) => c.id === a.clinicaId);
  return {
    codigo: a.codigo,
    pacienteNome: a.pacienteNome,
    clinica: clinica ? clinica.nome : null,
    profissional: profissional ? profissional.nome : null,
    especialidade: profissional ? profissional.especialidade : null,
    data: a.data,
    horario: a.horario,
    status: a.status,
    ...posicaoNaFila(db, a),
  };
}

function criarServidor(opcoes = {}) {
  const arquivo =
    opcoes.arquivoDados ??
    process.env.DATA_FILE ??
    path.join(__dirname, '..', 'data', 'db.json');
  const { db, salvar } = criarStore(arquivo);

  function profissionalAutenticado(req) {
    const cabecalho = req.headers.authorization || '';
    const token = cabecalho.startsWith('Bearer ') ? cabecalho.slice(7) : null;
    if (!token) return null;
    const profissionalId = db.tokens[token];
    return db.profissionais.find((p) => p.id === profissionalId) || null;
  }

  function pacienteAutenticado(req) {
    const cabecalho = req.headers.authorization || '';
    const token = cabecalho.startsWith('Bearer ') ? cabecalho.slice(7) : null;
    if (!token) return null;
    const pacienteId = db.tokens[token];
    return db.pacientes.find((p) => p.id === pacienteId) || null;
  }

  async function tratarApi(req, res, url) {
    const rota = url.pathname;
    const metodo = req.method;

    if (rota === '/api/health' && metodo === 'GET') {
      return enviarJson(res, 200, { status: 'ok' });
    }

    if (rota === '/api/clinicas' && metodo === 'GET') {
      const clinicas = db.clinicas.map((c) => ({
        ...c,
        profissionais: db.profissionais
          .filter((p) => p.clinicaId === c.id)
          .map(({ id, nome, especialidade }) => ({ id, nome, especialidade })),
      }));
      return enviarJson(res, 200, { clinicas });
    }

    if (rota === '/api/agendamentos' && metodo === 'POST') {
      const corpo = await lerCorpo(req);
      const { pacienteNome, telefone, clinicaId, profissionalId, data, horario } = corpo;

      if (!pacienteNome || typeof pacienteNome !== 'string' || pacienteNome.trim().length < 3) {
        return erro(res, 400, 'validacao', 'Informe o nome do paciente (mínimo 3 caracteres).');
      }
      const clinica = db.clinicas.find((c) => c.id === clinicaId);
      if (!clinica) return erro(res, 400, 'validacao', 'Clínica não encontrada.');
      const profissional = db.profissionais.find((p) => p.id === profissionalId);
      if (!profissional || profissional.clinicaId !== clinicaId) {
        return erro(res, 400, 'validacao', 'Profissional não encontrado nesta clínica.');
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '') || data < hoje()) {
        return erro(res, 400, 'validacao', 'Data inválida ou no passado. Use AAAA-MM-DD.');
      }
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(horario || '')) {
        return erro(res, 400, 'validacao', 'Horário inválido. Use HH:MM.');
      }
      const ocupado = db.agendamentos.some(
        (a) =>
          a.profissionalId === profissionalId &&
          a.data === data &&
          a.horario === horario &&
          !STATUS_FINAIS.includes(a.status)
      );
      if (ocupado) {
        return erro(res, 409, 'horario_ocupado', 'Este horário já está ocupado para o profissional.');
      }

      const pacienteLogado = pacienteAutenticado(req);
      const agendamento = {
        codigo: gerarCodigo(db),
        pacienteId: pacienteLogado ? pacienteLogado.id : null,
        pacienteNome: pacienteNome.trim(),
        telefone: typeof telefone === 'string' && telefone.trim() ? telefone.trim() : null,
        clinicaId,
        profissionalId,
        data,
        horario,
        status: 'agendado',
        criadoEm: new Date().toISOString(),
      };
      db.agendamentos.push(agendamento);
      salvar();
      return enviarJson(res, 201, visaoPaciente(db, agendamento));
    }

    const matchCodigo = rota.match(/^\/api\/agendamentos\/([A-Za-z0-9-]+)(\/(checkin|cancelar|remarcar))?$/);
    if (matchCodigo) {
      const codigo = matchCodigo[1].toUpperCase();
      const acao = matchCodigo[3];
      const agendamento = db.agendamentos.find((a) => a.codigo === codigo);
      if (!agendamento) return erro(res, 404, 'nao_encontrado', 'Agendamento não encontrado.');

      if (!acao && metodo === 'GET') {
        return enviarJson(res, 200, visaoPaciente(db, agendamento));
      }
      if (acao === 'checkin' && metodo === 'POST') {
        if (agendamento.status !== 'agendado') {
          return erro(res, 409, 'estado_invalido', `Check-in não permitido com status "${agendamento.status}".`);
        }
        if (agendamento.data !== hoje()) {
          return erro(res, 409, 'estado_invalido', 'Check-in só no dia da consulta.');
        }
        agendamento.status = 'aguardando';
        salvar();
        return enviarJson(res, 200, visaoPaciente(db, agendamento));
      }
      if (acao === 'remarcar' && metodo === 'POST') {
        if (agendamento.status !== 'agendado') {
          return erro(res, 409, 'estado_invalido', `Remarcar só é possível antes do check-in (status atual: "${agendamento.status}").`);
        }
        const { data, horario } = await lerCorpo(req);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '') || data < hoje()) {
          return erro(res, 400, 'validacao', 'Data inválida ou no passado. Use AAAA-MM-DD.');
        }
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(horario || '')) {
          return erro(res, 400, 'validacao', 'Horário inválido. Use HH:MM.');
        }
        const ocupado = db.agendamentos.some(
          (a) => a.codigo !== codigo && a.profissionalId === agendamento.profissionalId &&
            a.data === data && a.horario === horario && !STATUS_FINAIS.includes(a.status)
        );
        if (ocupado) return erro(res, 409, 'horario_ocupado', 'Este horário já está ocupado para o profissional.');
        agendamento.data = data;
        agendamento.horario = horario;
        salvar();
        return enviarJson(res, 200, visaoPaciente(db, agendamento));
      }
      if (acao === 'cancelar' && metodo === 'POST') {
        if (STATUS_FINAIS.includes(agendamento.status) || agendamento.status === 'chamado') {
          return erro(res, 409, 'estado_invalido', `Não dá para cancelar com status "${agendamento.status}".`);
        }
        agendamento.status = 'cancelado';
        salvar();
        return enviarJson(res, 200, visaoPaciente(db, agendamento));
      }
    }

    if (rota === '/api/paciente/cadastro' && metodo === 'POST') {
      const { nome, email, senha, telefone } = await lerCorpo(req);
      if (!nome || typeof nome !== 'string' || nome.trim().length < 3) {
        return erro(res, 400, 'validacao', 'Informe seu nome (mínimo 3 caracteres).');
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) {
        return erro(res, 400, 'validacao', 'Informe um e-mail válido.');
      }
      if (!senha || typeof senha !== 'string' || senha.length < 8) {
        return erro(res, 400, 'validacao', 'A senha precisa ter pelo menos 8 caracteres.');
      }
      if (db.pacientes.some((p) => p.email === email.toLowerCase())) {
        return erro(res, 409, 'email_em_uso', 'Já existe uma conta com este e-mail. Faça login.');
      }
      const paciente = {
        id: 'pac-' + crypto.randomBytes(4).toString('hex'),
        nome: nome.trim(),
        email: email.toLowerCase(),
        senha,
        telefone: typeof telefone === 'string' && telefone.trim() ? telefone.trim() : null,
      };
      db.pacientes.push(paciente);
      const token = crypto.randomBytes(24).toString('hex');
      db.tokens[token] = paciente.id;
      salvar();
      return enviarJson(res, 201, { token, paciente: { id: paciente.id, nome: paciente.nome, email: paciente.email } });
    }

    if (rota === '/api/paciente/login' && metodo === 'POST') {
      const { email, senha } = await lerCorpo(req);
      const paciente = db.pacientes.find((p) => p.email === (email || '').toLowerCase() && p.senha === senha);
      if (!paciente) return erro(res, 401, 'nao_autorizado', 'E-mail ou senha incorretos.');
      const token = crypto.randomBytes(24).toString('hex');
      db.tokens[token] = paciente.id;
      salvar();
      return enviarJson(res, 200, { token, paciente: { id: paciente.id, nome: paciente.nome, email: paciente.email } });
    }

    if (rota === '/api/paciente/agendamentos' && metodo === 'GET') {
      const paciente = pacienteAutenticado(req);
      if (!paciente) return erro(res, 401, 'nao_autorizado', 'Faça login para ver seus agendamentos.');
      const lista = db.agendamentos
        .filter((a) => a.pacienteId === paciente.id)
        .sort((a, b) => (a.data + a.horario).localeCompare(b.data + b.horario))
        .map((a) => visaoPaciente(db, a));
      return enviarJson(res, 200, { agendamentos: lista });
    }

    if (rota === '/api/profissional/login' && metodo === 'POST') {
      const { email, senha } = await lerCorpo(req);
      const profissional = db.profissionais.find((p) => p.email === email && p.senha === senha);
      if (!profissional) return erro(res, 401, 'nao_autorizado', 'E-mail ou senha incorretos.');
      // Token de demonstração: aleatório, guardado no mesmo JSON, sem expiração.
      // Não é autenticação de produção — ver docs/decisoes.md.
      const token = crypto.randomBytes(24).toString('hex');
      db.tokens[token] = profissional.id;
      salvar();
      return enviarJson(res, 200, {
        token,
        profissional: {
          id: profissional.id,
          nome: profissional.nome,
          especialidade: profissional.especialidade,
        },
      });
    }

    if (rota.startsWith('/api/profissional/')) {
      const profissional = profissionalAutenticado(req);
      if (!profissional) return erro(res, 401, 'nao_autorizado', 'Faça login para acessar a área do profissional.');
      const data = url.searchParams.get('data') || hoje();

      if (rota === '/api/profissional/fila' && metodo === 'GET') {
        const doDia = db.agendamentos
          .filter((a) => a.profissionalId === profissional.id && a.data === data)
          .sort((a, b) => a.horario.localeCompare(b.horario))
          .map((a) => ({
            codigo: a.codigo,
            pacienteNome: a.pacienteNome,
            horario: a.horario,
            status: a.status,
            ...posicaoNaFila(db, a),
          }));
        return enviarJson(res, 200, { data, agendamentos: doDia });
      }

      if (rota === '/api/profissional/chamar-proximo' && metodo === 'POST') {
        // Quem estava chamado considera-se atendido ao chamar o próximo:
        // é assim que a fila anda na prática da recepção.
        const atual = db.agendamentos.find(
          (a) => a.profissionalId === profissional.id && a.data === data && a.status === 'chamado'
        );
        if (atual) atual.status = 'atendido';
        const proximo = filaDoDia(db, profissional.id, data).find((a) => a.status === 'aguardando');
        if (!proximo) {
          salvar();
          return erro(res, 409, 'fila_vazia', 'Não há ninguém aguardando na fila.');
        }
        proximo.status = 'chamado';
        salvar();
        return enviarJson(res, 200, {
          chamado: { codigo: proximo.codigo, pacienteNome: proximo.pacienteNome, horario: proximo.horario },
          anteriorAtendido: atual ? atual.codigo : null,
        });
      }

      if (rota === '/api/profissional/falta' && metodo === 'POST') {
        const { codigo } = await lerCorpo(req);
        const alvo = db.agendamentos.find(
          (a) => a.codigo === (codigo || '').toUpperCase() && a.profissionalId === profissional.id
        );
        if (!alvo) return erro(res, 404, 'nao_encontrado', 'Agendamento não encontrado na sua agenda.');
        if (!['aguardando', 'chamado', 'agendado'].includes(alvo.status)) {
          return erro(res, 409, 'estado_invalido', `Não dá para marcar falta com status "${alvo.status}".`);
        }
        alvo.status = 'falta';
        salvar();
        return enviarJson(res, 200, { falta: alvo.codigo });
      }

      if (rota === '/api/profissional/finalizar' && metodo === 'POST') {
        const atual = db.agendamentos.find(
          (a) => a.profissionalId === profissional.id && a.data === data && a.status === 'chamado'
        );
        if (!atual) return erro(res, 409, 'sem_chamado', 'Ninguém foi chamado ainda.');
        atual.status = 'atendido';
        salvar();
        return enviarJson(res, 200, { atendido: atual.codigo });
      }
    }

    return erro(res, 404, 'nao_encontrado', 'Rota não encontrada.');
  }

  const TIPOS = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
  };
  function servirEstatico(res, url) {
    const caminho = url.pathname === '/' ? '/index.html' : url.pathname;
    const arquivo = path.normalize(path.join(FRONTEND, caminho));
    if (!arquivo.startsWith(FRONTEND) || !fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) {
      return erro(res, 404, 'nao_encontrado', 'Arquivo não encontrado.');
    }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' });
    res.end(fs.readFileSync(arquivo));
  }

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) await tratarApi(req, res, url);
      else servirEstatico(res, url);
    } catch (e) {
      if (e.message === 'json invalido') return erro(res, 400, 'validacao', 'Corpo da requisição não é JSON válido.');
      console.error(e);
      return erro(res, 500, 'erro_interno', 'Erro interno do servidor.');
    }
  });

  return servidor;
}

if (require.main === module) {
  const porta = Number(process.env.PORT) || 3000;
  criarServidor().listen(porta, () => {
    console.log(`Minha Vez rodando em http://localhost:${porta}`);
  });
}

module.exports = { criarServidor };
