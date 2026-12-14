# Deploy (Cloudflare)

O app é um site estático: o build do Vite (`dist/`) fica hospedado no **Cloudflare Pages** (sem código de servidor). O banco e o login continuam no **Supabase**.

| Item | Valor |
| --- | --- |
| Conta Cloudflare | conta da MV Trainer (login com `npx wrangler login`) |
| Projeto (Pages) | `mvagenda` (branch de produção `main`) |
| Endereço atual | https://mvagenda.pages.dev |
| Configuração | [`wrangler.jsonc`](../wrangler.jsonc) e [`public/_headers`](../public/_headers) |

## Publicar uma versão nova

```bash
npm run check    # tipos, lint, testes e testes do banco
npm run deploy   # build + wrangler pages deploy
```

O `deploy` faz `npm run build` e envia a pasta `dist/` com `wrangler pages deploy --branch main` (produção). Só os arquivos alterados sobem. A saída mostra também um endereço só daquele deploy (`https://<id>.mvagenda.pages.dev`).

### Variáveis do build

O Vite grava as variáveis **no build**, então elas precisam existir na máquina que roda o `npm run deploy`. Ficam em `.env.production.local`, que o git ignora:

```bash
VITE_DATA_SOURCE=supabase
VITE_SUPABASE_URL=https://ivtvkjencpxdavyugrtu.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...   # Supabase → Project Settings → API Keys
```

São valores públicos: vão no JavaScript do site. **Nunca** coloque a chave `service_role`/secret aqui.

Para conferir: o JavaScript publicado deve conter `ivtvkjencpxdavyugrtu.supabase.co`. Se faltar a variável, o build sai em modo `mock` (dados de demonstração).

## Como o Cloudflare serve o app

| Regra | Onde | Por quê |
| --- | --- | --- |
| Caminho sem arquivo (`/admin`, refresh em qualquer tela) devolve o `index.html` | Padrão do Pages quando não existe `404.html` | O app tem duas rotas (`/` e `/admin`) resolvidas pelo React |
| Tudo fora de `/assets` sai com `no-cache, no-store, must-revalidate` | `public/_headers` | Página, `sw.js`, manifest e `version.json` sempre na versão nova |
| `/assets/*` sai com cache de 1 ano (`immutable`) | `public/_headers` (`! Cache-Control` remove a regra geral antes) | O nome desses arquivos muda a cada build |

Somadas ao service worker e ao `version.json` (ver [CHANGELOG 0.6.2](../CHANGELOG.md)), essas regras fazem cada deploy chegar aos aparelhos sem limpar o cache na mão.

Conferência rápida depois de um deploy:
```bash
curl -sI https://mvagenda.pages.dev/admin   # 200 e no-store
curl -s  https://mvagenda.pages.dev/version.json
```

## Primeira configuração (já feita)

1. Criar a conta em https://dash.cloudflare.com/sign-up (plano gratuito).
2. `npx wrangler login` → autorizar no navegador. `npx wrangler whoami` mostra a conta.
3. Criar o projeto no **Pages clássico**: `npx wrangler pages project create mvagenda --production-branch main --force`.
   - O `--force` só é necessário nessa criação: sem ele, o wrangler 4.170 cria um Worker, cujo endereço é sempre `<app>.<conta>.workers.dev`. Só o Pages dá o endereço curto `mvagenda.pages.dev`.
   - Depois de criado, os deploys vão direto para o Pages (sem `--force`).
4. `npm run deploy`.

## Próximos passos

- **Domínio próprio:** Cloudflare → Workers & Pages → `mvagenda` → Custom domains → Set up a custom domain.
- **Deploy automático pelo GitHub (opcional):** hoje o deploy é pelo terminal (`npm run deploy`). O Pages só liga ao GitHub em projetos criados pelo painel com "Connect to Git"; para isso seria preciso recriar o projeto pelo painel (build `npm run build`, saída `dist`, as três variáveis acima).
- **Desligar a Vercel:** só depois de divulgar o endereço novo. Então apagar `vercel.json`, a pasta `.vercel/` e o projeto na Vercel.

## Trocar de endereço apaga os dados do aparelho

O navegador guarda tudo **por endereço**. Ao passar a usar um endereço novo:
- o app instalado precisa ser instalado de novo;
- o aluno informa nome e celular de novo na próxima reserva, e as reservas feitas pelo endereço antigo não aparecem em "Minhas aulas" (continuam no banco e aparecem para o admin);
- a equipe faz login de novo no `/admin`.

Por isso vale fixar o endereço definitivo (de preferência com domínio próprio) **antes** de divulgar para os alunos.
