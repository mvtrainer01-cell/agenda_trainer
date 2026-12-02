# Gestão pelo administrador: levantamento

> **Status: implementado na v0.6.0.** Na v0.6.1 a tela "Feriados e exceções" saiu do menu a pedido do produto: cancelar/ajustar uma aula fica em Aulas → Gerenciar aula; fechar dia e aula extra existem só no banco. O "Aviso no app" (10.4) também foi removido. Fora do escopo: exceto 10.5 (lembrete por WhatsApp, depende de um provedor pago) e 1.6 (professor vê só as próprias aulas: hoje vê todas). Mockup original: [`docs/mockups/admin-gestao.html`](mockups/admin-gestao.html).
>
> - Banco: [`supabase/migrations/20261201000000_admin_management.sql`](../supabase/migrations/20261201000000_admin_management.sql), testes em [`supabase/tests/management.db.test.mjs`](../supabase/tests/management.db.test.mjs).
> - Front: `src/domain/management.ts`, `src/data/AdminManagementRepository.ts`, `src/queries/managementQueries.ts`, telas em `src/features/admin/management/`.
> - Gestão só funciona com o Supabase. No modo mock, as telas mostram "Disponível só com o banco real".

Antes da v0.6.0, o painel só mostrava as aulas da semana e a chamada (RN-18 a RN-21). Este documento lista tudo o que o admin gerencia pelo app.

**Decisões tomadas na implementação:**
- **Conta de professor por código (1.2):** o admin gera um código de 8 caracteres em Gestão → Equipe. A pessoa abre `/admin` → "Primeiro acesso ou nova senha", informa o e-mail, o código e uma senha. Um gatilho em `auth.users` liga a conta ao convite. Não depende de envio de e-mail. A nova senha (1.5) usa o mesmo caminho, com outro código.
- **Mudar a horário de uma aula específica (6.4)** não é permitido: cancele e crie uma aula extra. Assim a grade não recria a aula no horário antigo.
- **Juntar cadastros (8.5):** os alunos já aparecem agrupados pelo celular; plano e bloqueio valem para todos os aparelhos (`student_accounts`).
- **Dias de funcionamento (9.7):** definidos pela própria grade (dia sem horário = fechado) e pelos feriados.

Legenda de prioridade: **P1** = necessário para operar sem SQL · **P2** = operação do dia a dia · **P3** = evolução.

## 1. Equipe e acessos (staff)

| # | Funcionalidade | Prioridade | Observação |
| --- | --- | --- | --- |
| 1.1 | Listar a equipe (nome, e-mail, papel, ativo) | P1 | |
| 1.2 | **Adicionar professor**: nome, e-mail, celular, papel | P1 | Cria a conta de login e a linha em `staff`. |
| 1.3 | Papéis: **Admin** (tudo) e **Professor** (vê as aulas e faz a chamada) | P1 | Hoje `staff` não tem papel: todo staff é admin. |
| 1.4 | Desativar ou reativar acesso | P1 | Sem apagar o histórico de chamadas. |
| 1.5 | Redefinir senha (envia e-mail) | P2 | |
| 1.6 | Professor vê só as próprias aulas (opcional) | P3 | Depende da 1.3 e de a aula ter professor (seção 3). |

**Ponto técnico importante:** criar o login de outra pessoa exige a chave secreta do Supabase, que nunca pode ir para o navegador. Precisa de uma **Edge Function** (servidor) que confere se quem chama é admin e então cria o usuário. Duas opções:
- **Convite por e-mail:** o professor recebe um link e cria a própria senha. É a opção mais segura e a recomendada.
- **Senha temporária:** o admin define a senha e passa para o professor, que troca no primeiro acesso.

## 2. Locais

| # | Funcionalidade | Prioridade | Observação |
| --- | --- | --- | --- |
| 2.1 | Cadastrar, editar e desativar locais (ex.: "MV Trainer", "Sala 2") | P1 | |
| 2.2 | Local padrão por modalidade | P1 | |
| 2.3 | Capacidade máxima do local (opcional) | P3 | Avisa se a aula passar do limite da sala. |

**Ponto técnico:** hoje o local é um texto copiado em cada aula (`modalities.room`, `class_sessions.room`). Vira uma tabela `locations`, e as aulas passam a apontar para ela. Trocar o nome do local passa a valer em todo lugar.

## 3. Professores nas aulas

| # | Funcionalidade | Prioridade | Observação |
| --- | --- | --- | --- |
| 3.1 | Professor padrão por modalidade ou por horário da grade | P2 | Escolhido da lista da equipe, não digitado. |
| 3.2 | Trocar o professor de uma aula específica (substituição) | P2 | |
| 3.3 | Mostrar ou ocultar o nome do professor para o aluno | P2 | Hoje está oculto (v0.5.3). |

## 4. Modalidades

| # | Funcionalidade | Prioridade | Observação |
| --- | --- | --- | --- |
| 4.1 | Cadastrar e editar modalidade: nome, cor, capacidade, duração, local, professor | P1 | |
| 4.2 | Ordem de exibição nos filtros | P2 | |
| 4.3 | Desativar modalidade (some da agenda, mantém o histórico) | P1 | |

## 5. Grade semanal (horários fixos)

| # | Funcionalidade | Prioridade | Observação |
| --- | --- | --- | --- |
| 5.1 | Ver a grade por dia da semana | P1 | |
| 5.2 | **Criar horário**: dia, hora, modalidade, local, professor e capacidade (se for diferente da modalidade) | P1 | |
| 5.3 | Editar ou remover horário | P1 | |
| 5.4 | Pausar horário (ex.: férias de um professor) | P2 | |
| 5.5 | Vigência: "vale a partir de" uma data | P3 | |

