-- =============================================================================
-- Uma reserva por CELULAR em cada aula.
--
-- Antes, a regra "não reservar duas vezes a mesma aula" (RN-07) olhava só o
-- aparelho (sessão anônima). A mesma pessoa em outro aparelho, ou depois de
-- "Não sou eu", conseguia reservar de novo a mesma aula com o mesmo celular.
-- Agora:
--   * book_class    → PHONE_ALREADY_BOOKED se o celular já tem reserva na aula;
--   * join_waitlist → idem (não entra na fila de uma aula em que já está);
--   * promote_waitlist pula quem já tem reserva com o mesmo celular.
-- O admin (admin_book_for_student) já conferia pelo celular.
--
-- Sem comandos destrutivos: uma função nova (interna) e o corpo das três
-- substituído com a mesma assinatura. Reservas repetidas que já existem não
-- são mexidas.
-- =============================================================================

-- O celular já tem reserva ativa nesta aula (em qualquer aparelho)?
create or replace function public.phone_has_booking(p_session_id uuid, p_phone text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.bookings b
    join public.profiles p on p.id = b.student_id
    where b.session_id = p_session_id and b.status = 'booked' and p.phone = p_phone
  );
$$;

comment on function public.phone_has_booking(uuid, text) is
  'Uso interno: o celular já tem reserva ativa na aula (qualquer aparelho)?';
revoke all on function public.phone_has_booking(uuid, text) from public, anon, authenticated;

create or replace function public.book_class(p_session_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := auth.uid();
  v_phone      text;
  v_settings   public.app_settings;
  v_session    public.class_sessions%rowtype;
  v_class_date date;
  v_booking_id uuid;
  v_last_absence timestamptz;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select phone into v_phone from public.profiles where id = v_user;
  if not found then
    raise exception 'IDENTITY_REQUIRED';
  end if;

  if exists (select 1 from public.student_accounts where phone = v_phone and blocked_at is not null) then
    raise exception 'STUDENT_BLOCKED';
  end if;

  v_settings := public.settings();

  -- Trava a aula: duas reservas do mesmo celular ao mesmo tempo ficam em fila.
  select * into v_session from public.class_sessions where id = p_session_id for update;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;
  if v_session.cancelled_at is not null then
    raise exception 'CLASS_CANCELLED';
  end if;

  v_class_date := (v_session.starts_at at time zone 'America/Sao_Paulo')::date;
  if v_class_date < public.booking_window_start() or v_class_date > public.booking_window_end() then
    raise exception 'OUT_OF_WINDOW';                                   -- RN-06
  end if;

  if v_session.starts_at - make_interval(mins => v_settings.booking_cutoff_minutes) <= now() then
    raise exception 'CLASS_STARTED';                                   -- RN-09 (+ prazo configurável)
  end if;

  if exists (select 1 from public.bookings where session_id = p_session_id and student_id = v_user and status = 'booked') then
    raise exception 'ALREADY_BOOKED';                                  -- RN-07 (este aparelho)
  end if;
  if public.phone_has_booking(p_session_id, v_phone) then
    raise exception 'PHONE_ALREADY_BOOKED';                            -- RN-07 (mesmo celular, outro aparelho)
  end if;

  if v_settings.penalty_enabled
     and public.recent_absences(v_phone, v_settings.penalty_window_days) >= v_settings.penalty_absences then
    select max(s.starts_at) into v_last_absence
    from public.bookings b
    join public.profiles p on p.id = b.student_id
    join public.class_sessions s on s.id = b.session_id
    where p.phone = v_phone and b.status = 'booked' and not b.attended and s.attendance_taken_at is not null;
    if v_last_absence + make_interval(days => v_settings.penalty_block_days) > now() then
      raise exception 'STUDENT_PENALIZED';
    end if;
  end if;

  if v_settings.max_bookings_per_day > 0 and (
    select count(*)
    from public.bookings b
    join public.profiles p on p.id = b.student_id
    join public.class_sessions s on s.id = b.session_id
    where p.phone = v_phone and b.status = 'booked'
      and (s.starts_at at time zone 'America/Sao_Paulo')::date = v_class_date
  ) >= v_settings.max_bookings_per_day then
    raise exception 'DAILY_LIMIT_REACHED';
  end if;

  if v_session.booked_count >= v_session.capacity then
    raise exception 'CLASS_FULL';                                      -- RN-08
  end if;

  insert into public.bookings (session_id, student_id)
  values (p_session_id, v_user)
  returning id into v_booking_id;

  delete from public.waitlist_entries where session_id = p_session_id and student_id = v_user;

  update public.class_sessions set booked_count = booked_count + 1 where id = p_session_id;
  return v_booking_id;
end;
$$;

-- Entrar na fila de uma aula lotada. Devolve a posição.
create or replace function public.join_waitlist(p_session_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_phone   text;
  v_session public.class_sessions%rowtype;
  v_pos     int;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  select phone into v_phone from public.profiles where id = v_user;
  if not found then
    raise exception 'IDENTITY_REQUIRED';
  end if;
  if not (public.settings()).waitlist_enabled then
    raise exception 'WAITLIST_DISABLED';
  end if;

  select * into v_session from public.class_sessions where id = p_session_id for update;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;
  if v_session.cancelled_at is not null then
    raise exception 'CLASS_CANCELLED';
  end if;
  if v_session.starts_at <= now() then
    raise exception 'CLASS_STARTED';
  end if;
  if exists (select 1 from public.bookings where session_id = p_session_id and student_id = v_user and status = 'booked') then
    raise exception 'ALREADY_BOOKED';
  end if;
  if public.phone_has_booking(p_session_id, v_phone) then
    raise exception 'PHONE_ALREADY_BOOKED';
  end if;
  if v_session.booked_count < v_session.capacity then
    raise exception 'CLASS_NOT_FULL';                                  -- tem vaga: é só reservar
  end if;

  insert into public.waitlist_entries (session_id, student_id) values (p_session_id, v_user)
  on conflict (session_id, student_id) do nothing;

  select count(*)::int into v_pos from public.waitlist_entries w
  where w.session_id = p_session_id
    and w.created_at <= (select created_at from public.waitlist_entries where session_id = p_session_id and student_id = v_user);
  return v_pos;
end;
$$;

-- Vaga aberta: o primeiro da fila vira reserva. Pula quem já tem reserva
-- nesta aula com o mesmo celular (reservou por outro aparelho).
create or replace function public.promote_waitlist(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.class_sessions%rowtype;
  v_entry   public.waitlist_entries%rowtype;
begin
  select * into v_session from public.class_sessions where id = p_session_id for update;
  if not found or v_session.cancelled_at is not null or v_session.starts_at <= now() then
    return;
  end if;

  while v_session.booked_count < v_session.capacity loop
    select * into v_entry from public.waitlist_entries
    where session_id = p_session_id order by created_at limit 1 for update;
    exit when not found;

    delete from public.waitlist_entries where id = v_entry.id;
    if not exists (select 1 from public.bookings where session_id = p_session_id and student_id = v_entry.student_id and status = 'booked')
       and not public.phone_has_booking(p_session_id, (select phone from public.profiles where id = v_entry.student_id)) then
      insert into public.bookings (session_id, student_id) values (p_session_id, v_entry.student_id);
      v_session.booked_count := v_session.booked_count + 1;
    end if;
  end loop;

  update public.class_sessions set booked_count = v_session.booked_count where id = p_session_id;
end;
$$;
