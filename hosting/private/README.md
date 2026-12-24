# Moat hospedado com login

O Cloudflare Worker serve o build privado do Moat. O login do GitHub dá acesso à conta configurada. O site lê a última coleta de mercado no próprio servidor e usa os rendimentos para **Preço** e **Pontuação final** e o valor de mercado para **Múltiplos**. A coleta e a entrega rodam no GitHub Actions do repositório privado.

## Implantação inicial

1. Execute `npm ci` e `npm run build:private` na raiz do projeto.
2. Copie `hosting/private/wrangler.jsonc` para `hosting/private/wrangler.local.jsonc`. Entre na conta Cloudflare com `npx wrangler@4.173.1 login` e faça o deploy inicial com `npx wrangler@4.173.1 deploy -c hosting/private/wrangler.local.jsonc`. O Wrangler provisiona o D1 e grava a referência na configuração local.
3. Registre um OAuth App no GitHub com a origem HTTPS do Worker como homepage e a URL `/auth/callback` dessa origem como callback.
4. Configure as variáveis no Worker com `wrangler secret put` ou pelo dashboard. Gere `SESSION_SECRET` e `MARKET_INGEST_TOKEN` separadamente com `openssl rand -hex 32`.

| Variável               | Valor                                    |
| ---------------------- | ---------------------------------------- |
| `APP_ORIGIN`           | Origem HTTPS do Worker, sem barra final  |
| `GITHUB_USER_ID`       | ID numérico da conta GitHub autorizada   |
| `GITHUB_CLIENT_ID`     | Client ID do OAuth App                   |
| `GITHUB_CLIENT_SECRET` | Client secret do OAuth App               |
| `SESSION_SECRET`       | Chave para assinar a sessão do navegador |
| `MARKET_INGEST_TOKEN`  | Chave da entrega do GitHub Actions       |

5. Aplique a migração com `npx wrangler@4.173.1 d1 migrations apply MARKET_DB --remote -c hosting/private/wrangler.local.jsonc`.
6. Com o código na `main` do Moat, instale `.github/workflows/publish-private-market.yml` na branch padrão de **Moat-Analytics-Dados**. Nesse repositório privado, configure a variável `MOAT_PRIVATE_HOST_URL` com a origem do Worker e o secret `MOAT_PRIVATE_INGEST_TOKEN` com a mesma chave da entrega. Use **Run workflow** uma vez para publicar o último lote validado. As próximas entregas partem da coleta agendada.

Para atualizar um Worker já implantado, execute `npm run build:private` e `npx wrangler@4.173.1 deploy -c hosting/private/wrangler.local.jsonc`, e depois publique o lote de novo com **Run workflow**. Um Worker anterior à página Múltiplos descarta o valor de mercado.

Guarde as credenciais nas configurações do Worker e do repositório privado. A entrega envia os rendimentos, o valor de mercado, a data do pregão e as datas contábeis usadas. O servidor preserva o último lote quando uma atualização falha.

O build privado fica em `apps/web/dist-private`. O GitHub Pages usa o build público de `apps/web/dist`.
