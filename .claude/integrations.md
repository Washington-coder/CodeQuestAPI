# CodeQuestAPI: integrações, banco e contratos

Referência do backend (Fastify 5, Drizzle ORM, PostgreSQL 17, Zod 4). O frontend fica no projeto irmão `CodeQuest`, que tem seu próprio `.claude/integrations.md`.

Última conferência com o código: 2026-12-24. Se este arquivo divergir do código, vale o código. Atualize este documento junto com qualquer mudança de rota, schema, DTO ou integração externa.

## Visão geral

| Integração      | Direção        | Onde                                         | Status                                           |
| --------------- | -------------- | -------------------------------------------- | ------------------------------------------------ |
| PostgreSQL      | API → banco    | `src/db/`                                    | Ativa                                            |
| Google OAuth    | API → Google   | `src/modules/auth/google-oauth.ts`           | Ativa                                            |
| OpenRouter      | API → LLM      | `src/modules/questions/openrouter.client.ts` | Ativa                                            |
| Frontend (REST) | frontend → API | `src/modules/*/*.routes.ts`                  | Ativa em todas as rotas de usuário e de questões |
| Swagger UI      | dev → API      | `src/config/swagger.ts`, em `/docs`          | Ativa quando `NODE_ENV !== 'production'`         |

## Endpoints

URLs definidas em `src/constants/routes.ts`. Base local: `http://localhost:3333`. A API não usa prefixo `/api`.

| Método | Rota                     | Auth | Entrada               | Sucesso                                    | Erros                             |
| ------ | ------------------------ | ---- | --------------------- | ------------------------------------------ | --------------------------------- |
| GET    | `/`                      | Não  | nenhuma               | 200 `{ message }`                          | nenhum específico                 |
| GET    | `/health`                | Não  | nenhuma               | 200 `{ status, banco }`                    | 500                               |
| POST   | `/users`                 | Não  | `CreateUserBody`      | 201 `UserResponse`                         | 400, 409                          |
| POST   | `/auth/login`            | Não  | `LoginSchemaBody`     | 200 `LoginResponse`                        | 400, 401                          |
| GET    | `/auth/google/callback`  | Não  | query `code`          | 302 para o frontend                        | 400, 401                          |
| PUT    | `/users/me/preferences`  | JWT  | `SavePreferencesBody` | 200 `SavePreferencesBody`                  | 400, 401                          |
| GET    | `/questions/random`      | JWT  | query `difficulty?`   | 200 `QuestionResponse`                     | 400, 401, 404, 429, 502, 503, 504 |
| POST   | `/questions/:id/answers` | JWT  | `CreateAnswerBody`    | 201 `AnswerResponse`; 200 se já respondida | 400, 401, 404                     |
| GET    | `/users/me/answers`      | JWT  | nenhuma               | 200 `AnswerListItem[]`                     | 401                               |

`ROUTES.USERS.ME` (`/users/me`) existe como constante, mas **nenhuma rota foi registrada** para ela.

### Autenticação

- Header: `Authorization: Bearer <token>`.
- Payload do JWT: `{ sub: string }`, em que `sub` é o `users.id`. Tipado em `src/types/fastify-jwt.d.ts`.
- Expiração: `JWT_EXPIRES_IN` (padrão `15m`). Não há refresh token nem logout.
- Rotas protegidas usam `onRequest: [app.authenticate]`. O id do usuário vem de `request.user.sub`.
- Falha: 401 `{ message: 'Token missing or invalid' }`.

### CORS

Configurado em `src/app.ts` com `origin: env.FRONTEND_URL` (uma única origem) e `methods: GET, HEAD, POST, PUT, PATCH, DELETE`. A lista é explícita porque o padrão do `@fastify/cors` 11 libera só `GET, HEAD, POST`, e o navegador bloqueia os demais no preflight. Ainda não há rotas `PATCH` nem `DELETE`. Coberto por `src/tests/cors.integration.test.ts`.

## Banco de dados

Fonte da verdade: `src/db/schema.ts`. Conexão em `src/db/index.ts` com o driver `postgres` (postgres-js). Banco local no `docker-compose.yml`.

Nunca altere o schema com SQL manual. Edite `schema.ts`, rode `npx drizzle-kit generate` e depois `npx drizzle-kit migrate`.

### `users`

