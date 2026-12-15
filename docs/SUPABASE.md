# Supabase: configuração e deploy

Projeto de produção: **`agenda_trainer`** (ref `ivtvkjencpxdavyugrtu`). É o único banco do MV Agenda. Antes de qualquer mudança, confira que o ref na URL do painel é este.

## Checklist de produção

Para o link publicado funcionar de verdade (sem dados de teste):

| # | Onde | O que | Como conferir |
| --- | --- | --- | --- |
| 1 | Supabase → Authentication → Sign In / Providers | Ativar **Allow anonymous sign-ins** | `GET /auth/v1/settings` devolve `"anonymous_users": true` |
| 2 | Supabase → Authentication → Rate Limits | Sessões anônimas por IP: ~100/hora (todos no Wi-Fi da academia) | Painel |
| 3 | Supabase → Authentication → Users | Criar o admin (e-mail + senha forte, *Auto Confirm User*) | Painel |
| 4 | Supabase → SQL Editor | Aplicar as migrações que faltarem, em ordem (seção 2), e inserir o admin em `staff` (passo 3.2) | Gestão → Equipe abre no painel |
| 4b | Supabase → Authentication → Sign In / Providers → Email | **Confirm email desligado** (o professor entra logo após criar a senha com o código) | `GET /auth/v1/settings` devolve `"mailer_autoconfirm": true` |
| 5 | `.env.production.local` na máquina que faz o deploy ([DEPLOY](DEPLOY.md)) | `VITE_DATA_SOURCE=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Arquivo existe e o git o ignora |
| 6 | `npm run deploy` (Cloudflare Pages) | Novo deploy **depois** de mudar variáveis (o Vite grava os valores no build) | O JavaScript publicado contém `ivtvkjencpxdavyugrtu` |
| 7 | App publicado | Reservar uma aula, cancelar, entrar no `/admin` e abrir a chamada | Reserva aparece em `admin_bookings` |

Pendente antes de divulgar amplamente: captcha nas sessões anônimas (passo 3, item 2).

## 1. Criar o projeto

1. Em [supabase.com](https://supabase.com), crie um projeto. Região sugerida: **South America (São Paulo)**.
2. Guarde a senha do banco num lugar seguro.

## 2. Criar a estrutura do banco

**Opção A: painel (mais simples)**
1. Abra **SQL Editor**.
2. Cole e rode, **nesta ordem**, o conteúdo de:
   1. [`supabase/migrations/20261126000000_init_agenda.sql`](../supabase/migrations/20261126000000_init_agenda.sql) (app do aluno);
   2. [`supabase/migrations/20261127000000_retention_admin_view.sql`](../supabase/migrations/20261127000000_retention_admin_view.sql) (retenção de 2 meses e visão `admin_bookings`);
   3. [`supabase/migrations/20261127000001_admin_attendance.sql`](../supabase/migrations/20261127000001_admin_attendance.sql) (painel do admin);
   4. [`supabase/migrations/20261201000000_admin_management.sql`](../supabase/migrations/20261201000000_admin_management.sql) (gestão: equipe, locais, grade, exceções, alunos, regras, fila, relatórios; ver [ADMIN-GESTAO.md](ADMIN-GESTAO.md)).
3. Cole e rode [`supabase/seed.sql`](../supabase/seed.sql). Ajuste antes para a grade real da academia (RN-04).

**Opção B: Supabase CLI (recomendada quando o projeto crescer)**
```bash
npx supabase login
npx supabase init            # cria supabase/config.toml (mantém as pastas existentes)
npx supabase link --project-ref <id-do-projeto>
npx supabase db push         # aplica supabase/migrations
```
Rode o `seed.sql` pelo SQL Editor ou com `psql`.

> Antes de aplicar mudanças no banco, rode `npm run test:db`. Ele executa a migração num Postgres em memória e testa as regras.

## 3. Identificação do aluno (sem login)

O aluno **não faz login**. Como funciona:

1. A agenda abre direto, lida com a chave pública (papel `anon`).
2. Na primeira reserva, o aluno informa **nome e celular**. O app cria uma **sessão anônima** do Supabase Auth, que fica salva no aparelho, e grava os dados com `save_student_identity`. Se o celular ainda não é cadastrado (`is_phone_registered`), a pessoa marca **Aula experimental** ou **Já sou aluno** (`profiles.student_type`).
3. Daí em diante o aparelho já é reconhecido (`auth.uid()`), e o aluno só toca em "Reservar" e "Confirmar".

Para isso funcionar:

1. **Authentication → Sign In / Providers → "Allow anonymous sign-ins"**: ative.
2. **Recomendado em produção: captcha.** Qualquer pessoa com o link pode criar uma sessão anônima. Ative **Authentication → Attack Protection → CAPTCHA** (Cloudflare Turnstile é gratuito e invisível). O app ainda precisa enviar o token do captcha em `signInAnonymously({ options: { captchaToken } })`: é uma tarefa pendente, a fazer antes de divulgar o link.
3. Confira em **Authentication → Rate Limits** o limite de sessões anônimas por IP. O padrão é baixo para uma academia onde todos usam o mesmo Wi-Fi. Suba para algo como 100 por hora.

Para definir o plano de um aluno (opcional, informativo):
```sql
update public.profiles
   set plan_name = 'Plano Completo', plan_valid_until = '2026-12-31'
 where phone = '11987654321';
