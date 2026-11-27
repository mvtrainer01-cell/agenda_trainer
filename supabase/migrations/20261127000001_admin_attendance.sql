-- =============================================================================
-- Painel do administrador: papel de admin, lista de chamada, presença e
-- pessoas sem reserva (RN-18 a RN-21).
--
-- Princípios (os mesmos da migração inicial):
--   * O admin é o ÚNICO usuário com login (e-mail e senha no Supabase Auth).
--     Ser admin = ter uma linha em public.staff. Sessão anônima de aluno
--     nunca está em staff.
--   * Tudo passa por funções security definer que chamam assert_admin().
--     Nenhuma política RLS dá acesso direto às tabelas novas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Quem é admin. Cadastro manual (ver docs/SUPABASE.md):
--   insert into public.staff (user_id) select id from auth.users where email = '...';
-- -----------------------------------------------------------------------------
create table public.staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.staff is 'Usuários com acesso ao painel do administrador.';

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;

create function public.assert_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if not public.is_admin() then
    raise exception 'NOT_ADMIN';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- RN-19: presença de quem reservou. Sem check = falta.
-- -----------------------------------------------------------------------------
alter table public.bookings
  add column attended    boolean not null default false,
  add column attended_at timestamptz;

-- -----------------------------------------------------------------------------
-- RN-20: pessoa que chegou sem reserva (avulso, aula experimental, aluno sem
-- reserva). Conta na ocupação (booked_count) e pode passar da capacidade (RN-21).
-- -----------------------------------------------------------------------------
create table public.walk_ins (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  full_name  text not null check (char_length(full_name) between 3 and 80),
  phone      text check (phone is null or phone ~ '^[1-9]{2}[0-9]{8,9}$'),
  kind       text not null check (kind in ('avulso', 'experimental', 'aluno')),
  present    boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index walk_ins_session_idx on public.walk_ins (session_id);
comment on table public.walk_ins is 'Pessoas adicionadas pelo admin na hora da aula (RN-20).';

-- -----------------------------------------------------------------------------
-- Leitura: aulas de um período com ocupação, avulsos e presenças salvas.
-- -----------------------------------------------------------------------------
create function public.admin_list_sessions(p_from date, p_to date)
returns table (
  session_id    uuid,
  modality_id   text,
  class_date    date,
  start_time    text,
  starts_at     timestamptz,
  duration_min  int,
  capacity      int,
  coach         text,
  room          text,
  booked_count  int,
  walk_in_count int,
  present_count int
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if p_to < p_from or p_to - p_from > 31 then
    raise exception 'OUT_OF_WINDOW';                                   -- protege contra consultas enormes
  end if;

  perform public.ensure_class_sessions(p_from, p_to);

  return query
  select s.id,
         s.modality_id,
         (s.starts_at at time zone 'America/Sao_Paulo')::date,
         to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
         s.starts_at,
         s.duration_min,
         s.capacity,
         s.coach,
         s.room,
         s.booked_count,
         (select count(*)::int from public.walk_ins w where w.session_id = s.id),
         (select count(*)::int from public.bookings b where b.session_id = s.id and b.status = 'booked' and b.attended)
           + (select count(*)::int from public.walk_ins w where w.session_id = s.id and w.present)
  from public.class_sessions s
  where s.starts_at >= (p_from::timestamp at time zone 'America/Sao_Paulo')
    and s.starts_at <  ((p_to + 1)::timestamp at time zone 'America/Sao_Paulo')
  order by s.starts_at;
end;
$$;

-- RN-18: lista de chamada (reservas ativas + pessoas sem reserva).
create function public.admin_get_roster(p_session_id uuid)
returns table (
  entry_id     uuid,
  kind         text,
  full_name    text,
  phone        text,
  plan_name    text,
  created_at   timestamptz,
  walk_in_type text,
  present      boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();

  return query
  select b.id, 'booking'::text, p.full_name, p.phone, p.plan_name, b.created_at, null::text, b.attended
  from public.bookings b
  join public.profiles p on p.id = b.student_id
  where b.session_id = p_session_id and b.status = 'booked'
  union all
  select w.id, 'walk_in'::text, w.full_name, w.phone, null::text, w.created_at, w.kind, w.present
  from public.walk_ins w
  where w.session_id = p_session_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- RN-19: grava a chamada. Ids presentes = check; o resto da lista = falta.
-- -----------------------------------------------------------------------------
create function public.admin_save_attendance(p_session_id uuid, p_present_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if not exists (select 1 from public.class_sessions where id = p_session_id) then
    raise exception 'CLASS_NOT_FOUND';
  end if;

  update public.bookings
     set attended    = (id = any (coalesce(p_present_ids, '{}'))),
         attended_at = case when id = any (coalesce(p_present_ids, '{}')) then coalesce(attended_at, now()) end
   where session_id = p_session_id and status = 'booked';

  update public.walk_ins
     set present = (id = any (coalesce(p_present_ids, '{}')))
   where session_id = p_session_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- RN-20/RN-21: adiciona pessoa sem reserva. SEM checagem de capacidade.
-- Mesmas regras de nome/telefone do aluno (src/domain/identity.ts); telefone opcional.
-- -----------------------------------------------------------------------------
create function public.admin_add_walk_in(
  p_session_id uuid,
  p_full_name  text,
  p_phone      text,
  p_kind       text,
  p_present    boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name  text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '');
  v_id    uuid;
begin
  perform public.assert_admin();

  if char_length(v_name) not between 3 and 80 then
    raise exception 'INVALID_NAME';
  end if;
  if v_phone is not null and char_length(v_phone) > 11 and v_phone like '55%' then
    v_phone := substr(v_phone, 3);
  end if;
  if v_phone is not null and v_phone !~ '^[1-9]{2}[0-9]{8,9}$' then
    raise exception 'INVALID_PHONE';
  end if;

  perform 1 from public.class_sessions where id = p_session_id for update;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;

  insert into public.walk_ins (session_id, full_name, phone, kind, present, created_by)
  values (p_session_id, v_name, v_phone, p_kind, coalesce(p_present, false), auth.uid())
  returning id into v_id;

  update public.class_sessions
     set booked_count = booked_count + 1                               -- RN-20 (pode passar da capacidade: RN-21)
   where id = p_session_id;

  return v_id;
end;
$$;

create function public.admin_remove_walk_in(p_walk_in_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  perform public.assert_admin();

  delete from public.walk_ins where id = p_walk_in_id returning session_id into v_session_id;
  if v_session_id is null then
    raise exception 'WALK_IN_NOT_FOUND';
  end if;

  update public.class_sessions
     set booked_count = greatest(booked_count - 1, 0)
   where id = v_session_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Segurança: RLS ligado e SEM políticas (acesso só pelas funções acima).
-- -----------------------------------------------------------------------------
alter table public.staff    enable row level security;
alter table public.walk_ins enable row level security;

revoke all on function public.is_admin()                                       from public, anon;
revoke all on function public.assert_admin()                                   from public, anon, authenticated;
revoke all on function public.admin_list_sessions(date, date)                  from public, anon;
revoke all on function public.admin_get_roster(uuid)                           from public, anon;
revoke all on function public.admin_save_attendance(uuid, uuid[])              from public, anon;
revoke all on function public.admin_add_walk_in(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.admin_remove_walk_in(uuid)                       from public, anon;

grant execute on function public.is_admin()                                       to authenticated;
grant execute on function public.admin_list_sessions(date, date)                  to authenticated;
grant execute on function public.admin_get_roster(uuid)                           to authenticated;
grant execute on function public.admin_save_attendance(uuid, uuid[])              to authenticated;
grant execute on function public.admin_add_walk_in(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.admin_remove_walk_in(uuid)                       to authenticated;
