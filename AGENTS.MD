# AGENTS.md

## Projeto

CodeQuest is a web platform where programmers can acess to pratice their programming skills. So the main thing the users should do as soon as they log into the app is be able to answer some question about the tech stack they like. The result of the answers should be saved in some database ('I will define the database later and the cloud'). The app should have a good and youth energy in its design, make modern, simple and put some animations to make it smooth transaction in the components of the interface. The colors for fonts, backgrounds should have something to do with youth, energy and modernity. The font should remember programming and IT in some way. And finally make it easy to use, it should have a few functionalities at first like sidebar, navbar, go back button, users page, report.

## Comandos

```bash
npm install          # instala dependências
npm run dev          # servidor com hot-reload (tsx watch) + pino-pretty — http://localhost:3333
npm run build        # compila com tsup (ver 'Gotchas')
npm run start        # roda o build de produção (node dist/server.cjs)
npm run lint         # ESLint (flat config com type-checking)
npm run lint:fix     # corrige lint automaticamente
npm run format       # formata tudo com Prettier
npm run format:check # verifica formatação (Prettier)
npm test             # roda a suíte de testes (vitest) uma única vez
npm run test:watch   # roda os testes em modo watch
npx vitest run src/config/env.test.ts  # roda apenas um arquivo de teste
```

> ⚠️ **Regra obrigatória**: sempre que um comando for **inserido, alterado ou removido** — seja no `package.json` ou em qualquer outra ferramenta/atalho do projeto — atualize **o** `README.md` e esta seção de comandos do `AGENTS.md` no mesmo commit/PR. O README deve refletir com precisão o que cada comando faz e o artefato que produz (ex.: `npm start` roda `node dist/server.cjs`). O inverso também vale: nunca remover um script do `package.json` sem removê-lo de ambos.

## Estrutura (monolito modular)

```
src/
  server.ts         # bootstrap: cria o app, registra módulos, escuta na porta (env.PORT)
  app.ts            # buildApp(): cria o Fastify, registra plugins, rotas e o Swagger
  config/
    env.ts          # carrega e valida variáveis de ambiente (dotenv + zod)
    env.test.ts     # testes unitários da validação de env
    swagger.ts      # configuração do OpenAPI + UI em /docs (desligado em produção)
  constants/
    routes.ts       # ROUTES: todas as URLs de endpoints (fonte única de verdade)
  docs/            # documentação OpenAPI de cada rota, separada do código
    schemas.ts      # schemas de erro compartilhados (ErrorResponse, ValidationError)
    *.docs.ts       # schemas OpenAPI das rotas de cada módulo (health, users, auth, preferences)
  modules/          # um módulo por domínio/feature
    <modulo>/
      routes.ts     # declara as rotas + validação (JSON Schema do Fastify)
      controller.ts # recebe a request, chama o service, monta a resposta HTTP
      service.ts    # regra de negócio
      repository.ts # acesso a dados (banco, filas, APIs externas)
      types.ts      # tipos/entidades do módulo
  shared/           # código reutilizável entre módulos (utils, erros, middlewares)
```

Regra do monólito modular: **cada pasta tem uma responsabilidade clara** e nenhum arquivo acumula dois papéis. Em módulos simples, camadas intermediárias podem ser omitidas — o requisito é responsabilidade definida, não ter todas as camadas. Um módulo não deve conhecer a implementação interna de outro; importe só o que ele expõe.

## Documentação da API (Swagger)

A documentação OpenAPI é gerada a partir dos `schema` das rotas (tags, summary, body, response) e fica disponível em **`/docs`** com a UI interativa do Swagger. Ela é registrada em `src/config/swagger.ts` e **só é ativada quando `NODE_ENV !== 'production'`**.

- Toda rota nova deve declarar `schema: { tags, summary, body, response }` para aparecer documentada.
- As URLs dos endpoints vêm sempre de `ROUTES` (`src/constants/routes.ts`) — nunca escreva o caminho como string literal.
- A documentação OpenAPI de cada rota fica em `src/docs/<modulo>.docs.ts` (ou `src/docs/health.docs.ts` para as rotas raiz), **separada do código das rotas**. Importe o schema e passe em `{ schema: ... }` no registro da rota.
- Schemas de erro compartilhados ficam em `src/docs/schemas.ts` e são referenciados com `{ $ref: 'ErrorResponse#' }` / `{ $ref: 'ValidationError#' }`.
- O Swagger **precisa ser registrado antes das rotas** (dentro de `buildApp()`), senão as rotas não são capturadas.