**Ponto técnico:** as aulas das próximas 2 semanas já ficam geradas. Ao mudar a grade, o sistema precisa ajustar as aulas futuras **sem reserva** e avisar o admin das que **têm reserva**, que ele decide se mantém ou cancela.

## 6. Exceções no calendário

| # | Funcionalidade | Prioridade | Observação |
| --- | --- | --- | --- |
| 6.1 | **Fechar a academia em um dia** (feriado) | P1 | Cancela as aulas do dia e as reservas delas. |
| 6.2 | Cancelar uma aula específica | P1 | Mesmo efeito, só para uma aula. |
| 6.3 | Criar aula extra (fora da grade) | P2 | |
| 6.4 | Mudar horário, capacidade, local ou professor de uma aula específica | P2 | |
| 6.5 | Avisar os alunos com reserva da aula cancelada | P2 | Aviso no app; WhatsApp fica para a seção 10. |

## 7. Reservas

| # | Funcionalidade | Prioridade | Observação |
| --- | --- | --- | --- |
| 7.1 | Ver chamada e marcar presença | ✅ existe | RN-18 a RN-21. |
| 7.2 | **Cancelar a reserva de um aluno**, sem o prazo de 2h | P1 | Combate abuso (pessoa de fora lotando aula). |
| 7.3 | Reservar em nome de um aluno | P2 | Hoje existe só o "avulso" na chamada. |
| 7.4 | Mover um aluno para outra aula | P3 | |

## 8. Alunos

| # | Funcionalidade | Prioridade | Observação |
| --- | --- | --- | --- |
| 8.1 | Lista de alunos com busca (nome, celular) | P2 | Agrupa os aparelhos pelo celular. |
| 8.2 | Ficha do aluno: plano, validade, reservas, presenças e faltas | P2 | `plan_name` e `plan_valid_until` já existem no banco. |
| 8.3 | Editar plano e validade | P2 | Hoje só por SQL. |
| 8.4 | **Bloquear aluno** (não consegue reservar) | P2 | |
| 8.5 | Juntar cadastros duplicados (mesmo celular) | P3 | |

## 9. Regras configuráveis

Hoje estas regras ficam fixas no código **e** no SQL (`src/domain/policy.ts`). Vão para uma tabela `settings`, lida pelo app e pelas funções do banco.

| # | Regra | Hoje | Prioridade |
| --- | --- | --- | --- |
| 9.1 | Prazo para o aluno cancelar | 2 horas | P2 |
| 9.2 | Janela de reserva | semana atual + próxima | P2 |
| 9.3 | Até quando pode reservar | até o início da aula | P3 |
| 9.4 | Limite de reservas por dia ou semana | sem limite | P3 |
| 9.5 | Penalidade por falta (ex.: 3 faltas bloqueiam por 7 dias) | não existe | P3 |
| 9.6 | Lista de espera quando lota | não existe | P3 |
| 9.7 | Dias e horário de funcionamento | seg–sáb | P3 |

## 10. Relatórios e comunicação

| # | Funcionalidade | Prioridade |
| --- | --- | --- |
| 10.1 | Ocupação por modalidade e por horário (quais lotam e quais ficam vazios) | P2 |
| 10.2 | Presença e faltas por aluno e por período | P2 |
| 10.3 | Exportar para planilha (CSV) | P3 |
| 10.4 | Aviso fixo no topo do app (ex.: "Fechado dia 25/12") | P2 |
| 10.5 | Lembrete da aula por WhatsApp ou notificação | P3 |

## 11. Segurança e rastreabilidade

| # | Item | Prioridade |
| --- | --- | --- |
| 11.1 | Toda ação de gestão passa por funções do banco que conferem o papel (`assert_admin` e o futuro `assert_staff`) | P1 |
| 11.2 | Registro de quem alterou o quê e quando (`audit_log`) | P2 |
| 11.3 | Captcha nas sessões anônimas antes de divulgar amplamente | P1 |

## Proposta de fases

| Fase | Entrega | Itens |
| --- | --- | --- |
| **1. Operar sem SQL** | Equipe, locais, modalidades, grade e fechamento de dia | 1.1–1.4, 2.1–2.2, 4.1, 4.3, 5.1–5.3, 6.1–6.2, 7.2 |
| **2. Dia a dia** | Professores nas aulas, exceções, alunos, regras básicas, relatórios simples, aviso no app | 3.x, 6.3–6.5, 7.3, 8.1–8.4, 9.1–9.2, 10.1–10.2, 10.4, 11.2 |
| **3. Evolução** | Lista de espera, penalidades, limites, WhatsApp, exportação | o restante |

## Mudanças no banco previstas (fase 1)

| Mudança | Para quê |
| --- | --- |
| `staff`: colunas `full_name`, `role` (`admin`/`professor`), `active` | Papéis e desativação |
| Nova tabela `locations` (`id`, `name`, `active`) | Locais cadastráveis |
| `modalities` e `class_sessions`: `location_id` e `coach_id` no lugar dos textos `room` e `coach` | Trocar nome em um lugar só |
| `schedule_templates`: `location_id`, `coach_id`, `capacity` opcionais | Horário com dados próprios |
| Nova tabela `closures` (data, motivo) | Feriados e dias fechados |
| `class_sessions.cancelled_at` e `cancel_reason` | Aula cancelada sem apagar o histórico |
| Edge Function `invite-staff` | Criar o login do professor com segurança |
