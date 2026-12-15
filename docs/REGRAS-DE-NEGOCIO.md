# Regras de negócio no código

Rastreabilidade entre o documento **Regras de Negócio – Agenda de Aulas (App do Aluno)** e a implementação.

- **Front:** onde a regra afeta a tela.
- **Banco:** onde a regra é **garantida** (fonte da verdade com Supabase).
- **Teste:** onde a regra é verificada.

| RN | Regra | Front | Banco | Teste |
| --- | --- | --- | --- | --- |
| RN-01 | Grade fixa gera as aulas da semana | `data/mock/mockSchedule.ts` (modo mock) | `schedule_templates` + `ensure_class_sessions` | `mockAgendaRepository.test.ts`, `agenda.db.test.mjs` |
| RN-02 | Aula tem uma modalidade, um professor e um local | `domain/types.ts` (`ClassInfo`) | `class_sessions` | — |
| RN-03 | Término = início + duração | `domain/dates.ts` `computeEndTime` | — | `dates.test.ts` |
| RN-04 | Grade do mock é exemplo | `mockSchedule.ts` | `supabase/seed.sql` | — |
| RN-05 | Sem recorrência | uma reserva = uma `session_id`; avisos na Agenda e no painel | `bookings.session_id` | — |
| RN-06 | Janela: semana atual + próxima (seg–sáb) | `rules.ts` `getBookingWindow`; `WeekSelector` limita a 2 semanas | `booking_window_start/end`; `book_class` → `OUT_OF_WINDOW` | `rules.test.ts`, `agenda.db.test.mjs` |
| RN-07 | Uma reserva por aula | `assertCanBook` → `ALREADY_BOOKED` | `book_class` + índice único parcial | ambos |
| RN-08 | Limite de vagas; "Lotada" | `getClassStatus` → `full` | `book_class` → `CLASS_FULL` (com lock) | ambos |
| RN-09 | Aula iniciada: "Encerrada" | `hasStarted`, `getClassStatus` → `closed` | `book_class` → `CLASS_STARTED` | ambos |
| RN-10 | Confirmação obrigatória | `features/booking/ClassSheet.tsx` | — | conferência visual |
| RN-11 | Ocupação em tempo real | invalidação + `useRealtimeAgendaSync` | `booked_count` + publicação Realtime | `mockAgendaRepository.test.ts`, `agenda.db.test.mjs` |
| RN-12 | 3 vagas ou menos em destaque | `isLowSeats` + classe `.low` | — | `rules.test.ts` |
| RN-13 | Reservas simultâneas permitidas, sem limite | nenhuma restrição | nenhuma restrição | — |
| RN-14 | Cancelar só com mais de 2h | `canCancel` (painel mostra "Cancelar reserva" ou aviso) | `cancel_booking` → `CANCEL_DEADLINE_PASSED` | ambos |
| RN-15 | Cancelar libera a vaga na hora | invalidação | `cancel_booking`: `booked_count - 1` | ambos |
| RN-16 | Cancelar por "Minhas aulas" ou "Reservado" | `MyClassesScreen` e `ClassCard` abrem o mesmo painel | — | conferência visual |
| RN-17 | Mensagem de cancelamento | `MESSAGES.bookingCancelled` | — | — |
| RN-18 | Lista de chamada com alunos e momento da reserva | `features/admin/AttendanceScreen.tsx`; `formatBookedAgo`, `sortRoster` | `admin_get_roster` | `admin.test.ts`, `mockAdminRepository.test.ts`, `agenda.db.test.mjs` |
| RN-19 | Presença marcada pelo admin; sem check = falta | rascunho local + "Salvar chamada" | `admin_save_attendance` (`bookings.attended`, `walk_ins.present`) | ambos |
| RN-20 | Pessoa sem reserva entra na chamada e conta na ocupação | `AddPersonSheet` (avulso, experimental, aluno) | `walk_ins` + `admin_add_walk_in` (`booked_count + 1`) | ambos |
| RN-21 | Admin pode passar da capacidade, com aviso | aviso em "Adicionar pessoa" e "N acima da capacidade" | `admin_add_walk_in` sem checagem de vagas | ambos |
| Acesso do admin (decisão do produto) | Único login do sistema (e-mail e senha) | botão "Admin" → `/admin` | tabela `staff`, `is_admin()`, `assert_admin()` em todas as funções `admin_*` | `agenda.db.test.mjs` |
| RN-22 | Sincronia de vagas | `useRealtimeAgendaSync` | Realtime em `class_sessions` | — |
| Identificação (decisão do produto) | Sem login: nome e celular na primeira reserva, lembrados no aparelho | `domain/identity.ts`, `features/booking/IdentityFields.tsx` | `save_student_identity`; `book_class` → `IDENTITY_REQUIRED` | `identity.test.ts`, `mockAgendaRepository.test.ts`, `agenda.db.test.mjs` |