| Coluna          | Propriedade TS | Tipo        | Nulo | Padrão / restrição          |
| --------------- | -------------- | ----------- | ---- | --------------------------- |
| `id`            | `id`           | `uuid`      | Não  | PK, `gen_random_uuid()`     |
| `name`          | `name`         | `text`      | Não  |                             |
| `email`         | `email`        | `text`      | Não  | UNIQUE                      |
| `created_at`    | `createdAt`    | `timestamp` | Não  | `now()`                     |
| `password_hash` | `passwordHash` | `text`      | Sim  | nulo em contas só do Google |
| `google_id`     | `googleId`     | `text`      | Sim  | UNIQUE; `sub` do Google     |

### `user_preferences` (1:1 com `users`)

| Coluna               | Propriedade TS      | Tipo        | Nulo | Padrão / restrição                      |
| -------------------- | ------------------- | ----------- | ---- | --------------------------------------- |
| `user_id`            | `userId`            | `uuid`      | Não  | PK e FK → `users.id`, ON DELETE CASCADE |
| `languages`          | `languages`         | `text[]`    | Não  | `{}`                                    |
| `frameworks`         | `frameworks`        | `text[]`    | Não  | `{}`                                    |
| `focus`              | `focus`             | `text[]`    | Não  | `{}`                                    |
| `interface_language` | `interfaceLanguage` | `text`      | Não  |                                         |
| `updated_at`         | `updatedAt`         | `timestamp` | Não  | `now()`; renovado no upsert             |

### `questions`

| Coluna          | Propriedade TS | Tipo      | Nulo | Padrão / restrição                     |
| --------------- | -------------- | --------- | ---- | -------------------------------------- |
| `id`            | `id`           | `uuid`    | Não  | PK, `gen_random_uuid()`                |
| `content_hash`  | `contentHash`  | `text`    | Não  | UNIQUE; evita questões duplicadas      |
| `statement`     | `statement`    | `text`    | Não  |                                        |
| `options`       | `options`      | `text[]`  | Não  | 4 itens (validado pelo Zod)            |
| `correct_index` | `correctIndex` | `integer` | Não  | 0 a 3 (validado pelo Zod)              |
| `explanation`   | `explanation`  | `text`    | Não  |                                        |
| `difficulty`    | `difficulty`   | `text`    | Não  | `easy`, `medium`, `hard` (Zod)         |
| `topic`         | `topic`        | `text`    | Não  |                                        |
| `language`      | `language`     | `text`    | Não  | linguagem de programação, não o idioma |

`questions` é um cache global, compartilhado entre os usuários. `content_hash` é o SHA-256 de `statement|options|correctIndex`.

Os valores de `focus`, `interface_language` e `difficulty` são garantidos só na aplicação: no banco são `text`, sem enum nem CHECK.

### `user_seen_questions` (N:N entre `users` e `questions`)

| Coluna        | Propriedade TS | Tipo        | Nulo | Padrão / restrição                     |
| ------------- | -------------- | ----------- | ---- | -------------------------------------- |
| `user_id`     | `userId`       | `uuid`      | Não  | FK → `users.id`, ON DELETE CASCADE     |
| `question_id` | `questionId`   | `uuid`      | Não  | FK → `questions.id`, ON DELETE CASCADE |
| `seen_at`     | `seenAt`       | `timestamp` | Não  | `now()`                                |

PK composta por `user_id` e `question_id`. Registra a questão **entregue**, não a resposta do usuário.

### `answers` (primeira resposta de cada usuário a cada questão)

| Coluna           | Propriedade TS  | Tipo          | Nulo | Padrão / restrição                     |
| ---------------- | --------------- | ------------- | ---- | -------------------------------------- |
| `id`             | `id`            | `uuid`        | Não  | PK, `gen_random_uuid()`                |
| `user_id`        | `userId`        | `uuid`        | Não  | FK → `users.id`, ON DELETE CASCADE     |
| `question_id`    | `questionId`    | `uuid`        | Não  | FK → `questions.id`, ON DELETE CASCADE |
| `selected_index` | `selectedIndex` | `integer`     | Não  | 0 a 3 (validado pelo Zod)              |
| `is_correct`     | `isCorrect`     | `boolean`     | Não  | calculado pela API                     |
| `answered_at`    | `answeredAt`    | `timestamptz` | Não  | `now()`                                |

UNIQUE em `user_id` e `question_id`: novas tentativas não são gravadas.

### Tipos inferidos

`User`, `NewUser`, `UserPreferences`, `NewUserPreferences`, `Question`, `NewQuestion`, `Answer` e `NewAnswer`, exportados de `src/db/schema.ts`. Os sem prefixo são linhas de SELECT; os `New*` são entradas de INSERT.

### Migrations (`drizzle/`)

