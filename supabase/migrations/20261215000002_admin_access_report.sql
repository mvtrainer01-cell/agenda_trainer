-- =============================================================================
-- Relatório de acessos dos alunos (usado por tools/acessos-alunos.html).
--
-- O app não guarda cada abertura. O que existe:
--   * auth.sessions: o login anônimo do aparelho se renova enquanto o app está
--     aberto, então dá o ÚLTIMO uso de cada aparelho (sem histórico);
--   * profiles: quando o aluno se cadastrou;
--   * bookings: cada reserva e cancelamento, com data e hora.
-- "Atividade no dia" = reservou, cancelou, se cadastrou ou (só no último dia
-- de uso) abriu o app. Só admin chama (assert_admin).
-- =============================================================================

create or replace function public.admin_access_report(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_from  date;
begin
  perform public.assert_admin();
  if p_days is null or p_days < 1 or p_days > 90 then
    raise exception 'OUT_OF_WINDOW';
  end if;
  v_from := v_today - (p_days - 1);

  return (
    with devices as (
      -- Aparelhos de alunos (login anônimo). A equipe fica de fora.
      select u.id, u.created_at,
        (select max(greatest(s.refreshed_at at time zone 'UTC', s.updated_at))
           from auth.sessions s where s.user_id = u.id) as session_seen,
        (select s.user_agent from auth.sessions s where s.user_id = u.id
          order by greatest(s.refreshed_at at time zone 'UTC', s.updated_at) desc nulls last limit 1) as user_agent
      from auth.users u
      where u.is_anonymous
        and not exists (select 1 from public.staff st where st.user_id = u.id)
    ),
    people as (
      select d.id, p.full_name, p.phone, p.created_at as registered_at, d.created_at as first_seen, d.user_agent,
        greatest(d.session_seen, p.updated_at,
          (select max(x.created_at)   from public.bookings x where x.student_id = d.id),
          (select max(x.cancelled_at) from public.bookings x where x.student_id = d.id)) as last_seen,
        (select count(*) from public.bookings x where x.student_id = d.id) as bookings,
        (select count(*) from public.bookings x
          where x.student_id = d.id and (x.created_at at time zone 'America/Sao_Paulo')::date >= v_from) as bookings_period,
        (select count(*) from public.bookings x where x.student_id = d.id and x.attended) as attended
      from devices d
      left join public.profiles p on p.id = d.id
    ),
    events as (
      select b.student_id as uid, (b.created_at at time zone 'America/Sao_Paulo')::date as day, 'booking' as kind
        from public.bookings b
      union all
      select b.student_id, (b.cancelled_at at time zone 'America/Sao_Paulo')::date, 'cancel'
        from public.bookings b where b.cancelled_at is not null and b.cancelled_by = 'student'
      union all
      select p.id, (p.created_at at time zone 'America/Sao_Paulo')::date, 'signup' from public.profiles p
      union all
      select pe.id, (pe.last_seen at time zone 'America/Sao_Paulo')::date, 'seen' from people pe where pe.last_seen is not null
    ),
    days as (
      select g::date as day from generate_series(v_from, v_today, interval '1 day') as g
    )
    select jsonb_build_object(
      'generated_at', now(),
      'today', v_today,
      'days', p_days,
      'totals', jsonb_build_object(
        'students',          (select count(*) from people where full_name is not null),
        'devices_no_profile', (select count(*) from people where full_name is null),
        'active_today',      (select count(*) from people where (last_seen at time zone 'America/Sao_Paulo')::date = v_today),
        'active_7d',         (select count(*) from people where (last_seen at time zone 'America/Sao_Paulo')::date >= v_today - 6),
        'active_30d',        (select count(*) from people where (last_seen at time zone 'America/Sao_Paulo')::date >= v_today - 29),
        'new_students',      (select count(*) from public.profiles where (created_at at time zone 'America/Sao_Paulo')::date >= v_from),
        'bookings_today',    (select count(*) from public.bookings where (created_at at time zone 'America/Sao_Paulo')::date = v_today),
        'bookings_period',   (select count(*) from public.bookings where (created_at at time zone 'America/Sao_Paulo')::date >= v_from)
      ),
      'daily', (
        select jsonb_agg(jsonb_build_object(
          'day',      d.day,
          'active',   (select count(distinct e.uid) from events e where e.day = d.day),
          'bookings', (select count(*) from events e where e.day = d.day and e.kind = 'booking'),
          'cancels',  (select count(*) from events e where e.day = d.day and e.kind = 'cancel'),
          'signups',  (select count(*) from events e where e.day = d.day and e.kind = 'signup')
        ) order by d.day)
        from days d
      ),
      'students', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'name', full_name, 'phone', phone, 'registered_at', registered_at, 'first_seen', first_seen,
          'last_seen', last_seen, 'bookings', bookings, 'bookings_period', bookings_period,
          'attended', attended, 'user_agent', user_agent
        ) order by last_seen desc nulls last), '[]'::jsonb)
        from people
      )
    )
  );
end;
$$;

revoke all on function public.admin_access_report(int) from public, anon;
grant execute on function public.admin_access_report(int) to authenticated;
