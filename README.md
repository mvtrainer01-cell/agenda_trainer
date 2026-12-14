# Agenda de Aulas — MV Trainer

PWA mobile first para o aluno reservar vagas nas aulas da academia, uma aula por vez, sem recorrência, e painel do administrador para a lista de chamada.
A interface reproduz o mock "Agenda academia", e as regras seguem o documento **Regras de Negócio – Agenda de Aulas (App do Aluno)**.

| | |
| --- | --- |
| **Aluno** | Agenda · Minhas aulas · Perfil. **Sem login:** nome e celular são pedidos na primeira reserva |
| **Admin** (`/admin`) | Botão "Admin" no topo → login (e-mail e senha) → aulas e presenças · lista de chamada · adicionar pessoa sem reserva |
| **Layout** | Celular: mobile first, com etiqueta "Baixar app" (PWA). Computador (≥ 900px): layout de site. |
| **Stack** | React 19 · TypeScript 7 (estrito) · Vite 8 · TanStack Query 5 · vite-plugin-pwa · Supabase |
| **Testes** | Vitest (regras e repositório) + PGlite (migração e regras do banco) |
| **Deploy** | Cloudflare Pages · https://mvagenda.pages.dev · ver [DEPLOY](docs/DEPLOY.md) |

## Começando

Requisito: **Node 22 ou superior**.

```bash
npm install
cp .env.example .env.local     # por padrão usa dados simulados (mock)
npm run dev                    # http://localhost:5173
```

O app roda de duas formas, escolhidas por `VITE_DATA_SOURCE` no `.env.local`:

| Modo | Para que serve | Precisa de |
| --- | --- | --- |
| `mock` (padrão) | Desenvolver a interface sem backend. Igual ao protótipo: ocupação simulada e reservas salvas no navegador. Admin de demonstração: `admin@mvtrainer.com` / `admin123`. | nada |
| `supabase` | Banco real e vagas em tempo real. | `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` (ver [docs/SUPABASE.md](docs/SUPABASE.md)) |

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Checa os tipos e gera `dist/` (inclui service worker e manifest do PWA) |
| `npm run preview` | Serve o build de produção localmente |
| `npm run typecheck` | Checagem de tipos |
| `npm run lint` | Lint (oxlint) |
| `npm test` | Testes de regras de negócio e do repositório mock |
| `npm run test:db` | Roda a migração SQL num Postgres em memória e testa as regras do banco |
| `npm run check` | Tudo acima, menos o build. **Rode antes de cada commit/PR.** |

## Estrutura

```
src/
├── domain/      Regras de negócio puras (sem React, sem banco). Testadas.
├── data/        Acesso a dados: interface única + implementações mock e Supabase
├── queries/     Hooks de dados (React Query): o que as telas usam para ler/gravar
├── features/    Telas, uma pasta por funcionalidade
│   ├── agenda/       semana, filtros, cards de aula
│   ├── booking/      painel de confirmar/cancelar reserva + nome e celular
│   ├── my-classes/   Minhas aulas
│   ├── profile/      Perfil
│   ├── install/      etiqueta "Baixar app" (instalação do PWA)
│   └── admin/        painel do administrador (carregado só em /admin)
├── shared/      Componentes e utilitários reaproveitáveis (toast, bottom sheet...)
├── app/         Casca do app: abas, cabeçalho, navegação
├── config/      Leitura e validação do .env
└── styles/      Tokens de cor e CSS base (portados do mock)
supabase/
├── migrations/  Estrutura do banco, regras (funções) e segurança (RLS)
├── seed.sql     Grade inicial (exemplo do mock)
└── tests/       Teste da migração com PGlite
docs/            Documentação técnica
```

## Documentação

- [Arquitetura](docs/ARQUITETURA.md): camadas, fluxo de dados e decisões técnicas.
- [Regras de negócio no código](docs/REGRAS-DE-NEGOCIO.md): onde cada RN está implementada e testada, e as diferenças em relação ao mock.
- [Supabase](docs/SUPABASE.md): como criar o banco e ligar o app.
- [Deploy](docs/DEPLOY.md): como publicar no Cloudflare (`npm run deploy`).
- [Padrões de código](docs/PADROES-DE-CODIGO.md): protocolo de desenvolvimento e checklist de PR.
- [CHANGELOG](CHANGELOG.md): o que mudou em cada versão.

## Instalação do app (PWA)

No celular aparece a etiqueta **"Baixar app"** no cabeçalho:
- **Android (Chrome):** abre a instalação nativa.
- **iPhone:** mostra o passo a passo do Safari. A Apple não permite instalar por botão.

A instalação nativa só existe em **HTTPS** (ou `localhost`). Testando pelo IP da rede local (`http://192.168...`), a etiqueta mostra o passo a passo, e o celular pode não oferecer "Instalar app". Para testar a instalação de verdade, use o endereço publicado (ver [DEPLOY](docs/DEPLOY.md)).

## Solução de problemas

**Testes falham com `Vitest failed to find the current suite` ou `Cannot read properties of undefined (reading 'config')` no Windows.**
O terminal abriu a pasta com a letra do drive minúscula (`c:\...`). Abra com `C:\` maiúsculo (`cd C:\Users\...\mv_agenda`) e rode de novo. É uma limitação conhecida do Vitest no Windows.

**`npm audit` mostra 4 avisos moderados.**
Vêm de `workbox-build` (`glob`/`minimatch`), usado só no build para gerar o service worker. Não fazem parte do código entregue ao aluno. A correção sugerida (`--force`) rebaixa o vite-plugin-pwa para uma versão incompatível. Acompanhar novas versões do plugin.