## Regras configuráveis pelo admin (v0.6.0)

Ficam em `app_settings` (Gestão → Regras). O app lê com `get_public_settings`; o banco aplica as mesmas regras em `book_class`, `cancel_booking` e `join_waitlist`. No front, `domain/rules.ts` recebe esses valores (padrão em `DEFAULT_SETTINGS`).

| Regra | Padrão | Erro no banco |
| --- | --- | --- |
| Prazo para cancelar (RN-14) | 2h | `CANCEL_DEADLINE_PASSED` |
| Semanas visíveis (RN-06) | 2 | `OUT_OF_WINDOW` |
| Reservas fecham X min antes | 0 | `CLASS_STARTED` |
| Limite de reservas por dia (por celular) | sem limite | `DAILY_LIMIT_REACHED` |
| Lista de espera: vaga liberada vira reserva do 1º da fila | desligada | `WAITLIST_DISABLED`, `CLASS_NOT_FULL` |
| Penalidade: N faltas em X dias bloqueiam por Y dias (só aulas com chamada feita) | desligada | `STUDENT_PENALIZED` |
| Aluno bloqueado pelo admin | — | `STUDENT_BLOCKED` |
| Aula cancelada pela academia (feriado ou imprevisto): o aluno vê o motivo em Minhas aulas | — | `CLASS_CANCELLED` |

## Identificação do aluno (sem login)

Decisão do produto: **o aluno não tem login nem senha**. Só o administrador terá login.

1. O aluno abre o link e vê a agenda com as vagas, sem nenhuma tela antes.
2. Ao tocar em **Reservar**, o painel de confirmação pede **nome completo** e **celular com DDD**.
3. Ao confirmar, os dados ficam salvos **no aparelho**. Nas próximas reservas o painel mostra "Reservando como **Nome** · Alterar", e o aluno só confirma.
4. **Minhas aulas** mostra as reservas feitas neste aparelho.
5. No **Perfil**, "Não sou eu" desconecta o aparelho (celular emprestado ou dados errados). As reservas continuam valendo para o admin.

| Validação | Regra |
| --- | --- |
| Nome | 3 a 80 caracteres; espaços extras são removidos |
| Celular | DDD + número (10 ou 11 dígitos); aceita máscara e +55 |

**Limitações conhecidas** (inerentes a não ter login):
- Trocar de aparelho ou limpar os dados do navegador "esquece" o aluno: ele informa nome e celular de novo, e as reservas antigas ficam no banco (o admin vê) mas não aparecem no aparelho novo.
- Não há prova de que o celular informado é da pessoa. O admin identifica o aluno pelo nome e celular na lista de chamada.
- Qualquer pessoa com o link consegue reservar. Proteção contra robôs: captcha (ver [SUPABASE.md](SUPABASE.md)).

## Mensagens do sistema

Centralizadas em [`src/domain/messages.ts`](../src/domain/messages.ts), com o texto exato do documento:

| Situação | Mensagem |
| --- | --- |
| Reserva confirmada | "✅ Aula reservada! \<modalidade> às \<horário>" |
| Reserva cancelada | "Reserva cancelada. A vaga foi liberada." |
| Prazo encerrado | "Prazo de cancelamento encerrado (menos de 2h para o início)." |
| Aviso na confirmação | "Esta reserva vale apenas para \<data>. Não se repete nas próximas semanas." |

Erros vindos do servidor (por exemplo, a aula lotou enquanto o aluno confirmava) também viram mensagens em português.

## Diferenças intencionais em relação ao mock

