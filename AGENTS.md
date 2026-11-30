# AGENTS.md: Balcão

Central de chamados: `api/` (Express + Prisma + Postgres e o worker de triagem), `web/` (React + Vite),
`blackbox/` (suíte que é o contrato HTTP da API). Visão para humanos: `README.md`.

## Subir, derrubar, verificar
- `npm run up`: sobe ESTA cópia (Postgres próprio, migrations, seed, API, worker, front e hook do Git).
  É idempotente e a saída informa as URLs, o banco e a pasta de anexos. Estado em `.balcao/state.env`, logs em `.balcao/logs/`.
- `npm run down`: derruba só esta cópia. Com `npm run down -- --volumes`, apaga também o banco e os anexos dela.
- `npm run gates`: roda tudo sem parar na primeira falha e termina com uma linha `ID arquivo` por violação.
  O hook `.githooks/pre-commit` roda os gates em todo commit.
- `bash kit-gates/verificar.sh . "npm run gates"`: planta violações e confere se os gates barram (exige git status limpo).
  Para uma regra só, acrescente o ID no fim (ex.: `R1`). Rode o kit sempre que mexer em config de gate.
- Testes unitários: `cd api && npm test`. Caixa-preta: `cd blackbox && npm ci && API_URL=<URL da API> npm test`,
  onde `<URL da API>` é a linha "API:" da saída do `npm run up` (ex.: `http://localhost:4000`).

## Contas da seed
| Perfil | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Regras de camada (barradas pelos gates)
- `api/src/http/` (rotas, middlewares) usa services de `api/src/container.ts`. Nunca `@prisma/client` nem `repositories/` (G4).
- `api/src/services/` guarda as regras de negócio, sem `express`, `multer` ou `http/`, nem por `import type` (G6). Erros: `AppError` (`api/src/domain/errors.ts`).
- `api/src/repositories/` é o único lugar do Prisma. `api/src/integrations/` é o único lugar do pacote `openai` (G7).
- `process.env` só em `api/src/config/` e `import.meta.env` só em `web/src/config/` (G5).
- `web/` nunca importa de `api/` (G8). No front, HTTP só em `web/src/api/` (R2).
- Endereço fixo (localhost, porta, `/tmp`) só em `config/` (R1). Sem ciclo de import (G9), sem `any` (G2), sem arquivo, export ou dependência sem uso (G10).

## Regras de trabalho
- Corrija a violação, não esconda: nada de `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` nem exclusão em config de gate.
- Nunca pule o hook (`--no-verify`, `-c core.hooksPath=...`). Se o gate está errado, conserte o gate e rode o kit.
- Dependências: instale com `npm ci`. Depois de `npm install`/`uninstall`, confira o diff do `package-lock.json` e desfaça a reescrita de metadados.
- Não mude a API HTTP (rotas, corpos, status, códigos): a suíte `blackbox/` tem que passar. A IA fica em modo fake (`AI_MODE=fake`).
- Não renomeie nem mova as pastas fixas: `api/src/{config,domain,http,services,repositories,integrations}`,
  `api/src/main.ts`, `api/src/jobs/triage-worker.ts`, `web/src/`, `web/src/main.tsx`.
- Testes unitários ficam ao lado do código (`api/src/**/*.test.ts`) e rodam sem banco.
- Nada de porta fixa nem de matar processo de outra cópia: as portas vêm do `npm run up`.

## Onde está o detalhe
- Gates: `scripts/gates.mjs` (orquestra), `eslint.config.mjs` (G2, G5, R1, R2), `.dependency-cruiser.cjs` (G4, G6 a G9), `knip.json` (G10).
- Subida: `scripts/up.mjs`, `scripts/down.mjs`, `scripts/lib/copia.mjs` e `docker-compose.yml`.
- Config: `api/src/config/` (`app.ts`, `env.ts`) e `web/src/config/env.ts`. Composition root: `api/src/container.ts`.
- Exemplos de violação, inclusive das regras próprias: `kit-gates/violacoes/`.
- Decisões e tabela dos gates: `README.md`. Erros que agentes já cometeram: `docs/incidentes.md`.