```

**Sessões anônimas que nunca reservaram** (pessoa que informou o nome mas desistiu, ou trocou de aparelho) ficam em `auth.users`. Não atrapalham, mas dá para limpar de tempos em tempos as que não têm reserva.

## 3.1. Reservas salvas e limpeza automática

- **Consultar as reservas (admin):** no painel do Supabase, abra **Table Editor → `admin_bookings`** ou rode no SQL Editor:
  ```sql
  select * from public.admin_bookings order by class_date desc, start_time;
  ```
  Mostra nome e celular do aluno, data, horário, modalidade, professor, local, quando reservou e se cancelou. Só o painel (service_role/postgres) lê esta visão; o app do aluno não tem acesso.
- **Retenção de 2 meses:** a migração `20261127000000_retention_admin_view.sql` agenda no `pg_cron` a função `purge_old_records(2)`, todo dia às 00:30 (Brasília). Ela apaga as aulas com mais de 2 meses e as reservas delas. Para rodar na hora: `select * from public.purge_old_records(2);`. Para mudar o prazo, troque o número no job (**Integrations → Cron**).

## 3.2. Criar o administrador

> Depois do primeiro admin, o resto da equipe é cadastrado **pelo app**: Gestão → Equipe → "+ Adicionar" gera um código de primeiro acesso.

O admin é o **único usuário com login**. Para criar:

1. **Authentication → Users → Add user → Create new user**: informe o e-mail e uma senha forte e marque *Auto Confirm User*.
2. No **SQL Editor**, dê o papel de admin:
   ```sql
   insert into public.staff (user_id, full_name, email, role)
   select id, 'Administrador', email, 'admin' from auth.users where email = 'email-do-admin@exemplo.com';
   ```
3. Pronto: no app, o botão **Admin** (topo) abre `/admin`, onde ele entra com esse e-mail e senha.

Para tirar o acesso: `delete from public.staff where user_id = '<id>';`. Sem linha em `staff`, o login é recusado ("Este usuário não tem acesso ao painel") e todas as funções `admin_*` respondem `NOT_ADMIN`.

> Não existe cadastro de admin pelo app, de propósito: ninguém consegue se promover a admin.

## 4. Ligar o app

Em **Project Settings → API**, copie a URL e a chave **pública** (publishable ou anon).

`.env.local`:
```env
VITE_DATA_SOURCE=supabase
VITE_SUPABASE_URL=https://<id>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<chave-publica>
```

> ⚠️ **Nunca** use a chave `service_role`/secret no front-end. Ela ignora todas as regras de segurança (RLS).

Rode `npm run dev`. A agenda deve abrir direto, e a primeira reserva pede nome e celular.

## 5. Realtime

A migração já adiciona `class_sessions` à publicação `supabase_realtime`. Confira em **Database → Publications** se a tabela aparece marcada.

## 6. Publicar

O site fica no Cloudflare. O passo a passo, as variáveis do build e as regras de cache estão em [DEPLOY.md](DEPLOY.md).

O app é uma única página com duas rotas (`/` e `/admin`). O Cloudflare Pages devolve o `index.html` para qualquer caminho, então abrir `/admin` direto (ou recarregar a página) funciona.

## 7. Tipos gerados (opcional, recomendado)

Hoje os formatos das respostas estão escritos à mão em `src/data/supabase/rows.ts`. Com o projeto criado, dá para gerar os tipos a partir do banco:
```bash
npx supabase gen types typescript --project-id <id> > src/data/supabase/database.types.ts
```
Depois, use `createClient<Database>(...)` em `client.ts` e troque os tipos de `rows.ts` pelos gerados.

## Referência rápida das funções do banco

| Função | Quem chama | O que faz |
| --- | --- | --- |
| `list_classes()` | app (também sem sessão) | Gera (se faltar) e lista as aulas da janela, com `booked_count` e `my_booking_id` |
| `save_student_identity(p_full_name, p_phone, p_student_type)` | app | Grava ou corrige nome e celular do aparelho; no primeiro acesso, `experimental` ou `aluno`. Valida e normaliza |
| `is_phone_registered(p_phone)` | app (visitante) | Primeiro acesso: o celular já é cadastrado? Só verdadeiro/falso |
| `save_my_identity(p_full_name, p_phone)` | versões antigas do app | Obsoleta: repassa para `save_student_identity` |
| `list_my_bookings()` | app | Reservas ativas do aluno deste aparelho |
| `book_class(p_session_id)` | app | Reserva com todas as validações e trava a aula. Exige nome e celular |
| `cancel_booking(p_booking_id)` | app | Cancela respeitando o prazo de 2h |
| `ensure_class_sessions(from, to)` | interna | Gera aulas a partir da grade (idempotente) |
| `booking_window_start/end()` | interna/app | Janela de agendamento no fuso de São Paulo |
| `purge_old_records(p_months)` | pg_cron (diário) | Apaga aulas e reservas com mais de N meses (padrão 2) |
| `admin_bookings` (visão) | painel do Supabase | Reservas com aluno e aula, para o admin |
| `is_admin()` | painel | `true` se o usuário logado está em `staff` |
| `admin_list_sessions(p_from, p_to)` | painel | Aulas do período (até 31 dias) com ocupação, avulsos e presenças |
| `admin_get_roster(p_session_id)` | painel | Lista de chamada: reservas (nome, celular, plano, momento) + pessoas sem reserva (RN-18) |
| `admin_save_attendance(p_session_id, p_present_ids)` | painel | Grava a chamada: presentes marcados, demais como falta (RN-19) |
| `admin_add_walk_in(p_session_id, p_full_name, p_phone, p_kind, p_present)` | painel | Pessoa sem reserva; soma em `booked_count`, sem limite de capacidade (RN-20, RN-21) |
| `admin_remove_walk_in(p_walk_in_id)` | painel | Remove a pessoa e libera a vaga |

Códigos de erro possíveis: `NOT_AUTHENTICATED`, `IDENTITY_REQUIRED`, `INVALID_NAME`, `INVALID_PHONE`, `CLASS_NOT_FOUND`, `OUT_OF_WINDOW`, `CLASS_STARTED`, `ALREADY_BOOKED`, `CLASS_FULL`, `BOOKING_NOT_FOUND`, `CANCEL_DEADLINE_PASSED`, `NOT_ADMIN`, `WALK_IN_NOT_FOUND`.

## Observações

- **Mudar capacidade, professor ou local de uma modalidade** afeta só as aulas **ainda não geradas**. Para mudar uma aula já gerada, edite a linha em `class_sessions`.
- **Escala:** para cerca de 200 alunos, o plano gratuito atende com folga. As consultas usam índices (`starts_at`, `student_id`), e cada leitura de aulas devolve no máximo cerca de 86 linhas.
