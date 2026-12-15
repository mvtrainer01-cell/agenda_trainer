# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versões seguem [SemVer](https://semver.org/lang/pt-BR/).

## [0.7.1] - 2026-12-15

### Corrigido
- **Mesmo celular reservava duas vezes a mesma aula** (outro aparelho ou depois de "Não sou eu"). A regra RN-07 agora confere pelo celular: `book_class` e `join_waitlist` devolvem `PHONE_ALREADY_BOOKED` ("Este celular já tem reserva nesta aula") e `promote_waitlist` pula quem já está reservado com o mesmo celular. Migração `20261215000004_one_booking_per_phone.sql` (sem comandos destrutivos; reservas repetidas que já existem não são mexidas).

## [0.7.0] - 2026-12-15

### Adicionado
- **Primeiro acesso: "Aula experimental" ou "Já sou aluno".** Na primeira reserva, abaixo do celular, a pessoa marca uma das duas (obrigatório). Se o celular já é cadastrado (outro aparelho ou cadastro do admin), as opções não aparecem. Na chamada do admin, a primeira reserva de quem marcou "Aula experimental" aparece com a etiqueta **aula experimental**. Migração `20261215000003_student_first_access.sql`:
  - `profiles.student_type` (`experimental` | `aluno`);
  - `is_phone_registered(celular)`: só verdadeiro/falso, liberada para visitante;
  - `save_student_identity(nome, celular, tipo)` passa a ser a função usada pelo app. `save_my_identity` continua (versões antigas do app) e só repassa para a nova;
  - `normalize_phone`: regra única do celular, interna (fora da API).
- **Máscara no celular**: só números, no máximo 11, formatando enquanto digita (`(11) 98765-4321`).
- **Relatório de acessos dos alunos** (`tools/acessos-alunos.html`, fora do app): login de admin, atividade por dia e lista de alunos com último uso. Migração `20261215000002_admin_access_report.sql` (`admin_access_report`, só admin).

### Alterado
- **Salvar regras** fica sempre liberado; sem mudanças, avisa "As regras já estão salvas".

### Corrigido
- **Admin saía da conta sozinho.** Quando a renovação da sessão falhava por rede (celular voltando do bloqueio, aba parada, recarga no meio da renovação), o app entendia "ninguém logado" e mostrava o login, embora a sessão continuasse salva. Agora isso vira "tente de novo" e o painel aberto não é fechado. A mesma falha podia fazer o aluno parecer não identificado e criar outra sessão, separando-o das reservas: corrigido também.

## [0.6.4] - 2026-12-15

### Alterado
- **Prazo para cancelar** em meias horas (30 min, 1h, 1h30... até 48h). O botão anda de 30 em 30 min e o aluno vê "até 1h30 antes do início". Migração `20261215000001_cancel_deadline_half_hours.sql` (`cancel_deadline_hours` vira `numeric(4,1)`, só múltiplos de 0,5).

### Corrigido
- **Salvar regras** dava "Algo deu errado" com a lista de espera desligada: o Supabase recusa `DELETE` sem `WHERE` (pg_safeupdate). Migração `20261215000000_fix_settings_safeupdate.sql`.

## [0.6.3] - 2026-12-02

### Alterado
- Hospedagem passa da Vercel para o **Cloudflare Pages**. Endereço: **https://mvagenda.pages.dev**. Passo a passo em [docs/DEPLOY.md](docs/DEPLOY.md).
  - `wrangler.jsonc`: projeto `mvagenda`, publica `dist/`; o Pages devolve o `index.html` em qualquer caminho (`/admin`);
  - `public/_headers`: mesmas regras de cache do `vercel.json` (`no-store` fora de `/assets`, cache imutável em `/assets`);
  - `npm run deploy` = build + `wrangler pages deploy --branch main`. As variáveis do build ficam em `.env.production.local` (ignorado pelo git).
- A Vercel continua no ar por enquanto (`vercel.json` mantido) até o endereço novo ser divulgado.

### Adicionado
- `supabase/scripts/limpar_aulas.sql`: apaga aulas, grade, modalidades, locais, reservas e alunos, mantendo a equipe do painel. Roda no SQL Editor.
- `supabase/scripts/grade_mv_trainer.sql`: grade real da MV Trainer (local MV Trainer; Funcional, Funcional Soccer, Musculação e HIIT) e geração das aulas. Pode rodar mais de uma vez.

## [0.6.2] - 2026-12-02

