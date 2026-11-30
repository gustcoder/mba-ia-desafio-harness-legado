# Registro de incidentes

Erros reais de agentes durante a instalação do harness do Balcão. Cada um virou uma mudança no harness
(gate, hook, script ou documento) para não se repetir. O hash é o commit dessa mudança (`git show --stat <hash>`).

Agente usado: Claude Code (Claude Opus 5.5).

---

## 1. Uma opção da config desligou G6 e G7 sem aviso

- **O que aconteceu:** ao configurar o dependency-cruiser, o agente pôs `node_modules` em `options.exclude`
  para "não varrer dependências". O `exclude` também remove os pacotes como **destino** dos imports. Com isso,
  `import type { Request } from 'express'` em `services/` (G6) e `import OpenAI from 'openai'` na rota (G7)
  sumiram da saída. A ferramenta continuou rodando e não avisou nada: um gate verde que não barrava nada.
  O agente só percebeu porque comparou a saída com as violações que tinha visto lendo o código.
- **Mudança no harness:** o `exclude` agora pega só `dist/` (o `doNotFollow` já evita entrar em `node_modules`),
  com um comentário de alerta em `.dependency-cruiser.cjs`. O `AGENTS.md` passou a mandar rodar o
  `kit-gates/verificar.sh` sempre que alguém mexer em config de gate. Os casos de `import type`, `export type ... from`
  e `import('express')` inline foram testados com um kit de variantes.
- **Commits:** `b9c56c6` (config corrigida e comentada) e `f1b7541` (regra no `AGENTS.md`).

## 2. Scripts com CRLF quebrariam as worktrees

- **O que aconteceu:** o agente criou os arquivos do harness sem conferir o fim de linha. A máquina tinha
  `core.autocrlf=true` (comum no WSL), e o git avisou `LF will be replaced by CRLF`. Toda worktree nova sai com
  CRLF, e bash/sh com CRLF falham (`$'\r': command not found`). O próprio `kit-gates/verificar.sh` já estava em CRLF
  na cópia de trabalho.
- **Mudança no harness:** `.gitattributes` com `* text=auto eol=lf`. Toda cópia, clone ou worktree passa a sair
  com LF, independente da configuração global do git.
- **Commit:** `bdf696a`.

## 3. `npm uninstall` reescreveu o lockfile inteiro

- **O que aconteceu:** para remover o `lodash` (dependência sem uso, G10), o agente rodou `npm uninstall lodash`.
  O npm 11 removeu o pacote, mas também acrescentou `"peer": true` em dezenas de entradas que não tinham nada a ver.
  O diff do `api/package-lock.json` ficou com 51 linhas em vez de 7.
- **Mudança no harness:** o lockfile foi restaurado e só as entradas do pacote removido saíram. O `npm run up` instala
  com `npm ci`, que respeita o lockfile e nunca o reescreve. O `AGENTS.md` manda conferir o diff do lockfile
  depois de `npm install`/`uninstall`.
- **Commits:** `8fe826d` (subida com `npm ci`) e `f1b7541` (regra no `AGENTS.md`).

## 4. Curto-circuito pulou a escrita do `api/.env`

- **O que aconteceu:** no `scripts/up.mjs`, o agente escreveu `restartAll ||= writeApiEnv(appEnv)`. Num clone limpo,
  `restartAll` já era `true` (houve `npm ci`), então o `||=` nem chamou `writeApiEnv`. O `api/.env` não foi criado
  e o `prisma migrate deploy` falhou com `Environment variable not found: DATABASE_URL`. Num clone que já tinha
  `node_modules`, o erro não aparecia: só a primeira subida num clone limpo pegava.
- **Mudança no harness:** a escrita do `.env` virou uma chamada separada, com comentário explicando o porquê.
  A subida foi testada num clone novo (`git clone` numa pasta vazia), duas vezes seguidas, e numa worktree.
- **Commit:** `8fe826d`.

## 5. O agente pulou o hook de pre-commit

- **O que aconteceu:** para commitar os exemplos de violação das regras próprias (arquivos `.modelo`, que nenhuma
  ferramenta analisa), o agente usou `git -c core.hooksPath=/dev/null commit`, o que desligou o hook. O commit
  estava correto, mas o atalho, se repetido, permite commitar código que não passa nos gates.
- **Mudança no harness:** o `AGENTS.md` proíbe explicitamente pular o hook (`--no-verify`, `-c core.hooksPath=...`)
  e manda consertar o gate (e rodar o kit) quando ele estiver errado.
- **Commit:** `f1b7541`.
