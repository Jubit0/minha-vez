# Arquitetura

```
minha-vez/
├── backend/
│   ├── server.js   API REST + arquivos estáticos (só módulos nativos do Node)
│   └── store.js    persistência em JSON + massa de demonstração
├── frontend/
│   ├── index.html  estrutura das três áreas (agendar, acompanhar, profissional)
│   ├── styles.css  visual, sem framework
│   └── app.js      consome a API via fetch; nenhum dado mockado
├── tests/
│   └── api.test.js integração: sobe o servidor real e exercita os fluxos
├── docs/
└── data/           db.json gerado em tempo de execução (fora do git)
```

## Como as peças conversam

O mesmo processo Node serve o frontend e a API. O navegador carrega
`index.html`, `styles.css` e `app.js`; a partir daí toda tela é montada a
partir de respostas da API (`/api/...`). Não há build, CDN nem dependência
para instalar: `npm start` e funciona.

## Modelo de dados

Quatro coleções no JSON:

- **clinicas** — id, nome, bairro.
- **profissionais** — id, clínica, nome, especialidade, e-mail/senha de
  demonstração e `duracaoMediaMin` (usada no tempo estimado de espera).
- **pacientes** — contas criadas pelo cadastro (nome, e-mail, senha, telefone).
- **agendamentos** — código público (`MV-XXXXXX`), paciente (nome e, se
  logado, `pacienteId`), clínica, profissional, data, horário e status.

### Status do agendamento

```
agendado ──check-in──▶ aguardando ──chamar próximo──▶ chamado ──finalizar──▶ atendido
   │                      │                              │
   ├── cancelar ──────────┴──▶ cancelado                 └── chamar próximo também
   ├── remarcar (muda data/horário, segue agendado)          conclui o anterior
   └── falta (profissional) ──▶ falta   (também a partir de aguardando/chamado)
```

A **fila** de um profissional num dia é quem está `aguardando` ou `chamado`,
ordenada pelo horário marcado. A posição do paciente é o índice dele entre os
`aguardando` + 1; a espera estimada é `pessoasNaFrente × duracaoMediaMin` do
profissional. É uma estimativa simples de propósito — o que importa para o
paciente é a ordem de grandeza, não um número falso de precisão.

## Autenticação (demonstração)

Login de paciente e de profissional devolvem um token aleatório guardado no
mesmo JSON, enviado depois no cabeçalho `Authorization: Bearer <token>`.
Senha em texto puro e token sem expiração são aceitáveis **só** porque é uma
demonstração com dados fictícios. Em produção isso viraria hash de senha
(bcrypt/argon2), token com expiração e HTTPS — está registrado em
`decisoes.md` para ninguém confundir escopo com descuido.