### Corrigido
- Versão antiga presa no navegador. Causa: o service worker guardava o `index.html` e respondia toda abertura com essa cópia. Agora:
  - a página é buscada na rede a cada abertura/refresh (NetworkFirst; cópia só sem internet) e não entra no precache;
  - cada build publica `/version.json`; o app compara com a versão embutida (ao abrir, ao voltar para a aba e a cada 5 min) e, se mudou, **apaga o cache do app e recarrega** (`src/app/appUpdate.ts`);
  - `vercel.json`: `no-store` para tudo fora de `/assets`, cache longo (imutável) só para `/assets`;
  - versões antigas dos arquivos são apagadas ao atualizar (`cleanupOutdatedCaches`).

## [0.6.1] - 2026-12-01

### Corrigido
- Cards das listas da gestão cortados: a classe `.bar` colidia com a barra de ocupação do app do aluno (agora `mg-accent`).
- O app passa a se atualizar sozinho quando sai uma versão nova (antes o navegador mostrava a versão em cache até a visita seguinte). Confere atualizações a cada 30 min enquanto está aberto.

### Alterado
- Grade semanal: filtro por modalidade (vale para todos os dias).
- Removida a tela "Feriados e exceções" da Gestão. Cancelar, reativar e ajustar uma aula continua em Aulas → Gerenciar aula. Fechar um dia inteiro e criar aula extra ficam só no banco (`admin_close_day`, `admin_create_extra_session`).
- Login: botão de olho para mostrar/esconder a senha (`shared/ui/PasswordInput`), também no primeiro acesso.
- Removido o "Aviso no app" (tela da Gestão e faixa no topo da agenda). O campo continua no banco, sem uso.
- Login: botão "Primeiro acesso (tenho um código)" e texto deixando claro que sem código não se entra.

## [0.6.0] - 2026-12-01

Gestão completa pelo administrador ([docs/ADMIN-GESTAO.md](docs/ADMIN-GESTAO.md)).

### Adicionado
- Painel com abas **Aulas | Alunos | Gestão** (admin) e acesso de **professor** (só aulas e chamada).
- **Equipe:** convite por código de primeiro acesso, papéis, desativar, código de nova senha, excluir acesso.
- **Locais**, **modalidades** e **grade semanal** editáveis. Mudanças refazem as aulas futuras sem reserva; as com reserva são mantidas e o admin é avisado.
- **Feriados e exceções:** fechar a academia num dia, cancelar/reativar aula, aula extra, ajustar vagas/local/professor de uma aula.
- **Reservas pelo admin:** cancelar (sem prazo), reservar em nome do aluno, mover para outra aula.
- **Alunos:** busca, ficha (plano, validade, presença, faltas, histórico), bloqueio.
- **Regras configuráveis:** prazo de cancelamento, semanas visíveis, fechamento antes do início, limite por dia, lista de espera, penalidade por falta, mostrar professor.
- **Aviso no topo do app**, **relatórios** (ocupação, horários mais cheios, faltas), **planilha CSV** e **histórico** de ações.
- App do aluno: aula cancelada com motivo, reserva cancelada pela academia em Minhas aulas, fila de espera, aviso do admin.

### Banco
- Migração `20261201000000_admin_management.sql` (+ testes `supabase/tests/management.db.test.mjs`). Professor e local das aulas passam a ser referências (`coach_id`, `location_id`).

## [0.5.3] - 2026-12-01

### Removido
- Nome do professor(a) não aparece mais em nenhuma tela (agenda, reserva, minhas aulas e painel do admin). O campo continua no banco, sem uso na interface.

## [0.5.2] - 2026-12-01

Base de produção limpa, pronta para testes reais.

### Alterado
- Professor(a) e local vazios deixam de aparecer na tela (sem "·" solto). Nova função `joinMeta` em `src/shared/format.ts`.
- `supabase/seed.sql`: modalidades sem nomes de professor de exemplo.

### Banco (produção)
- Migração `admin_attendance` aplicada (painel do admin).
- Login anônimo ativado, rate limit ajustado e admin cadastrado em `staff`.

## [0.5.1] - 2026-11-30

Produção ligada ao banco real (Supabase `agenda_trainer`), sem dados de teste.

### Corrigido
- O deploy de produção anterior foi gerado antes de as variáveis do Supabase existirem na Vercel e por isso rodava em modo `mock`. Novo deploy com `VITE_DATA_SOURCE=supabase`.

