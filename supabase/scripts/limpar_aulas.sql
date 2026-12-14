-- =============================================================================
-- Limpeza para começar do zero com a grade real da academia.
--
-- APAGA:  aulas, grade semanal, modalidades, locais, reservas, lista de espera,
--         avulsos (chamada), dias fechados e os cadastros de alunos.
-- MANTÉM: a equipe do painel (admin e professores) e os logins deles,
--         convites de equipe, configurações do app e o histórico (audit_log).
--
-- Como rodar: Supabase → SQL Editor → cole tudo → Run.
-- Roda numa transação só: se der erro em qualquer parte, nada é apagado.
-- NÃO TEM VOLTA depois do commit.
-- =============================================================================

begin;

-- 1. Tudo que depende das aulas
delete from public.waitlist_entries;
delete from public.walk_ins;
delete from public.bookings;

-- 2. Aulas, grade, modalidades e locais
delete from public.class_sessions;
delete from public.schedule_templates;
delete from public.modalities;
delete from public.locations;
delete from public.closures;

-- 3. Alunos (os aparelhos pedem nome e celular de novo na próxima reserva)
delete from public.student_accounts;
delete from public.profiles;

-- Opcional: apaga também os logins anônimos dos alunos (nunca apaga a equipe).
-- delete from auth.users u
-- where u.is_anonymous
--   and not exists (select 1 from public.staff s where s.user_id = u.id);

commit;

-- Conferência: tudo deve dar 0, menos staff e app_settings.
select 'modalities' as tabela, count(*) from public.modalities
union all select 'schedule_templates', count(*) from public.schedule_templates
union all select 'class_sessions',     count(*) from public.class_sessions
union all select 'bookings',           count(*) from public.bookings
union all select 'waitlist_entries',   count(*) from public.waitlist_entries
union all select 'walk_ins',           count(*) from public.walk_ins
union all select 'locations',          count(*) from public.locations
union all select 'closures',           count(*) from public.closures
union all select 'profiles',           count(*) from public.profiles
union all select 'student_accounts',   count(*) from public.student_accounts
union all select 'staff (mantido)',    count(*) from public.staff
union all select 'app_settings (mantido)', count(*) from public.app_settings;
