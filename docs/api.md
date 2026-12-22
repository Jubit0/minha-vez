# API

Base: `http://localhost:3000` (porta configurável pela variável `PORT`).
Todas as respostas são JSON. Erros seguem sempre o mesmo formato:

```json
{ "erro": { "codigo": "validacao", "mensagem": "Informe o nome do paciente (mínimo 3 caracteres)." } }
```

Códigos de erro: `validacao` (400), `nao_autorizado` (401),
`nao_encontrado` (404), `horario_ocupado` / `estado_invalido` / `email_em_uso` /
`fila_vazia` / `sem_chamado` (409), `erro_interno` (500).

## Público

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | `{ "status": "ok" }` |
| GET | `/api/clinicas` | Clínicas com seus profissionais (sem senhas) |
| POST | `/api/agendamentos` | Cria agendamento; devolve o código `MV-XXXXXX` |
| GET | `/api/agendamentos/:codigo` | Status, posição na fila e espera estimada |
| POST | `/api/agendamentos/:codigo/checkin` | Paciente chegou: entra na fila do dia |
| POST | `/api/agendamentos/:codigo/remarcar` | `{ data, horario }` — só antes do check-in |
| POST | `/api/agendamentos/:codigo/cancelar` | Cancela (não permitido após ser chamado) |

Criar agendamento:

```json
POST /api/agendamentos
{
  "pacienteNome": "Maria Exemplo",
  "telefone": "(00) 90000-0000",
  "clinicaId": "visao-clara",
  "profissionalId": "dra-helena-prado",
  "data": "2026-12-23",
  "horario": "09:30"
}
→ 201 { "codigo": "MV-A1B2C3", "status": "agendado", ... }
```

Horário já ocupado para o mesmo profissional no mesmo dia retorna
`409 horario_ocupado`. Se o paciente estiver logado (token no cabeçalho), o
agendamento fica vinculado à conta.

Consulta pelo código devolve, além dos dados da consulta, `posicao`,
`pessoasNaFrente` e `esperaEstimadaMin` quando o paciente está aguardando.

## Paciente (conta)

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/paciente/cadastro` | `{ nome, email, senha, telefone? }` → token |
| POST | `/api/paciente/login` | `{ email, senha }` → token |
| GET | `/api/paciente/agendamentos` | Agendamentos da conta (requer token) |

Conta de demonstração: `paciente@minhavez.demo` / `demo1234`.

## Profissional (requer token)

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/profissional/login` | `{ email, senha }` → token |
| GET | `/api/profissional/fila?data=AAAA-MM-DD` | Agenda do dia com status e posição |
| POST | `/api/profissional/chamar-proximo` | Conclui o chamado atual e chama o próximo da fila |
| POST | `/api/profissional/finalizar` | Marca o chamado atual como atendido |
| POST | `/api/profissional/falta` | `{ codigo }` marca falta e libera a fila |

Logins de demonstração (senha `demo1234` para todos):
`helena@minhavez.demo` (Oftalmologia), `rafael@minhavez.demo` (Cardiologia),
`camila@minhavez.demo` (Ortopedia).

Sem token ou com token inválido, qualquer rota de profissional responde
`401 nao_autorizado`.
