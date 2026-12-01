# Arquitetura

## Visão geral

```
┌──────────────────────────── Navegador (PWA) ────────────────────────────┐
│                                                                          │
│  features/ (telas)  ──usa──▶  queries/ (React Query)  ──usa──▶  data/    │
│        │                                                  AgendaRepository│
│        └──────────── usa ───▶  domain/ (regras puras)      ├─ mock       │
│                                                            └─ supabase ──┼──▶ Supabase
└──────────────────────────────────────────────────────────────────────────┘   (Postgres + Auth + Realtime)
```

A dependência vai sempre **para dentro**: telas → queries → data → domain. O `domain/` não importa nada de React nem do Supabase.

## Camadas

### `domain/`: regras de negócio
Funções puras e tipos: datas, janela de agendamento, estado do botão, prazo de cancelamento, mensagens. Cada função cita a RN que implementa. É a parte mais testada (`*.test.ts`).

`policy.ts` concentra os parâmetros: prazo de 2h, 2 semanas visíveis e alerta com 3 vagas.

### `data/`: acesso a dados
- `AgendaRepository.ts` é o **contrato** (interface). As telas só conhecem ele.
- `mock/` implementa os contratos no navegador, com o mesmo comportamento do protótipo HTML.
- `supabase/` implementa os contratos com o Supabase. A lib do Supabase é carregada **sob demanda** (`import()` dinâmico), então o modo mock não a baixa.
- `createServices.ts` é o **único** lugar que escolhe a implementação, a partir de `VITE_DATA_SOURCE`.

**Identificação sem login.** O aluno não faz login. `getStudent()` devolve `null` até ele informar nome e celular (`saveIdentity`) na primeira reserva. No Supabase, isso cria uma **sessão anônima** do Supabase Auth, salva no aparelho. Antes disso, a agenda é lida com a chave pública (papel `anon`). No mock, a identificação fica no localStorage.

Erros de negócio chegam às telas sempre como `BookingError` com um código (`CLASS_FULL`, `CANCEL_DEADLINE_PASSED`...). O banco lança exatamente esses códigos, e `domain/messages.ts` traduz cada um para português.

### `queries/`: estado do servidor
Hooks com TanStack Query (`useClasses`, `useMyBookings`, `useBookClass`...). Eles cuidam de cache, recarga e estados de carregamento e erro.
- Depois de reservar ou cancelar, as listas de aulas e de reservas são **invalidadas** e recarregam, inclusive em caso de erro, para mostrar a ocupação real.
- `useRealtimeAgendaSync` escuta mudanças de ocupação (Supabase Realtime) e recarrega as listas (RN-11, RN-22).
- Ao voltar para o app (foco da janela), os dados com mais de 30s são recarregados.

### `features/`: telas
Uma pasta por funcionalidade, com o componente e o seu CSS. Os componentes recebem dados por props ou hooks de `queries/` e não acessam o repositório diretamente.

### `app/`: casca
Abas, cabeçalho, navegação e o painel de reserva. Guarda o estado de navegação da Agenda (semana, dia e filtro) para preservá-lo ao trocar de aba, como no mock.

**Layout responsivo.** As telas são as mesmas nos dois formatos; só a moldura (`AppShell`) muda:

| | Celular (< 900px) | Site (≥ 900px) |
| --- | --- | --- |
| Topo | `.app-header` preto: logo centralizada (com "Baixar app" à direita), saudação e título | `TopBar`: abas, logo ao centro e aluno |
| Abas | `BottomNav` (barra inferior) | Dentro da `TopBar` |
| Conteúdo | Largura total | Centralizado (`--page-max`), listas em 2 colunas |
| Painel | Sobe de baixo | Janela centralizada |

O ponto de corte fica em `DESKTOP_MEDIA_QUERY` (`app/tabs.ts`) e nas `@media (min-width: 900px)` dos CSS. Se mudar, mude nos dois. `NavButtons` é compartilhado pelas duas navegações.

### `features/install/`: instalação do PWA
- `installPrompt.ts` guarda o evento `beforeinstallprompt`. Ele é registrado em `main.tsx` antes do React montar, porque o navegador pode dispará-lo cedo.
- `platform.ts` detecta iPhone, Android e Safari a partir do `userAgent` (função pura e testada) e se o app já está instalado (`display-mode: standalone`).
- `InstallAppButton` decide: instalação nativa quando o navegador oferece; senão, passo a passo por plataforma. Não aparece no computador nem com o app instalado.

### `features/admin/`: painel do administrador
- Rota `/admin` (`app/route.ts`, sem biblioteca de rotas). O botão **Admin** do topo leva até ela.
- `AdminApp` é carregado **sob demanda** (`React.lazy`): o aluno não baixa o código do painel.
- Contrato próprio, `data/AdminRepository.ts`, com mock e Supabase. A escolha fica em `data/createAdminServices.ts`.
- No Supabase, o admin usa um **cliente separado** (`getSupabaseAdminClient`, outra chave de sessão). Assim, o login do admin num aparelho não apaga a sessão anônima de um aluno.
- Telas: `AdminHome` (semana, resumo, filtros, aulas) e `AttendanceScreen` (chamada), que desliza por cima como no mock, mais o `AddPersonSheet`.
- **Papéis:** admin (abas Aulas, Alunos e Gestão) e professor (só Aulas). O banco confere com `assert_staff` (aulas e chamada) e `assert_admin` (gestão).
- **Gestão** (`features/admin/management/`): contrato próprio `data/AdminManagementRepository.ts`, só com implementação Supabase (no mock, `NOT_SUPPORTED`), hooks em `queries/managementQueries.ts` e regras puras em `domain/management.ts`. Cada escrita recarrega a gestão, o painel e a agenda do aluno. Detalhes em [ADMIN-GESTAO.md](ADMIN-GESTAO.md).
- Regras puras em `domain/admin.ts` (situação da aula, ordem da chamada, validação do avulso).
- No mock, os dois apps compartilham o `localStorage` (`data/mock/mockStore.ts`): o avulso adicionado pelo admin ocupa vaga na agenda do aluno.

