# invest-dashboard-api (Cloudflare Worker)

Proxy seguro entre o dashboard e o MongoDB Atlas. O frontend nunca fala
direto com o Mongo — só chama estes endpoints.

## Endpoints

| Método | Rota            | Auth | Descrição |
|--------|-----------------|------|-----------|
| GET    | `/api/health`   | não  | Testa conectividade com o Atlas (`{ ok, mongo, latencyMs }`) |
| GET    | `/api/resumo`   | sim  | Visão geral: patrimônio investido, dividendos totais, posição atual por ticker, evolução mensal |
| GET    | `/api/movimentos` | sim | Lista de movimentos (filtros: `ticker`, `category`, `type`, `sold`, `from`, `to`, `limit`) |
| GET    | `/api/dividendos` | sim | Lista de dividendos (filtros: `ticker`, `from`, `to`, `limit`) |

`/api/resumo`, `/api/movimentos` e `/api/dividendos` exigem
`Authorization: Bearer <google_id_token>`.

## Decisões técnicas (por quê)

- **Driver nativo do MongoDB, não a Data API.** A Atlas Data API foi
  descontinuada pela MongoDB (fim em 30/09/2025), então não é mais opção.
  Em vez disso, o Worker usa o driver oficial `mongodb` com o flag
  `nodejs_compat` — a Cloudflare implementou `node:net`/`node:tls` o
  suficiente para o driver funcionar (suporte estável desde jan/2025,
  `compatibility_date >= 2024-12-05`).
- **Connection string "standard", não `+srv`.** Workers rodam num runtime
  onde a resolução de registros DNS `SRV` (usada por `mongodb+srv://`) não é
  garantida. No Atlas, vá em **Connect → Drivers** e use a opção de
  connection string "standard" (`mongodb://host1,host2,host3/...`), não a
  `+srv`.
- **Uma conexão por requisição.** O runtime de Workers não deixa reusar uma
  conexão TCP entre requisições diferentes ("Cannot perform I/O on behalf of
  a different request"), então cada request abre e fecha seu próprio
  `MongoClient`. Para o volume de um dashboard pessoal isso é aceitável; se a
  latência incomodar, o próximo passo é mover a conexão para um Durable
  Object (mantém o socket vivo entre requisições).
- **"Patrimônio" = capital líquido investido (custo), não valor de mercado.**
  Não há cotação atual no banco — os cálculos em `/api/resumo` somam
  `compras - vendas` (convertendo USD→BRL pelo `usd_rate` do próprio
  movimento, quando presente). Plugar uma API de cotações para marcar a
  mercado é uma evolução natural, não implementada aqui.
- **Lista de usuários autorizados no Mongo, não fixa no código.** O Worker
  verifica o ID token do Google (assinatura, issuer, audience) e depois
  confere se o email existe e está ativo na collection `users` — assim dá
  para liberar/revogar acesso sem novo deploy.

## Setup

### 1. Instalar dependências

```bash
cd worker
npm install
```

### 2. Login na Cloudflare

```bash
npx wrangler login
```

### 3. Pegar a connection string "standard" no Atlas

Atlas → Database → Connect → Drivers → copie a connection string e troque
`mongodb+srv://` por uma lista explícita de hosts (o próprio Atlas oferece
essa opção alternativa na mesma tela, ou use `mongosh`/`nslookup -type=SRV`
para resolver os hosts manualmente). Use o usuário `dashboard-readonly`.

### 4. Configurar o secret da connection string

```bash
npx wrangler secret put MONGODB_URI
# cole a connection string "standard" quando solicitado
```

### 5. Ajustar `wrangler.toml`

- `MONGODB_DB_NAME`: nome do banco no Atlas (default `invest`).
- `GOOGLE_CLIENT_ID`: Client ID OAuth do Google (crie em
  [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials),
  tipo "Web application"; será usado pelo frontend com o Google Identity
  Services para gerar o ID token que o Worker valida).
- `ALLOWED_ORIGIN`: domínio do frontend (para CORS). Em dev local,
  `http://localhost:3000`.

### 6. Popular a collection `users` no Atlas

Insira o email autorizado (mesmo banco usado pelo Worker):

```js
db.users.insertOne({ email: "mateusgdm.claude@gmail.com", active: true })
```

### 7. Rodar localmente

```bash
npm run dev
curl http://localhost:8787/api/health
```

### 8. Deploy

```bash
npm run deploy
```

### 9. Testar em produção

```bash
curl https://invest-dashboard-api.<seu-subdominio>.workers.dev/api/health

# rotas autenticadas (token vem do Google Identity Services no frontend)
curl https://invest-dashboard-api.<seu-subdominio>.workers.dev/api/resumo \
  -H "Authorization: Bearer <google_id_token>"
```

## Próximos passos

1. Frontend consumindo `/api/resumo`, `/api/movimentos`, `/api/dividendos`.
2. Botão "Sign in with Google" (Google Identity Services) no frontend, que
   gera o ID token enviado como `Authorization: Bearer`.
3. Atualizar `ALLOWED_ORIGIN` no `wrangler.toml` para o domínio final do
   frontend antes do deploy de produção.