## Diretrizes de arquitetura e código

- **Sempre sugira remover código morto/inútil ou refatorar** código existente quando encontrar oportunidades (duplicação, funções sem uso, complexidade desnecessária) — DRY e SOLID na medida do possível, sem perder o foco da tarefa atual.
- **SOLID na medida do possível**: aplique quando tornar o código mais claro (ex.: injeção simples de dependências nos services), sem over-engineering.
- **TypeScript sempre**: todo código novo deve ser tipado. `strict` está ativo; evite `any` (warning no lint) e casts desnecessários.
- **Erros HTTP específicos**: trate erros de forma específica e retorne a resposta adequada — `400` validação, `401/403` autenticação, `404` não encontrado, `409` conflito, `422` regra de negócio, `500` inesperado. Use o `setErrorHandler` do Fastify para dar um formato padrão de erro e **nunca** vaze stack trace em respostas.
- **Validação de entrada**: use JSON Schema nas rotas (o Fastify retorna `400` automaticamente) em vez de validar manualmente no controller.
- **Variáveis de ambiente**: sempre definidas no schema zod de `src/config/env.ts`; novas variáveis exigem atualização do schema e do `.env.example`. O valor (ex.: `env.PORT`) é tipado e validado em tempo de execução.
- **Rotas como plugins**: registre rotas/hooks como plugins do Fastify (encapsulamento) — facilita testes e isolamento entre módulos.
- **Logs**: use sempre `app.log` (pino), nunca `console.log` (lint emite warning).
- **Async**: handlers e hooks assíncronos devem tratar as próprias promessas — `no-floating-promises` e `no-misused-promises` são erro no lint.
- **Commits**: Conventional Commits — `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `perf:`, `style:`, `build:`, `ci:`. Mensagens curtas e no imperativo (ex.: `feat: adiciona rota de listagem de usuários`).
- **Sugestão de commit ao finalizar**: sempre que concluir com sucesso uma modificação na codebase, sugira ao usuário uma mensagem de commit **em inglês** no padrão Conventional Commits (`feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `style`, `build`, `ci`), curta e no imperativo (ex.: `feat: add random question endpoint`). Sugira a mensagem — não faça o commit por conta própria, a menos que o usuário peça.
- **Formatação**: sem ponto e vírgula, aspas simples, printWidth 100, EOL **LF** (forçado por `.gitattributes` e VS Code).

## O que NÃO fazer

- **Não instale dependências de terceiros sem antes perguntar** ao usuário.
- **NUNCA altere o schema do banco de dados fora do drizzle**: é proibido rodar `CREATE`/`ALTER`/`DROP` manualmente (SQL direto via psql, pgAdmin, script node-pg ou similar) para ajustar o schema — inclusive para "resolver" uma migration pendente. Toda mudança de schema **deve** passar por: (1) ajustar `src/db/schema.ts`; (2) `npx drizzle-kit generate` (gera a migration versionada em `drizzle/`); (3) `npx drizzle-kit migrate` (aplica e registra em `__drizzle_migrations`). Se o histórico do banco divergir do diretório `drizzle/` (ex.: migration pendente), rode o `drizzle-kit migrate` e trate o conflito com uma migration — nunca edite o banco à mão.
- **Não desative, remova ou comente um teste antigo** para fazer uma nova feature passar — testes existentes são a especificação do comportamento esperado.
- Não edite arquivos gerados (saída de build) nem arquivos de ambiente (`.env`).

## Critérios de pronto (Definition of Done)

O código só é considerado pronto quando:

- Passa em `npm run lint` e `npm run format:check` (ESLint + Prettier).
- **Toda funcionalidade nova tem um teste unitário novo** cobrindo o comportamento esperado (framework: vitest).
- **Todos os testes passam** (`npm test`).
- `npm run build` termina sem erros.

## Gotchas

- **Testes com dotenv**: `src/config/env.ts` roda o `process.exit` em caso de env inválido — mantenha a validação testável na função pura `parseEnv` e não nos efeitos de módulo.
- **Build gera bundle único**: `npm run build` (tsup) gera `dist/server.cjs` (CJS, bundle único consolidando o grafo de imports de `src/server.ts`). O `npm start` executa exatamente esse arquivo — se o pipeline de build mudar, alinhe os dois.