### `shared/`: reutilizáveis
Toast, bottom sheet (renderizado por portal no `<body>`, rola por dentro quando o conteúdo é alto), estados de carregamento/erro, ícones, `useNow` (relógio que atualiza a cada 30s), `useMediaQuery` e formatação.

## Fluxo de uma reserva

1. O aluno toca em **Reservar** no `ClassCard`, e o `App` abre o `ClassSheet` com o id da aula.
2. O `ClassSheet` mostra data, horário, professor, local, vagas e o aviso de não recorrência (RN-10). Se o aparelho ainda não conhece o aluno, mostra também os campos **nome** e **celular** (`IdentityFields`).
3. **Confirmar** valida os campos (`validateIdentity`), grava com `useSaveIdentity` (só se mudaram) e chama `useBookClass` → `repository.bookClass(id)`.
4. Com Supabase, a função `book_class` no banco:
   - trava a linha da aula (`for update`);
   - valida janela (RN-06), início (RN-09), duplicidade (RN-07) e vagas (RN-08);
   - grava a reserva e soma 1 em `booked_count`.
5. O Realtime avisa todos os apps conectados que `class_sessions` mudou, e eles recarregam as vagas.
6. No app de quem reservou, as listas são invalidadas, o painel fecha e aparece o toast "Aula reservada!".

## Banco de dados (Supabase)

| Tabela | Papel |
| --- | --- |
| `modalities` | Modalidades e valores padrão (capacidade, professor, local, duração, cor) |
| `schedule_templates` | Grade semanal fixa (RN-01) |
| `class_sessions` | Cada aula concreta (data e hora), com `booked_count` |
| `profiles` | Aluno (1:1 com a sessão anônima do aparelho): nome, celular, plano e validade (opcionais) |
| `bookings` | Reservas, com `status` `booked` ou `cancelled` (histórico preservado) |

As aulas são **geradas sob demanda** pela função `list_classes` para a janela de duas semanas. A geração é idempotente e não precisa de cron.

**Segurança:** todas as tabelas têm RLS. Qualquer visitante lê o catálogo e a ocupação (agenda pública). Cada aparelho lê **apenas os próprios** perfil e reservas. Não existe política de escrita: reservar e cancelar só acontece pelas funções `security definer`, que aplicam as regras. A chave usada no front é a pública (publishable/anon).

## Decisões técnicas

| Decisão | Motivo |
| --- | --- |
| React + Vite (SPA), sem Next.js | O app é todo do lado do cliente. SSR não traria ganho. |
| Aluno sem login: sessão anônima do Supabase | Decisão do produto (zero atrito). A sessão anônima dá um `auth.uid()` por aparelho, então RLS e as funções do banco continuam protegendo os dados de cada aluno. |
| TypeScript estrito (`strict`, `noUncheckedIndexedAccess`) | Pega erros antes de rodar e torna o código mais fácil de auditar. |
| CSS puro, portado do mock, com os mesmos nomes de classe | Garante fidelidade visual sem reescrever o design. Um arquivo CSS por componente. |
| TanStack Query para dados do servidor | Cache e recarga padronizados, sem código manual de loading. |
| Interface de repositório + mock | Permite desenvolver e testar sem backend. Trocar de backend não mexe nas telas. |
| Regras críticas no banco (funções SQL) | O front pode ser burlado. O banco é a fonte da verdade, e o lock evita overbooking. |
| `booked_count` desnormalizado em `class_sessions` | Permite Realtime de ocupação sem expor quem reservou e torna a leitura barata. |
| Sem biblioteca de rotas | O app tem duas rotas (`/` e `/admin`) e abas por estado. `app/route.ts` resolve com a History API. Ver "Evoluções". |
| Admin no mesmo app, carregado sob demanda | Um deploy só, e o aluno não baixa o painel. A segurança está no banco (`assert_admin`), não em esconder a tela. |
| Navegação sem biblioteca de estado global | O estado do servidor fica no React Query e o da interface é pequeno (fica no `App`). |

## Fuso horário

O horário oficial é **America/Sao_Paulo**. O banco calcula `class_date` e `start_time` nesse fuso, e o front exibe esses valores. Cálculos de "hoje" no front usam o relógio do aparelho, o que pressupõe aparelhos no fuso da academia.

## Evoluções previstas

- **Admin: gestão** de alunos (plano e validade), grade e modalidades pelo painel. Hoje isso é feito no Supabase.
- **Admin: cancelar reserva** de um aluno (ex.: reserva abusiva).
- **Captcha** na criação da sessão anônima, antes de divulgar o link.
- **Roteador** (ex.: React Router), se for preciso abrir telas por link ou usar o botão "voltar" do Android entre abas.
- **Tipos gerados do Supabase** (`supabase gen types`) para substituir `data/supabase/rows.ts`.
- **Parâmetros configuráveis** (prazo, janela) em uma tabela `app_settings`, removendo a duplicação entre `policy.ts` e o SQL.
