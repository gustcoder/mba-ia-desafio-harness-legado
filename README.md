# 🚀 Desafio MBA Engenharia de Software com IA - Full Cycle

![Status](https://img.shields.io/badge/Status-Concluido-green?style=for-the-badge&logo=github)
![IA](https://img.shields.io/badge/Focus-AI%20Engineering-blueviolet?style=for-the-badge&logo=openai)
![FullCycle](https://img.shields.io/badge/School-FullCycle-yellow?style=for-the-badge)

# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano,
atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma (Postgres) e o worker de triagem, que roda em processo separado.
- `web/`: front em React + Vite.
- `blackbox/`: suíte caixa-preta da API, que é o contrato HTTP.
- `kit-gates/`: kit que testa os gates plantando violações.

Agentes de código: comecem pelo [AGENTS.md](AGENTS.md).

## :arrow_forward: Como rodar

**Pré-requisitos:** Linux ou macOS (no Windows, use o WSL), Node.js 22 ou superior, Docker com `docker compose` e Git.
Nada mais precisa estar instalado: as dependências do projeto são instaladas pela subida.

| Comando (na raiz) | O que faz |
|---|---|
| `npm run up` | Sobe esta cópia inteira: instala as dependências (`npm ci`), sobe o Postgres dela, aplica as migrations, carrega a seed, sobe a API, o worker e o front em segundo plano e ativa o hook do Git. Pode ser rodado de novo sem derrubar: o que está no ar continua e a seed não duplica. |
| `npm run down` | Derruba só o que a subida desta cópia iniciou (front, worker, API e o container do Postgres). O banco e os anexos ficam guardados para a próxima subida. `npm run down -- --volumes` apaga também os dois. |
| `npm run gates` | Roda todas as verificações (G1 a G10, R1 e R2) e lista as violações. Sai com código diferente de zero se alguma falhar. |

No fim, a subida informa o que essa cópia está usando:

```text
Balcão no ar (cópia copia-a-2abdcb)
  API:      http://localhost:4001   (saúde: http://localhost:4001/api/health)
  Front:    http://localhost:5174
  Banco:    postgresql://balcao:balcao@localhost:5433/balcao_copia_a_2abdcb   (container do projeto balcao-copia-a-2abdcb)
  Anexos:   /caminho/da/copia/.balcao/uploads
  Logs:     /caminho/da/copia/.balcao/logs
  IA:       fake
```

As portas partem de 4000 (API), 5173 (front) e 5432 (Postgres) e avançam até achar uma livre. A 3000 nunca é usada.
Elas ficam gravadas em `.balcao/state.env` e se repetem nas próximas subidas. Os logs de cada processo ficam em `.balcao/logs/`.

**Testes:**

- unitários (sem banco): `cd api && npm test`;
- caixa-preta (com a cópia no ar): `cd blackbox && npm ci && API_URL=<URL da API informada pela subida> npm test`;
- integração (fora dos critérios): `cd api && npm run test:integration`. Eles usam o banco `balcao_test`, que precisa
  ser criado no Postgres da cópia (`docker compose -p <projeto> exec db psql -U balcao -d postgres -c "CREATE DATABASE balcao_test"`, com o projeto informado pela subida)
  e migrado com `DATABASE_URL=<DATABASE_URL_TEST do api/.env> npx prisma migrate deploy`.

**IA:** o padrão é o modo fake (`AI_MODE=fake` no `api/.env`), que classifica por palavras-chave e não precisa de chave.
Para usar a OpenAI, ponha `AI_MODE=openai` e `OPENAI_API_KEY` no `api/.env` e rode `npm run up` de novo:
a subida só reescreve as chaves da cópia (banco, porta, anexos, CORS) e preserva as demais.

## :key: Contas da seed

| Perfil | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## :lock: Gates

`npm run gates` roda as verificações em paralelo, sem parar na primeira falha. Ele mostra o detalhe de cada uma
(linha, mensagem) e termina com a lista de violações, uma por linha, no formato `ID arquivo` (para dependência
ou export sem uso, com o nome no fim):

```text
Violações (3):
G4 api/src/http/routes/stats.ts
G10 api/package.json left-pad
R1 web/src/pages/LinkSuporte.tsx
```

| ID | Regra | Ferramenta |
|:---:|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` de cada pacote |
| G2 | Lint sem erro nem warning (variável/import sem uso, `any` explícito etc.) | ESLint + typescript-eslint (`eslint.config.mjs`), `--max-warnings 0`, com `noInlineConfig`, mais uma busca por comentários de supressão em `api/src` e `web/src` |
| G3 | Testes unitários da API (`api/src/**/*.test.ts`) passam | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint `no-restricted-syntax` (pega `process.env`, `process['env']`, `globalThis.process.env`, `const { env } = process`, `import { env } from 'node:process'` e as formas equivalentes de `import.meta.env`) |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, inclusive `import type` | dependency-cruiser com `tsPreCompilationDeps: true` (enxerga `import type`, `export type ... from` e `import('x')` em tipo) |
| G7 | O pacote `openai` só é importado em `api/src/integrations/` | dependency-cruiser |
| G8 | Nada em `web/` importa de `api/`, inclusive `import type` | dependency-cruiser |
| G9 | Nenhum import circular em `api/src/` nem em `web/src/` | dependency-cruiser (`circular: true`, inclusive ciclos só de tipo) |
| G10 | Nenhum arquivo, export (inclusive de tipo) ou dependência declarada sem uso | knip (`knip.json`, workspaces `api`, `web` e a raiz) |
| R1 | Nenhum endereço fixo (`localhost`, `127.0.0.1`, porta em URL, pasta em `/tmp`) em `api/src` e `web/src` fora de `config/` | ESLint `no-restricted-syntax` |
| R2 | No front, chamada HTTP (`fetch`, `XMLHttpRequest`, `axios` e afins) só em `web/src/api/` | ESLint `no-restricted-syntax` |

**Regras próprias:**

- **R1, sem endereço fixo.** O Balcão "achava que era a única cópia no mundo". O CORS aceitava só
  `http://localhost:5173`, o front tinha `http://localhost:4000` repetido em três arquivos e os anexos iam para
  `/tmp/balcao/uploads`, compartilhado por todas as cópias. Qualquer endereço fixo fora de `config/` volta a quebrar
  a segunda worktree. A regra obriga o valor a vir da configuração que o `npm run up` preenche por cópia.
- **R2, HTTP só em `web/src/api/`.** A tela de detalhe do chamado fazia `fetch` por conta própria e montava a URL da
  API sozinha. Por isso a URL estava duplicada, sem o tratamento de erro e de token do `apiFetch`. Com a regra,
  toda conversa com a API passa pela camada `web/src/api/`.

**Como aplicar os exemplos de violação das regras próprias.** Os exemplos ficam versionados no formato do kit, em
`kit-gates/violacoes/R1-*` e `kit-gates/violacoes/R2-*`. Com o `git status` limpo e as dependências instaladas:

```bash
bash kit-gates/verificar.sh . "npm run gates" R1
bash kit-gates/verificar.sh . "npm run gates" R2
```

O kit copia cada exemplo para dentro de `api/src` ou `web/src`, roda os gates, confere que eles falham com a linha
`R1 <arquivo>` ou `R2 <arquivo>` e desfaz tudo. Para olhar à mão, copie um `.modelo` para o caminho indicado sem o
sufixo `.modelo` (ex.: `kit-gates/violacoes/R2-a-fetch-na-pagina/arquivos/web/src/pages/ContadorPage.tsx.modelo` vira
`web/src/pages/ContadorPage.tsx`) e rode `npm run gates`.

**Hook do Git:** `.githooks/pre-commit` roda os gates completos, incluindo tipos (G1) e lint (G2), e bloqueia o commit
se algum falhar. O `npm run up` ativa o hook com `git config core.hooksPath .githooks`, então num clone novo ele já
vale depois da primeira subida.

## :balance_scale: Decisões

**Como as cópias foram isoladas.**

- **Identidade:** cada cópia é identificada pelo nome da pasta mais um hash curto do caminho absoluto
  (ex.: `copia-a-2abdcb`). Isso vale para clones e para worktrees.
- **Banco:** um container Postgres por cópia. O `docker-compose.yml` é o mesmo, mas a subida usa um nome de projeto
  próprio (`-p balcao-<cópia>`) e preenche a porta e o nome do banco. Cada cópia tem container, volume e banco
  próprios (`balcao_<cópia>`), e o `down` de uma não toca o container da outra.
- **Portas:** primeira livre a partir de 4000, 5173 e 5432, gravada em `.balcao/state.env`. A subida também evita as
  portas já gravadas pelas outras worktrees do repositório, mesmo que estejam derrubadas.
- **Anexos:** `.balcao/uploads` dentro da própria cópia (ignorado pelo Git), passado à API por `UPLOAD_DIR`.
- **Worker:** cada cópia sobe o seu, apontando para o próprio banco.
- **Front ↔ API:** o front recebe `VITE_API_URL` com a porta da API da cópia, e a API recebe `CORS_ORIGIN` com a
  porta do front da cópia. Os dois valores passaram a vir só de `config/`.
- **Processos:** sobem em segundo plano, cada um no seu grupo de processos. O `down` encerra o grupo inteiro
  (npm → tsx → node) só desta cópia.
- **Idempotência:** a seed faz upsert das contas pelo e-mail e só cria os chamados de exemplo se eles ainda não
  existirem. A subida só reinstala dependências quando o lockfile muda, e reaproveita os processos que estão no ar
  e respondendo.
- **Scripts:** a subida e a derrubada são scripts Node só com módulos nativos (`scripts/up.mjs`, `scripts/down.mjs`).
  Rodam num clone limpo e não dependem de `make`, `setsid` nem de nada além de Node, Docker e Git.
- **Fim de linha:** um `.gitattributes` força LF, para os scripts não quebrarem em máquinas com `core.autocrlf=true`.

**Como as violações que já existiam foram corrigidas.** As regras foram escritas primeiro, e o código foi corrigido
guiado pela saída dos gates, sem supressão e sem excluir arquivo das verificações. A suíte caixa-preta
(51 testes) continuou passando.

- **G4 (rotas falando com o banco):** foi criado `api/src/container.ts` como composition root. Ele liga a config, os
  repositórios e as integrações aos services, e as rotas só usam services. Stats, health, sugestão de resposta e
  triagem ganharam services próprios (`StatsService`, `HealthService`, `ReplySuggestionService`, `TriageService`).
  As consultas foram para `repositories/`.
- **G6 (serviço que conhecia o Express):** o `HttpError` virou `AppError` em `api/src/domain/errors.ts`, e o
  `errorHandler` de `http/` traduz para o mesmo `{"error", "message"}`. O upload recebe o usuário e o arquivo puro
  (`UploadedFile`) em vez do `Request`. O diretório de anexos é injetado no service.
- **G5:** foi criado `api/src/config/app.ts` (porta, segredo do JWT, modo da IA, anexos, CORS, intervalo do worker),
  com os mesmos defaults de antes, e `web/src/config/env.ts`.
- **G7:** a rota de sugestão deixou de instanciar a OpenAI e passou a usar `suggestReply` de `integrations/`, com o
  texto de prompt que a rota já usava.
- **G8:** o front deixou de importar tipos de `api/src/domain` e passou a ter os seus em `web/src/api/tickets.ts`.
- **G9:** `formatTicketRef` foi para `domain/`, o que quebrou o ciclo `ticket-service` ↔ `notification-service`.
- **G2:** os `any` foram trocados por tipos de domínio (`User`, `Reply`, `Attachment`, `TicketWithDetails`), por
  `unknown` com estreitamento e por uma augmentation tipada de `req.user`. Os `catch (err)` sem uso viraram `catch {}`.
- **G10:** saíram `api/src/utils/legacy-sla.ts`, `calculateSlaDeadline`, `formatCurrency` e exports usados só
  internamente, além das dependências `lodash` (API) e `axios` (front). O CLAUDE.md antigo mandava "usar axios",
  mas o front nunca usou. Os lockfiles foram editados só nas entradas removidas.
- **Seed:** passou a ser idempotente.

**O que mudou na documentação para agentes.**

- **CLAUDE.md:** o antigo mentia. Mandava rodar `npm run migrate` (não existe), pôr testes em `api/tests/` (ficam em
  `api/src/**/*.test.ts`), usar `any` para "não travar a entrega", usar axios e nunca mudar as portas 4000, 5173 e 5432
  (o que impede duas cópias). Ele foi substituído por um ponteiro para o `AGENTS.md`.
- **AGENTS.md:** índice com menos de 60 linhas, com subir, derrubar, gates, contas, regras de camada e onde está o
  detalhe. Todo comando e todo caminho citado existe e foi executado.
- **Regras aprendidas:** o `AGENTS.md` ganhou as regras que vieram dos erros da sessão: rodar o kit depois de mexer em
  config de gate, nunca pular o hook e conferir o lockfile depois de `npm install`/`uninstall`.

## :record_button: Registro de incidentes

Os erros que os agentes cometeram durante este trabalho, e a mudança no harness que cada um gerou, estão em
[docs/incidentes.md](docs/incidentes.md).

## :x: Problemas comuns

- **A subida diz que o Docker não responde:** inicie o Docker (no WSL, o Docker Desktop com a integração do WSL
  ligada) e rode `npm run up` de novo.
- **Quero ver por que um processo caiu:** veja `.balcao/logs/api.log`, `worker.log` e `web.log`.
- **Chamado fica "Em triagem" para sempre:** o worker caiu. Veja o `worker.log` e rode `npm run up`, que sobe de
  novo só o que estiver fora do ar.
- **Erro de CORS no navegador:** abra o front pela URL `http://localhost:<porta>` informada pela subida (e não por
  `127.0.0.1`).
- **Quero começar do zero esta cópia:** `npm run down -- --volumes` e depois `npm run up`.

## :mag: Evidências
Cópia A (rodando como Admin)
<img width="1913" height="416" alt="image" src="https://github.com/user-attachments/assets/4639ba73-12cc-4d5e-b8cb-b46e65596e7a" />

Cópia B (rodando como Atendente)
<img width="1908" height="399" alt="image" src="https://github.com/user-attachments/assets/a08104ea-807d-4d8f-ba8a-60c51f94ccb9" />

Cópia C (rodando como Cliente)
<img width="1909" height="327" alt="image" src="https://github.com/user-attachments/assets/22a74a07-5cc4-4464-90f4-7b8d5578edc9" />

Gates OK

<img width="592" height="325" alt="image" src="https://github.com/user-attachments/assets/ccca81f0-23fe-4d03-a546-87d48a71c309" />