### Documentação
- `docs/SUPABASE.md`: checklist de produção, ref do projeto oficial e a migração de retenção, que faltava na lista de migrações.

## [0.5.0] - 2026-11-27

Painel do administrador (RN-18 a RN-21), fiel ao mock "Admin Agenda". O admin é o único usuário com login.

### Adicionado
- **Botão "Admin"** no topo do app (celular: à esquerda da logo; computador: na barra do topo), que leva a `/admin`.
- **Login do admin** com e-mail e senha. No mock: `admin@mvtrainer.com` / `admin123`.
- **Aulas e presenças:** semana (passada, atual e próxima) com total de reservas por dia; resumo do dia (aulas, reservas e %, presenças); filtros por modalidade; aulas com ocupação, situação (Agendada, Em andamento, Encerrada, Chamada X/Y) e avulsos.
- **Lista de chamada:** presentes × lista, vagas livres ou "acima da capacidade", busca, marcar/desmarcar todos, abas Todos/Vieram/Faltaram, check de presença por toque e "Salvar chamada".
- **Adicionar pessoa** que chegou sem reserva: nome, telefone opcional, tipo (avulso, experimental, aluno), "já marcar como presente" e aviso de capacidade. Pessoas adicionadas podem ser removidas.
- Banco (nova migração `20261127000001_admin_attendance.sql`): `staff`, `is_admin()`, `bookings.attended`, `walk_ins` e funções `admin_*`, todas protegidas por `assert_admin()`. Mais 20 testes no `test:db`.
- Domínio do admin (`domain/admin.ts`) e mock do admin, com testes.
- `vercel.json` para abrir `/admin` direto em produção.

### Alterado
- Pessoas adicionadas pelo admin ocupam vaga também na agenda do aluno (mock e Supabase).
- Mocks do aluno e do admin compartilham a base em `data/mock/mockStore.ts`.
- Conversão de erros do Supabase extraída para `data/supabase/supabaseErrors.ts`.

## [0.4.0] - 2026-11-27

Banco publicado no Supabase (projeto `agenda_trainer`) com a migração inicial e o seed.

### Adicionado
- **Retenção de 2 meses:** função `purge_old_records(p_months default 2)` apaga as aulas com mais de 2 meses, e as reservas delas caem junto. Roda todo dia às 00:30 (Brasília) pelo `pg_cron`.
- **Visão `admin_bookings`:** reserva + nome e celular do aluno + aula (data, horário, modalidade, professor, local), para o admin consultar o que foi salvo pelo painel do Supabase. Alunos não têm acesso.
- Testes do banco para a retenção e para as permissões da visão do admin. O teste agora aplica todas as migrações da pasta, em ordem.

### Alterado
- Visitante sem sessão (`anon`) não tem mais nenhum privilégio em `profiles` e `bookings` (antes o RLS só devolvia zero linhas). Corrige o teste "anon não lê perfis", que falhava.

## [0.3.0] - 2026-11-26

Decisão do produto: **o aluno não tem login**. Só o administrador terá login (área do admin, próxima etapa).

### Adicionado
- **Identificação na primeira reserva:** o painel de confirmação pede nome completo e celular com DDD, com validação e mensagens no próprio campo. Os dados ficam salvos no aparelho. Nas próximas reservas aparece "Reservando como **Nome** · Alterar".
- Regras de identificação em `domain/identity.ts` (normalização, validação, formatação do celular), com testes.
- Perfil mostra nome e celular, ou "Você ainda não se identificou". Botão **"Não sou eu"** desconecta o aparelho.
- **Logo da academia** (MV Trainer · Método Derrete) centralizada no topo: no celular, numa linha acima da saudação (52px, "Baixar app" à direita); no computador, no centro da barra do topo (54px), entre as abas e o aluno. Arquivo `public/logo.png` (branca, fundo transparente, 10 KB), componente `app/BrandLogo.tsx`.
- Banco: coluna `profiles.phone`, função `save_my_identity` e erro `IDENTITY_REQUIRED` em `book_class`. Novos erros: `INVALID_NAME`, `INVALID_PHONE`.
- Testes do banco para agenda pública, identificação e RLS de perfis. O stub agora tem os privilégios padrão do Supabase.

### Alterado
- A agenda abre direto, sem nenhuma tela antes. No Supabase, é lida com a chave pública (`anon`), e a sessão **anônima** do aparelho só é criada na primeira reserva.
- Migração inicial ajustada (ainda não aplicada em nenhum projeto): políticas de leitura do catálogo e das aulas para `anon`; sem gatilho de perfil automático.
- Painel inferior rola por dentro quando o conteúdo é alto (formulário com o teclado aberto).

