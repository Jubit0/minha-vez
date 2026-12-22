# Decisões e limitações

Registro do porquê das escolhas — inclusive as que eu sei que não escalam.

## Sem dependências externas

A API usa só módulos nativos do Node (`http`, `fs`, `crypto`). Para um projeto
deste tamanho, Express resolveria o roteamento, mas também esconderia justamente
a parte que eu queria entender e mostrar: como uma requisição vira resposta.
Bônus prático: clonar e rodar não exige `npm install`.

## Persistência em JSON

O estado fica em `data/db.json`, criado com massa de demonstração na primeira
execução e fora do git. Chega para demonstrar o fluxo completo com dados que
sobrevivem a reinício. Não chega para produção: sem transação, sem concorrência
segura entre processos e sem consulta eficiente. O caminho natural seria
SQLite primeiro (arquivo único, zero infraestrutura) e PostgreSQL se virasse
multi-clínica de verdade.

## Autenticação de demonstração

Senha em texto puro no JSON e token aleatório sem expiração. É o mínimo para
separar a área do profissional e a conta do paciente neste escopo, com dados
100% fictícios. Produção exigiria hash de senha, expiração/refresh de token,
HTTPS e rate limit no login. Deixei isso explícito no código e na
documentação para a limitação ser uma decisão registrada, não um furo esquecido.

## Código público do agendamento

O paciente acompanha a fila com um código curto (`MV-XXXXXX`), sem precisar de
conta — quem está na recepção com o celular na mão não quer criar senha para
saber quantas pessoas faltam. A conta existe para quem quer histórico e
agendar mais rápido. O código é aleatório o bastante para este escopo; num
sistema real eu somaria uma confirmação leve (ex.: últimos dígitos do telefone).

## Espera estimada simples

`pessoasNaFrente × duração média do profissional`. Não tenta prever atraso
acumulado nem encaixe. Preferi uma estimativa honesta e explicável a um número
"inteligente" que eu não conseguiria justificar.

## Chamar próximo conclui o anterior

Na prática da recepção, chamar o próximo significa que o anterior saiu do
consultório. Modelei assim para a fila andar com um clique, mantendo o botão
"finalizar" para encerrar o último do dia sem chamar ninguém.

## O que ficou de fora (de propósito)

- Notificação por WhatsApp/SMS quando a vez se aproxima.
- Grade de horários disponíveis por profissional (hoje qualquer horário livre
  é aceito; a regra de conflito é só não duplicar o mesmo horário).
- Painel administrativo para cadastrar clínicas/profissionais — hoje a massa
  de demonstração vive em `backend/store.js`.
- Prioridade legal na fila (idoso, gestante etc.) — regra importante num
  sistema real, que merece modelagem própria em vez de um remendo.
