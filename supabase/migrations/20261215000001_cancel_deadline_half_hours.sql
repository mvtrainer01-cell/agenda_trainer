-- =============================================================================
-- Prazo para cancelar em meias horas (Gestão → Regras): 30 min, 1h, 1h30...
--
-- cancel_deadline_hours deixa de ser inteiro e aceita múltiplos de 0,5 h
-- (0,5 = 30 min; 1,5 = 1h30), de 0 a 48 h. O nome do campo não muda, então a
-- versão do app que já está no ar continua funcionando até o próximo deploy.
-- =============================================================================

alter table public.app_settings drop constraint app_settings_cancel_deadline_hours_check;
alter table public.app_settings alter column cancel_deadline_hours type numeric(4,1);
alter table public.app_settings add constraint app_settings_cancel_deadline_hours_check
  check (cancel_deadline_hours between 0 and 48 and cancel_deadline_hours * 2 = trunc(cancel_deadline_hours * 2));

-- Cancelar: prazo em horas fracionadas.
create or replace function public.cancel_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := auth.uid();
  v_session_id uuid;
  v_starts_at  timestamptz;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select session_id into v_session_id
  from public.bookings
  where id = p_booking_id and student_id = v_user and status = 'booked';
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;

  select starts_at into v_starts_at from public.class_sessions where id = v_session_id for update;

  if v_starts_at - now() <= (public.settings()).cancel_deadline_hours * interval '1 hour' then
    raise exception 'CANCEL_DEADLINE_PASSED';                          -- RN-14
  end if;

  update public.bookings
     set status = 'cancelled', cancelled_at = now(), cancelled_by = 'student'
   where id = p_booking_id and status = 'booked';
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;

  update public.class_sessions set booked_count = greatest(booked_count - 1, 0) where id = v_session_id;
  perform public.promote_waitlist(v_session_id);
end;
$$;

-- Salvar regras: o prazo chega como número com casa decimal.
create or replace function public.admin_update_settings(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  update public.app_settings set
    cancel_deadline_hours  = coalesce((p ->> 'cancel_deadline_hours')::numeric, cancel_deadline_hours),
    booking_window_weeks   = coalesce((p ->> 'booking_window_weeks')::int,   booking_window_weeks),
    booking_cutoff_minutes = coalesce((p ->> 'booking_cutoff_minutes')::int, booking_cutoff_minutes),
    max_bookings_per_day   = coalesce((p ->> 'max_bookings_per_day')::int,   max_bookings_per_day),
    show_coach             = coalesce((p ->> 'show_coach')::boolean,         show_coach),
    waitlist_enabled       = coalesce((p ->> 'waitlist_enabled')::boolean,   waitlist_enabled),
    penalty_enabled        = coalesce((p ->> 'penalty_enabled')::boolean,    penalty_enabled),
    penalty_absences       = coalesce((p ->> 'penalty_absences')::int,       penalty_absences),
    penalty_window_days    = coalesce((p ->> 'penalty_window_days')::int,    penalty_window_days),
    penalty_block_days     = coalesce((p ->> 'penalty_block_days')::int,     penalty_block_days),
    announcement_text      = case when p ? 'announcement_text'  then nullif(btrim(p ->> 'announcement_text'), '') else announcement_text end,
    announcement_until     = case when p ? 'announcement_until' then (p ->> 'announcement_until')::date else announcement_until end,
    updated_at = now()
  where id;
  -- Fila desligada: ninguém fica esperando à toa. `where true` por causa do pg_safeupdate.
  if not (public.settings()).waitlist_enabled then
    delete from public.waitlist_entries where true;
  end if;
  perform public.audit('settings.update', p);
exception
  when check_violation or invalid_text_representation or invalid_datetime_format or numeric_value_out_of_range then
    raise exception 'INVALID_VALUE';
end;
$$;
