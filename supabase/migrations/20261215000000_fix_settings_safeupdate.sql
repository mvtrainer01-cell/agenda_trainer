-- =============================================================================
-- Corrige "Salvar regras" (Gestão → Regras): dava "Algo deu errado".
--
-- O Supabase liga o pg_safeupdate nas chamadas da API: DELETE/UPDATE sem WHERE
-- são recusados ("DELETE requires a WHERE clause"). admin_update_settings
-- esvaziava a lista de espera com um DELETE sem WHERE sempre que ela estava
-- desligada, então salvar qualquer regra falhava. Agora usa `where true`.
-- =============================================================================

create or replace function public.admin_update_settings(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  update public.app_settings set
    cancel_deadline_hours  = coalesce((p ->> 'cancel_deadline_hours')::int,  cancel_deadline_hours),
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
  when check_violation or invalid_text_representation or invalid_datetime_format then
    raise exception 'INVALID_VALUE';
end;
$$;