| Arquivo                          | Mudança                                               |
| -------------------------------- | ----------------------------------------------------- |
| `0000_steady_franklin_storm.sql` | cria `users`                                          |
| `0001_regular_warbird.sql`       | adiciona `users.password_hash` (NOT NULL)             |
| `0002_regular_bloodstorm.sql`    | torna `password_hash` opcional e adiciona `google_id` |
| `0003_wealthy_nitro.sql`         | cria `user_preferences`                               |
| `0004_tearful_warpath.sql`       | cria `questions`                                      |
| `0005_cuddly_nick_fury.sql`      | cria `user_seen_questions`                            |
| `0006_lying_apocalypse.sql`      | cria `answers`                                        |

## DTOs

A entrada é validada duas vezes: pelo JSON Schema de `src/docs/*.docs.ts` (Fastify) e depois pelo Zod do módulo. As respostas não têm tipo TypeScript nomeado: os nomes `UserResponse`, `LoginResponse` e `QuestionResponse` só existem neste documento, e o formato real está no `response` de cada arquivo em `src/docs/`.

### Usuários (`src/modules/users/user.schema.ts`)

```ts
type CreateUserBody = {
  name: string // 1 a 100 caracteres
  email: string // e-mail válido
  password: string // mín. 8, com 1 número e 1 caractere especial (BR-01)
}

type UserResponse = { id: string; name: string; email: string }
```

E-mail repetido retorna 409 `{ message: 'Email já cadastrado' }`. A senha é gravada com bcrypt, 12 rounds.

### Login (`src/modules/auth/auth.schema.ts`)

```ts
type LoginSchemaBody = {
  email: string
  password: string // 1 a 100 caracteres
}

type LoginResponse = { token: string; user: UserResponse }
```

Usuário inexistente, senha errada e conta sem senha (só Google) retornam o mesmo 401. O cadastro (`POST /users`) não devolve token: é preciso fazer login em seguida.

### Preferências (`src/modules/preferences/preferences.schema.ts`)

```ts
type SavePreferencesBody = {
  languages: string[] // mín. 1
  frameworks: string[] // mín. 1
  focus: ('frontend' | 'backend' | 'fullstack' | 'data')[] // mín. 1
  interfaceLanguage: 'pt-BR' | 'en-US' | 'es-ES'
}
```

A resposta tem os mesmos quatro campos. A operação é um upsert por `user_id`.

### Questões (`src/modules/questions/questions.schema.ts`)

```ts
type Difficulty = 'easy' | 'medium' | 'hard'

// Contrato exigido da LLM
type QuestionOutput = {
  statement: string // 1 a 2000
  options: string[] // exatamente 4, cada uma com 1 a 500
  correctIndex: number // inteiro de 0 a 3
  explanation: string // 1 a 4000
  difficulty: Difficulty
  topic: string // 1 a 200
  language: string // 1 a 100
}

type QuestionResponse = QuestionOutput & { id: string }
```

`contentHash` não é exposto. A resposta já inclui `correctIndex` e `explanation`, ou seja, o gabarito chega ao cliente antes de o usuário responder.

### Respostas (`src/modules/answers/answers.schema.ts`)

```ts
type CreateAnswerBody = {
  selectedIndex: number // inteiro de 0 a 3
}

type AnswerResponse = {
  id: string
  questionId: string
  selectedIndex: number
  isCorrect: boolean
  answeredAt: string // ISO 8601
}

type AnswerListItem = Omit<AnswerResponse, 'questionId'> & { question: QuestionResponse }
```

Só a primeira resposta conta. Responder de novo devolve 200 com a resposta original. A listagem vem da mais recente para a mais antiga e **não tem paginação**.

### Erros (`src/docs/schemas.ts`)

```ts
type ErrorResponse = { message: string }
type ValidationError = { message: string }
```

O 400 pode vir do JSON Schema (`body/email must match format "email"`) ou do Zod (`password: Password must contain at least 1 number`). Quando várias regras do Zod falham, `formatZodError` (`src/shared/format-zod-error.ts`) junta as mensagens com `; `.

Erros não tratados usam o formato padrão do Fastify: `{ statusCode, error, message }`.

## Integrações externas

### Google OAuth

1. O frontend envia o usuário ao Google com `redirect_uri` apontando para `/auth/google/callback` desta API.
2. `exchangeCodeForToken(code)` faz POST em `https://oauth2.googleapis.com/token` e recebe `GoogleTokenResponse`.
3. `verifyGoogleToken(id_token)` valida o token com `google-auth-library`, usando `GOOGLE_CLIENT_ID` como audience.
4. A API busca o usuário por e-mail e o cria se não existir.
5. A API redireciona para `${FRONTEND_URL}?token=<jwt>`.