| Item | Mock | App | Motivo |
| --- | --- | --- | --- |
| Moldura de celular e barra de status (hora, 📶 🔋) | Sempre visíveis | Removidas. No celular, o app ocupa a tela toda e respeita o notch. | O celular já mostra a barra de status dele. |
| Computador | Mesma tela de celular dentro de uma moldura | **Layout de site** (≥ 900px): abas no topo, conteúdo centralizado, aulas em 2 colunas, painel como janela | Pedido do produto: no computador o app abre como site. |
| Instalação | Não existe | Etiqueta **"Baixar app"** no cabeçalho do celular | Pedido do produto: facilitar a instalação do PWA. |
| Contador da aba "Minhas aulas" | Reservas com data ≥ hoje (inclui aulas de hoje que já passaram) | Reservas cujo horário ainda não passou | Alinha com a RN ("número de reservas futuras") e com a lista "Próximas aulas". |
| Hora atual | Congelada ao abrir a página | Atualiza a cada 30s | "Encerrada" e o prazo de cancelamento mudam sem recarregar. |
| Logo | Não existe | Logo da academia centralizada no topo (celular e computador) | Pedido do produto. |
| Identificação | Aluno fixo ("Mariana Souza", Plano Completo) | Nome e celular pedidos no painel da primeira reserva. Cabeçalho mostra "Olá 👋" até lá | Decisão do produto: sem login para o aluno. |
| Perfil | Nome e plano | Nome e celular (plano só se o admin cadastrar); "Você ainda não se identificou" antes da 1ª reserva; botão "Não sou eu" | Consequência da identificação sem login. |
| Carregando e erro | Não existem | "Carregando…" e "Tentar novamente" | Dados agora vêm da rede. |
| Acessibilidade | Botões genéricos | `aria-*`, foco visível, `Esc` fecha o painel | Boa prática, sem mudança visual. |

## Diferenças intencionais em relação ao mock do admin

| Item | Mock "Admin Agenda" | App | Motivo |
| --- | --- | --- | --- |
| Acesso | Abre direto | Botão **Admin** no topo do app do aluno → `/admin` → login com e-mail e senha | Pedido do produto: o admin é o único com login. |
| Sair | Não existe | Botão "Sair" ao lado do selo ADMIN | Encerrar a sessão do admin. |
| Moldura e barra de status | Celular simulado | Removidas (como no app do aluno). No computador, conteúdo centralizado (até 760px) | Mesmo padrão do app do aluno. |
| Alunos da chamada | Nomes inventados | No mock: nomes simulados + o aluno deste navegador. No Supabase: nome, celular e plano reais | Dados reais. |
| Linha do aluno | "Plano · reservou …" | Plano, se houver; senão, o **celular** | Plano é opcional (aluno sem login). |
| Presença | Gravada a cada toque | Marcações ficam num rascunho até **"Salvar chamada"**; voltar sem salvar pede confirmação | Uma gravação por chamada no servidor, e o botão "Salvar" passa a ter efeito real. |
| Telefone do avulso | Texto livre | Opcional, mas validado (DDD + número) se informado | Mesmo padrão do celular do aluno. |
| Campos de texto | 14–15px | 16px | Evita o zoom automático do iPhone ao focar. |

## Pontos em aberto (do documento original)

Continuam pendentes de decisão. Como o código está hoje:

- **Limite de reservas por dia:** configurável (Gestão → Regras). Por semana: não existe.
- **Reservas em horários sobrepostos:** permitidas.
- **Penalidade por falta:** configurável (desligada por padrão).
- **Lista de espera:** configurável (desligada por padrão).
- **Até quando reservar:** até o horário de início.
- **Plano Básico × Completo:** sem diferença de acesso. `profiles.plan_name` é só informativo.
- **Lembretes (push/WhatsApp):** não existe.
- **Prazo e janela:** configuráveis em Gestão → Regras (`app_settings`).
- **Grade real:** usar `supabase/seed.sql` como modelo.
- **Mesmo celular em aparelhos diferentes:** cada aparelho é um registro em `profiles`. O admin agrupa pelo celular. Não há bloqueio de reserva duplicada da mesma pessoa em dois aparelhos.
- **Abuso (pessoa de fora ou robô lotando aulas):** captcha pendente (ver [SUPABASE.md](SUPABASE.md)). O admin poderá cancelar reservas.
