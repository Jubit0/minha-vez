# Minha Vez

Agendamento e acompanhamento de fila em clínicas: o paciente agenda, faz
check-in ao chegar e acompanha pelo celular quantas pessoas faltam para a vez
dele — sem ficar plantado na recepção perguntando.

Trabalho com agendamento e faturamento em hospital e venho de anos de
processo e atendimento. A cena que motivou este projeto é comum em qualquer
clínica: a recepção vira balcão de informação de fila, o paciente não tem
previsibilidade nenhuma e qualquer atraso vira discussão porque ninguém sabe
em que pé está. O Minha Vez é a minha resposta em software para esse pedaço
do problema.

## O que dá para fazer

**Paciente**
- Agendar consulta escolhendo clínica, profissional, data e horário
  (horário ocupado é recusado na hora, não na recepção).
- Criar conta e ver os próprios agendamentos — ou acompanhar só com o código
  `MV-XXXXXX`, sem cadastro.
- Fazer check-in ao chegar, ver posição na fila, pessoas na frente e espera
  estimada.
- Remarcar ou cancelar antes de ser chamado.

**Profissional**
- Login e visão da agenda/fila do dia com status de cada paciente.
- Chamar o próximo (conclui o atendimento anterior), finalizar o atual e
  marcar falta — a fila anda e o paciente vê a posição mudar.

## Como rodar

Pré-requisito: Node.js 18 ou mais novo. Não há dependências para instalar.

```bash
npm start        # ou: node backend/server.js
```

Abra http://localhost:3000. Na primeira execução o servidor cria
`data/db.json` com a massa de demonstração (clínicas, profissionais e três
agendamentos de hoje: `MV-DEMO01`, `MV-DEMO02`, `MV-DEMO03`).

Logins de demonstração (senha `demo1234`):
- Paciente: `paciente@minhavez.demo`
- Profissionais: `helena@minhavez.demo`, `rafael@minhavez.demo`,
  `camila@minhavez.demo`

Para rodar os testes (sobem o servidor real numa porta temporária e exercitam
os fluxos de ponta a ponta):

```bash
npm test
```

## Estrutura

```
backend/    API REST em Node puro (server.js) + persistência JSON (store.js)
frontend/   HTML, CSS e JS separados, sem framework e sem CDN
tests/      testes de integração com node:test
docs/       arquitetura, referência da API e decisões/limitações
```

Detalhes em [docs/arquitetura.md](docs/arquitetura.md),
[docs/api.md](docs/api.md) e [docs/decisoes.md](docs/decisoes.md).

## Limitações honestas

- Persistência em arquivo JSON: ótima para demonstrar, insuficiente para
  produção (sem transação nem concorrência). O próximo passo seria SQLite.
- Autenticação de demonstração: senha em texto puro no JSON e token sem
  expiração. Todos os dados são fictícios; produção exigiria hash de senha,
  expiração de token e HTTPS.
- A espera estimada é pessoas na frente × duração média do profissional —
  ordem de grandeza, não promessa.
- Sem grade de horários por profissional e sem prioridade legal na fila
  (idoso, gestante), que num sistema real precisam de modelagem própria.

## Próximos passos que eu faria

1. Notificação quando faltarem 2 pessoas para a vez do paciente.
2. Grade de disponibilidade por profissional (dias/horários de atendimento).
3. SQLite no lugar do JSON e hash de senha.
4. Prioridade na fila conforme regra da clínica.

---

João Victor Rolim Fernandes — Dev e Analista de Processos e Dados, ADS em
curso (UNIFAP), Juazeiro do Norte/CE.
[LinkedIn](https://www.linkedin.com/in/jo%C3%A3o-victor-devfrontend/) ·
[GitHub](https://github.com/Jubit0)