`GOOGLE_REDIRECT_URI` precisa ser idêntica à `NEXT_PUBLIC_GOOGLE_REDIRECT_URI` do frontend e à cadastrada no Google Cloud Console.

Tipos em `src/modules/auth/types/google-types.ts`:

```ts
interface GoogleTokenResponse {
  access_token: string
  expires_in: number
  id_token: string
  token_type: string
  refresh_token?: string
  scope: string
}
```

`GoogleUserInfo` só é usado por `getGoogleUserInfo()`, que nenhuma rota chama. `GoogleIdTokenPayload` não é usado: o código usa `TokenPayload` da biblioteca.

### OpenRouter

- `POST {OPENROUTER_API_URL}/chat/completions` com `response_format: json_schema` (strict). O JSON Schema é derivado do Zod `questionOutputSchema`.
- Parâmetros: `temperature: 0.7`, `max_tokens: 1000`, `provider.require_parameters: true`.
- Uma nova tentativa em 429 e 5xx. Timeout, erro de rede e 402 não são repetidos.

Fluxo de `GET /questions/random`:

1. Busca as preferências do usuário (404 se não houver).
2. Sorteia uma questão do banco **que o usuário ainda não recebeu**, com `language` igual a uma das linguagens dele (sem diferenciar maiúsculas) e, se informada, a `difficulty`.
3. Se não houver nenhuma, chama a LLM (pedindo para evitar os 20 últimos tópicos vistos), valida, normaliza e grava.
4. Registra a entrega em `user_seen_questions`.

Requisições simultâneas do mesmo usuário e dificuldade compartilham uma única geração. O controle fica em memória e vale para uma só instância.

| Erro interno                                         | HTTP |
| ---------------------------------------------------- | ---- |
| `UserPreferencesNotFoundError`                       | 404  |
| `OpenRouterRateLimitError`                           | 429  |
| `InvalidModelOutputError`, `OpenRouterUpstreamError` | 502  |
| `OpenRouterCreditsError`                             | 503  |
| `OpenRouterTimeoutError`                             | 504  |

Tipos em `src/modules/questions/types.ts`:

```ts
type OpenRouterMessage = { role: 'system' | 'user'; content: string }

type OpenRouterChatCompletion = {
  id: string
  choices: Array<{
    message: { role: string; content: string }
    finish_reason: string
  }>
}
```

## Variáveis de ambiente

Validadas em `src/env/env.ts`. A API encerra na inicialização se alguma for inválida.

| Variável                | Obrigatória | Padrão                         |
| ----------------------- | ----------- | ------------------------------ |
| `DATABASE_URL`          | Sim         |                                |
| `PORT`                  | Não         | `3333`                         |
| `JWT_SECRET`            | Sim         | mín. 32 caracteres             |
| `JWT_EXPIRES_IN`        | Não         | `15m`                          |
| `GOOGLE_CLIENT_ID`      | Sim         |                                |
| `GOOGLE_CLIENT_SECRET`  | Sim         |                                |
| `GOOGLE_REDIRECT_URI`   | Sim         |                                |
| `FRONTEND_URL`          | Não         | `http://localhost:3000`        |
| `OPENROUTER_API_KEY`    | Sim         |                                |
| `OPENROUTER_MODEL`      | Não         | `openai/gpt-4o-mini`           |
| `OPENROUTER_API_URL`    | Não         | `https://openrouter.ai/api/v1` |
| `OPENROUTER_TIMEOUT_MS` | Não         | `60000`                        |

## Pendências conhecidas

### Afetam a integração com o frontend

1. **O token vai na query string** no retorno do Google, podendo ficar em histórico e logs.
2. **O fluxo do Google não usa `state`**, que protege contra CSRF no login.

### Comportamento

3. **O cache ignora `interfaceLanguage`, `frameworks` e `focus`.** Um usuário `en-US` pode receber uma questão em português.
4. **`Retry-After` é lido como milissegundos**, mas o header vem em segundos. `Retry-After: 2` espera 2 ms.
5. **Conta existente que entra com Google não recebe `google_id`.** O vínculo é só pelo e-mail.

### Ainda não existe na API

- `GET /users/me`, leitura de preferências e listagem de usuários.
- Tabelas e rotas de quizzes, e o relatório (RF-14 a RF-24, exceto as respostas do modo livre).
- Questões dissertativas (RF-15).

### Divergências internas do repositório

- `npm start` executa `build/server.js`, mas o build descrito em `AGENTS.MD` gera `dist/server.cjs`.
- `AGENTS.MD` cita `src/config/env.ts`; o arquivo real é `src/env/env.ts`.
- `createUserService` (`user.service.ts`) não é usado pela rota, que repete a lógica.