### Removido
- Tela de login, `AuthService`, `AuthProvider` e botão "Sair".
- Aluno fixo do mock ("Mariana Souza") e o botão "Limpar reservas do mock" (substituído por "Não sou eu").

## [0.2.0] - 2026-11-26

### Adicionado
- **Layout de site no computador** (largura ≥ 900px): barra do topo com marca, abas, contador e aluno; conteúdo centralizado (até 1080px); semana em card; aulas e reservas em grade de 2 colunas; painel de reserva como janela centralizada; aviso (toast) centralizado embaixo.
- **Etiqueta "Baixar app"** no cabeçalho do celular:
  - Android/Chrome: abre a instalação nativa do PWA (`beforeinstallprompt`).
  - iPhone, ou navegador sem instalação nativa: painel com o passo a passo (Safari → Compartilhar → Adicionar à Tela de Início). No iPhone fora do Safari, avisa para abrir no Safari.
  - Some no computador e quando o app já está instalado.
- Detecção de plataforma testada (`features/install/platform.test.ts`).

### Alterado
- O celular ocupa a tela toda em qualquer largura até 899px. A moldura de celular e a barra de status simulada do mock foram removidas, porque o computador agora tem o layout de site.
- `BottomSheet` renderiza via portal no `<body>`, com posição fixa. Funciona igual a partir de qualquer componente.
- Estilos do painel de reserva isolados em `.class-sheet`. Seletores globais (`header`, `nav`) trocados por classes (`.app-header`, `.bottom-nav`, `.topbar`).

## [0.1.0] - 2026-11-26

Primeira versão do app do aluno, fiel ao mock "Agenda academia" e pronta para o Supabase.

### Fundação
- Projeto React 19 + TypeScript 7 (estrito) + Vite 8.
- PWA instalável: manifest, ícones (Android, iOS e maskable), service worker com atualização automática. Só os arquivos do app ficam em cache; dados sempre vêm da rede.
- Layout mobile first com áreas seguras (notch e barra de gestos). No desktop, mantém a moldura de celular do mock.
- Camada de dados com contrato único (`AgendaRepository`) e duas implementações: **mock** (localStorage, igual ao protótipo) e **Supabase**. A escolha é feita por `VITE_DATA_SOURCE`.
- Lib do Supabase carregada sob demanda: o bundle inicial caiu de 145 KB para 88 KB (gzip).

### Agenda
- Seletor de semana (atual e próxima) com dias de segunda a sábado, hoje pré-selecionado, dias passados esmaecidos e ponto verde nos dias com reserva.
- Filtros por modalidade, mostrando só as do dia (no sábado, só HIIT).
- Cards com horário, duração, professor, local, vagas, barra de ocupação e estados "Reservar", "Reservado", "Lotada" e "Encerrada".
- Destaque com 3 vagas ou menos, contador de aulas com vagas e avisos fixos.

### Reserva e cancelamento
- Painel de confirmação com data, horário, professor, local, vagas e aviso de não recorrência.
- Cancelamento até 2h antes. Depois disso, aviso de prazo encerrado.
- Mensagens do sistema conforme o documento de regras. Erros do servidor traduzidos.

### Minhas aulas
- "Próximas aulas" com cancelar, "Já realizadas" sem ações, estado vazio com "Ver agenda" e contador na aba.

### Perfil
- Nome, plano e validade, aulas na semana, total de reservas e resumo das regras.
- Mock: "Limpar reservas do mock". Supabase: "Sair".

### Login (modo Supabase)
- Login por e-mail e senha. O cache é limpo ao sair.

### Banco (Supabase)
- Tabelas `modalities`, `schedule_templates`, `class_sessions`, `profiles` e `bookings`.
- Funções `list_classes`, `list_my_bookings`, `book_class` e `cancel_booking`, com todas as regras e trava contra overbooking.
- RLS em todas as tabelas: aluno lê só os próprios dados e não grava direto.
- Realtime de ocupação.
- Seed com a grade do mock.

### Qualidade
- 30 testes de regras e repositório (Vitest) e 21 testes do banco (PGlite).
- `npm run check` roda tipos, lint e todos os testes.
- Documentação: README, arquitetura, rastreabilidade das RNs, guia do Supabase e padrões de código.
