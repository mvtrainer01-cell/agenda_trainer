-- =============================================================================
-- Retenção de 2 meses + visão de reservas para o administrador
--
--   * Os registros de reservas não ficam para sempre: aulas com mais de
--     2 meses são apagadas, e as reservas delas caem junto (on delete cascade).
--   * A limpeza roda todo dia às 00:30 (Brasília) pelo pg_cron.
--   * admin_bookings junta reserva + aluno (nome e celular) + aula, para o
--     admin consultar o que foi salvo. Só o painel do Supabase (service_role /
--     postgres) lê: alunos (anon ou sessão anônima) NÃO têm acesso.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Limpeza de registros antigos. Devolve o que foi apagado.
-- -----------------------------------------------------------------------------
create function public.purge_old_records(p_months int default 2)
returns table (cutoff timestamptz, sessions_deleted int, bookings_deleted int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff   timestamptz;
  v_bookings int;
  v_sessions int;
begin
  if p_months is null or p_months < 1 then
    raise exception 'INVALID_RETENTION';
  end if;

  -- Meia-noite de São Paulo, N meses atrás.
  v_cutoff := (date_trunc('day', now() at time zone 'America/Sao_Paulo')
               - make_interval(months => p_months)) at time zone 'America/Sao_Paulo';

  select count(*)::int into v_bookings
  from public.bookings b
  join public.class_sessions s on s.id = b.session_id
  where s.starts_at < v_cutoff;

  delete from public.class_sessions where starts_at < v_cutoff;   -- reservas caem em cascata
  get diagnostics v_sessions = row_count;

  return query select v_cutoff, v_sessions, v_bookings;
end;
$$;

revoke all on function public.purge_old_records(int) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Visão das reservas para o admin (painel do Supabase).
-- -----------------------------------------------------------------------------
create view public.admin_bookings
with (security_invoker = true) as
select
  b.id                                                            as booking_id,
  b.status,
  b.created_at                                                    as booked_at,
  b.cancelled_at,
  p.full_name                                                     as student_name,
  p.phone                                                         as student_phone,
  p.plan_name,
  s.id                                                            as session_id,
  (s.starts_at at time zone 'America/Sao_Paulo')::date            as class_date,
  to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI') as start_time,
  m.name                                                          as modality,
  s.coach,
  s.room
from public.bookings b
join public.class_sessions s on s.id = b.session_id
join public.modalities m     on m.id = s.modality_id
join public.profiles p       on p.id = b.student_id;

comment on view public.admin_bookings is 'Reservas com aluno e aula, para o admin. Só service_role/postgres leem.';

revoke all on public.admin_bookings from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Visitante sem sessão (anon) nunca acessa perfis nem reservas direto.
-- O RLS já devolvia zero linhas; agora o acesso é negado de vez.
-- -----------------------------------------------------------------------------
revoke all on public.profiles, public.bookings from anon;

-- -----------------------------------------------------------------------------
-- Agendamento diário (00:30 em Brasília = 03:30 UTC). Só onde houver pg_cron
-- (Supabase); no Postgres de teste o bloco é ignorado.
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('purge-old-records', '30 3 * * *', 'select public.purge_old_records(2)');
  end if;
end;
$$;
