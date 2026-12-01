-- =============================================================================
-- Gestão pelo administrador (docs/ADMIN-GESTAO.md).
--
--   * Equipe com papéis: admin (tudo) e professor (aulas e chamada).
--     Conta de professor por CÓDIGO DE CONVITE: o admin gera o código, o
--     professor cria a própria senha em /admin ("Primeiro acesso"). Um gatilho
--     em auth.users liga a conta nova ao convite. Sem servidor de e-mail.
--   * Locais cadastráveis; professor e local das aulas passam a ser
--     referências (trocar o nome vale em todo lugar).
--   * Grade, modalidades, exceções (feriados, aula cancelada, aula extra),
--     alunos (plano, bloqueio), regras configuráveis, lista de espera,
--     penalidade por falta, aviso no app, relatórios e histórico (audit_log).
--
-- Princípios (os mesmos das migrações anteriores):
--   * Toda escrita passa por funções security definer que conferem o papel
--     (assert_admin / assert_staff). RLS ligado e sem políticas de escrita.
--   * Códigos de erro iguais aos de src/domain/errors.ts.
--   * Leituras do painel devolvem jsonb (formato estável, sem conflito de nomes).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Equipe: papéis e convites
-- -----------------------------------------------------------------------------
alter table public.staff
  add column full_name text not null default 'Administrador' check (char_length(full_name) between 2 and 80),
  add column email     text,
  add column role      text not null default 'admin' check (role in ('admin', 'professor')),
  add column active    boolean not null default true;
alter table public.staff alter column full_name drop default;

update public.staff s set email = u.email from auth.users u where u.id = s.user_id;

-- Convite (kind = 'invite') ou nova senha (kind = 'reset'). O código vale uma vez.
create table public.staff_invites (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'invite' check (kind in ('invite', 'reset')),
  email       text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name   text not null check (char_length(full_name) between 2 and 80),
  role        text not null check (role in ('admin', 'professor')),
  code        text not null,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  used_at     timestamptz,
  revoked_at  timestamptz
);
create unique index staff_invites_one_open_per_email
  on public.staff_invites (lower(email)) where used_at is null and revoked_at is null;
comment on table public.staff_invites is 'Códigos de primeiro acesso e de nova senha da equipe.';

-- Admin = staff ativo com papel admin. Professor não acessa a gestão.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and active and role = 'admin');
$$;

create function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and active);
$$;

create function public.assert_staff()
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
  if not public.is_staff() then
    raise exception 'NOT_ADMIN';
  end if;
end;
$$;

-- Código curto e legível (8 caracteres, sem 0/O/1/I).
create function public.new_access_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 8);
$$;

-- Liga a conta recém-criada ao convite (mesmo e-mail + código válido).
create function public.handle_staff_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.staff_invites%rowtype;
begin
  if new.email is null then
    return new;
  end if;

  select * into v_invite
  from public.staff_invites
  where kind = 'invite'
    and lower(email) = lower(new.email)
    and code = upper(coalesce(new.raw_user_meta_data ->> 'invite_code', ''))
    and used_at is null and revoked_at is null and expires_at > now()
  for update;

  if found then
    insert into public.staff (user_id, full_name, email, role)
    values (new.id, v_invite.full_name, new.email, v_invite.role)
    on conflict (user_id) do nothing;
    update public.staff_invites set used_at = now() where id = v_invite.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created_staff
  after insert on auth.users
  for each row execute function public.handle_staff_signup();

-- -----------------------------------------------------------------------------
-- 2. Histórico de ações do painel (11.2)
-- -----------------------------------------------------------------------------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid,
  actor_name text,
  action     text not null,
  details    jsonb not null default '{}'
);
create index audit_log_at_idx on public.audit_log (at desc);
comment on table public.audit_log is 'Quem alterou o quê no painel e quando.';

create function public.audit(p_action text, p_details jsonb default '{}')
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (actor_id, actor_name, action, details)
  values (auth.uid(), (select full_name from public.staff where user_id = auth.uid()), p_action, coalesce(p_details, '{}'));
$$;

-- -----------------------------------------------------------------------------
-- 3. Locais (2.x)
-- -----------------------------------------------------------------------------
create table public.locations (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 2 and 60),
  max_capacity int check (max_capacity > 0),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create unique index locations_name_idx on public.locations (lower(name));
comment on table public.locations is 'Locais onde as aulas acontecem.';

-- Os textos atuais viram locais.
insert into public.locations (name)
select distinct btrim(room) from public.modalities where char_length(btrim(room)) >= 2
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 4. Modalidades, grade e aulas: professor e local por referência
-- -----------------------------------------------------------------------------
alter table public.modalities
  add column location_id uuid references public.locations (id) on delete set null,
  add column coach_id    uuid references public.staff (user_id) on delete set null;
update public.modalities m set location_id = l.id from public.locations l where lower(l.name) = lower(btrim(m.room));

alter table public.schedule_templates
  add column capacity    int check (capacity > 0),                 -- vazio = da modalidade
  add column location_id uuid references public.locations (id) on delete set null,
  add column coach_id    uuid references public.staff (user_id) on delete set null,
  add column valid_from  date;                                      -- vigência (5.5)

alter table public.class_sessions
  add column location_id         uuid references public.locations (id) on delete set null,
  add column coach_id            uuid references public.staff (user_id) on delete set null,
  add column cancelled_at        timestamptz,
  add column cancel_reason       text,
  add column attendance_taken_at timestamptz;
update public.class_sessions s set location_id = l.id from public.locations l where lower(l.name) = lower(btrim(s.room));

drop view public.admin_bookings;
alter table public.modalities     drop column coach, drop column room;
alter table public.class_sessions drop column coach, drop column room;

-- Reservas: quem cancelou e por quê (aviso ao aluno, 6.5).
alter table public.bookings
  add column cancelled_by  text check (cancelled_by in ('student', 'admin')),
  add column cancel_reason text;

-- -----------------------------------------------------------------------------
-- 5. Feriados e dias fechados (6.1)
-- -----------------------------------------------------------------------------
create table public.closures (
  day        date primary key,
  reason     text not null check (char_length(reason) between 2 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.closures is 'Dias em que a academia não abre: nenhuma aula é gerada.';

-- -----------------------------------------------------------------------------
-- 6. Alunos por celular: plano e bloqueio valem para todos os aparelhos (8.x)
-- -----------------------------------------------------------------------------
create table public.student_accounts (
  phone            text primary key check (phone ~ '^[1-9]{2}[0-9]{8,9}$'),
  plan_name        text check (char_length(plan_name) <= 40),
  plan_valid_until date,
  blocked_at       timestamptz,
  blocked_reason   text check (char_length(blocked_reason) <= 120),
  updated_at       timestamptz not null default now()
);
comment on table public.student_accounts is 'Dados do aluno definidos pelo admin (por celular, vale para todos os aparelhos).';

insert into public.student_accounts (phone, plan_name, plan_valid_until)
select distinct on (phone) phone, plan_name, plan_valid_until
from public.profiles
order by phone, updated_at desc
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- 7. Regras configuráveis + aviso no app (9.x, 10.4). Uma linha só.
-- -----------------------------------------------------------------------------
create table public.app_settings (
  id                     boolean primary key default true check (id),
  cancel_deadline_hours  int not null default 2 check (cancel_deadline_hours between 0 and 48),
  booking_window_weeks   int not null default 2 check (booking_window_weeks between 1 and 4),
  booking_cutoff_minutes int not null default 0 check (booking_cutoff_minutes between 0 and 240),
  max_bookings_per_day   int not null default 0 check (max_bookings_per_day between 0 and 10),
  show_coach             boolean not null default false,
  waitlist_enabled       boolean not null default false,
  penalty_enabled        boolean not null default false,
  penalty_absences       int not null default 3 check (penalty_absences between 1 and 20),
  penalty_window_days    int not null default 30 check (penalty_window_days between 1 and 120),
  penalty_block_days     int not null default 7 check (penalty_block_days between 1 and 60),
  announcement_text      text check (char_length(announcement_text) <= 280),
  announcement_until     date,
  updated_at             timestamptz not null default now()
);
insert into public.app_settings default values;
comment on table public.app_settings is 'Regras de reserva configuráveis pelo admin e aviso no topo do app.';

create function public.settings()
returns public.app_settings
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.app_settings where id;
$$;

-- -----------------------------------------------------------------------------
-- 8. Lista de espera (9.6)
-- -----------------------------------------------------------------------------
create table public.waitlist_entries (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (session_id, student_id)
);
create index waitlist_session_idx on public.waitlist_entries (session_id, created_at);

-- =============================================================================
-- Funções de apoio
-- =============================================================================

-- Janela configurável: segunda da semana atual até sábado da última semana visível.
create or replace function public.booking_window_end()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select public.booking_window_start() + (select (booking_window_weeks - 1) * 7 + 5 from public.app_settings where id);
$$;

-- Geração das aulas: respeita vigência, dias fechados e valores próprios do horário.
create or replace function public.ensure_class_sessions(p_from date, p_to date)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.class_sessions (template_id, modality_id, starts_at, duration_min, capacity, location_id, coach_id)
  select t.id,
         m.id,
         (g.day::date + t.start_time) at time zone 'America/Sao_Paulo',
         m.duration_min,
         coalesce(t.capacity, m.capacity),
         coalesce(t.location_id, m.location_id),
         coalesce(t.coach_id, m.coach_id)
  from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g (day)
  join public.schedule_templates t
    on t.weekday = extract(isodow from g.day)::int and t.active
   and (t.valid_from is null or g.day::date >= t.valid_from)
  join public.modalities m on m.id = t.modality_id and m.active
  where not exists (select 1 from public.closures c where c.day = g.day::date)
  on conflict (modality_id, starts_at) do nothing;
$$;

-- Depois de mudar grade/modalidade: aulas FUTURAS sem ninguém são refeitas com os
-- dados novos. As que já têm reserva ficam como estão (o admin decide).
-- Devolve quantas aulas futuras com reserva foram mantidas.
create function public.refresh_future_sessions(p_template_ids uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kept int;
begin
  delete from public.class_sessions
  where template_id = any (p_template_ids)
    and starts_at > now()
    and booked_count = 0
    and cancelled_at is null
    and not exists (select 1 from public.waitlist_entries w where w.session_id = class_sessions.id);

  select count(*)::int into v_kept
  from public.class_sessions
  where template_id = any (p_template_ids) and starts_at > now() and cancelled_at is null;

  perform public.ensure_class_sessions(public.booking_window_start(), public.booking_window_end());
  return v_kept;
end;
$$;

-- Promove a fila de espera enquanto houver vaga (9.6).
create function public.promote_waitlist(p_session_id uuid)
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
    if not exists (select 1 from public.bookings where session_id = p_session_id and student_id = v_entry.student_id and status = 'booked') then
      insert into public.bookings (session_id, student_id) values (p_session_id, v_entry.student_id);
      v_session.booked_count := v_session.booked_count + 1;
    end if;
  end loop;

  update public.class_sessions set booked_count = v_session.booked_count where id = p_session_id;
end;
$$;

-- Cancela uma aula: reservas canceladas pela academia, fila e avulsos removidos.
create function public.cancel_session_internal(p_session_id uuid, p_reason text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bookings int;
begin
  update public.bookings
     set status = 'cancelled', cancelled_at = now(), cancelled_by = 'admin', cancel_reason = p_reason
   where session_id = p_session_id and status = 'booked';
  get diagnostics v_bookings = row_count;

  delete from public.waitlist_entries where session_id = p_session_id;
  delete from public.walk_ins where session_id = p_session_id;

  update public.class_sessions
     set cancelled_at = now(), cancel_reason = p_reason, booked_count = 0
   where id = p_session_id;
  return v_bookings;
end;
$$;

-- Faltas que contam para a penalidade (só aulas com chamada feita).
create function public.recent_absences(p_phone text, p_days int)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.bookings b
  join public.profiles p on p.id = b.student_id
  join public.class_sessions s on s.id = b.session_id
  where p.phone = p_phone
    and b.status = 'booked' and not b.attended
    and s.attendance_taken_at is not null
    and s.starts_at >= now() - make_interval(days => p_days)
    and s.starts_at < now();
$$;

-- =============================================================================
-- App do aluno
-- =============================================================================

-- Aviso e regras que o app precisa para desenhar a tela.
create function public.get_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'cancel_deadline_hours',  s.cancel_deadline_hours,
    'booking_window_weeks',   s.booking_window_weeks,
    'booking_cutoff_minutes', s.booking_cutoff_minutes,
    'show_coach',             s.show_coach,
    'waitlist_enabled',       s.waitlist_enabled,
    'announcement',           case when s.announcement_text is not null and char_length(btrim(s.announcement_text)) > 0
                                    and (s.announcement_until is null
                                         or s.announcement_until >= (now() at time zone 'America/Sao_Paulo')::date)
                                   then s.announcement_text end
  )
  from public.app_settings s where s.id;
$$;

-- O aparelho novo herda o plano definido pelo admin para aquele celular.
create or replace function public.save_my_identity(p_full_name text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_name  text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if char_length(v_name) not between 3 and 80 then
    raise exception 'INVALID_NAME';
  end if;
  if char_length(v_phone) > 11 and v_phone like '55%' then
    v_phone := substr(v_phone, 3);
  end if;
  if v_phone !~ '^[1-9]{2}[0-9]{8,9}$' then
    raise exception 'INVALID_PHONE';
  end if;

  insert into public.profiles (id, full_name, phone, plan_name, plan_valid_until)
  select v_user, v_name, v_phone, a.plan_name, a.plan_valid_until
  from (select 1) x
  left join public.student_accounts a on a.phone = v_phone
  on conflict (id) do update
    set full_name = excluded.full_name, phone = excluded.phone, updated_at = now(),
        plan_name = coalesce(excluded.plan_name, public.profiles.plan_name),
        plan_valid_until = coalesce(excluded.plan_valid_until, public.profiles.plan_valid_until);
end;
$$;

drop function public.list_classes();
create function public.list_classes()
returns table (
  session_id        uuid,
  modality_id       text,
  class_date        date,
  start_time        text,
  starts_at         timestamptz,
  duration_min      int,
  capacity          int,
  coach             text,
  room              text,
  booked_count      int,
  my_booking_id     uuid,
  cancelled         boolean,
  cancel_reason     text,
  my_waitlist_position int
)
language sql
security definer
set search_path = ''
as $$
  select public.ensure_class_sessions(public.booking_window_start(), public.booking_window_end());

  select s.id,
         s.modality_id,
         (s.starts_at at time zone 'America/Sao_Paulo')::date,
         to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
         s.starts_at,
         s.duration_min,
         s.capacity,
         coalesce(st.full_name, ''),
         coalesce(l.name, ''),
         s.booked_count,
         b.id,
         s.cancelled_at is not null,
         s.cancel_reason,
         case when w.id is null then null
              else (select count(*)::int from public.waitlist_entries w2
                    where w2.session_id = s.id and w2.created_at <= w.created_at) end
  from public.class_sessions s
  left join public.locations l on l.id = s.location_id
  left join public.staff st    on st.user_id = s.coach_id
  left join public.bookings b
         on b.session_id = s.id and b.student_id = auth.uid() and b.status = 'booked'
  left join public.waitlist_entries w
         on w.session_id = s.id and w.student_id = auth.uid()
  where s.starts_at >= (public.booking_window_start()::timestamp at time zone 'America/Sao_Paulo')
    and s.starts_at <  ((public.booking_window_end() + 1)::timestamp at time zone 'America/Sao_Paulo')
  order by s.starts_at;
$$;

-- Reservas ativas + as canceladas pela academia em aulas futuras (o aluno vê o aviso).
drop function public.list_my_bookings();
create function public.list_my_bookings()
returns table (
  booking_id    uuid,
  booked_at     timestamptz,
  session_id    uuid,
  modality_id   text,
  class_date    date,
  start_time    text,
  starts_at     timestamptz,
  duration_min  int,
  capacity      int,
  coach         text,
  room          text,
  status        text,
  cancel_reason text
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id,
         b.created_at,
         s.id,
         s.modality_id,
         (s.starts_at at time zone 'America/Sao_Paulo')::date,
         to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
         s.starts_at,
         s.duration_min,
         s.capacity,
         coalesce(st.full_name, ''),
         coalesce(l.name, ''),
         b.status,
         b.cancel_reason
  from public.bookings b
  join public.class_sessions s on s.id = b.session_id
  left join public.locations l on l.id = s.location_id
  left join public.staff st    on st.user_id = s.coach_id
  where b.student_id = auth.uid()
    and (b.status = 'booked' or (b.cancelled_by = 'admin' and s.starts_at > now()))
  order by s.starts_at;
$$;

-- Reservar: regras de sempre + aula cancelada, prazo para reservar, aluno
-- bloqueado, penalidade por falta e limite por dia (todas configuráveis).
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
    raise exception 'ALREADY_BOOKED';                                  -- RN-07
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

-- Cancelar: prazo configurável; a vaga vai para a fila de espera.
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

  if v_starts_at - now() <= make_interval(hours => (public.settings()).cancel_deadline_hours) then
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

-- Entrar na fila de uma aula lotada. Devolve a posição.
create function public.join_waitlist(p_session_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_session public.class_sessions%rowtype;
  v_pos     int;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if not exists (select 1 from public.profiles where id = v_user) then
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

create function public.leave_waitlist(p_session_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.waitlist_entries where session_id = p_session_id and student_id = auth.uid();
$$;

-- =============================================================================
-- Painel: quem está logado
-- =============================================================================
create function public.my_staff_profile()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('user_id', user_id, 'full_name', full_name, 'email', email, 'role', role)
  from public.staff where user_id = auth.uid() and active;
$$;

-- Primeiro acesso / nova senha: confere o código antes de criar a conta.
-- Devolve 'invite', 'reset' ou null.
create function public.check_staff_code(p_email text, p_code text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select kind from public.staff_invites
  where lower(email) = lower(btrim(p_email)) and code = upper(btrim(p_code))
    and used_at is null and revoked_at is null and expires_at > now()
  limit 1;
$$;

-- Nova senha com o código gerado pelo admin (sem e-mail).
create function public.redeem_reset_code(p_email text, p_code text, p_password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.staff_invites%rowtype;
begin
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'WEAK_PASSWORD';
  end if;

  select * into v_invite from public.staff_invites
  where kind = 'reset' and lower(email) = lower(btrim(p_email)) and code = upper(btrim(p_code))
    and used_at is null and revoked_at is null and expires_at > now()
  for update;
  if not found then
    raise exception 'INVALID_CODE';
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
   where lower(email) = lower(v_invite.email);
  update public.staff_invites set used_at = now() where id = v_invite.id;
end;
$$;

-- =============================================================================
-- Painel: aulas e chamada (admin e professor)
-- =============================================================================
drop function public.admin_list_sessions(date, date);
create function public.admin_list_sessions(p_from date, p_to date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_staff();
  if p_to < p_from or p_to - p_from > 31 then
    raise exception 'OUT_OF_WINDOW';
  end if;

  perform public.ensure_class_sessions(p_from, p_to);

  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.starts_at)
    from (
      select s.id                                                              as session_id,
             s.modality_id,
             (s.starts_at at time zone 'America/Sao_Paulo')::date              as class_date,
             to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI') as start_time,
             s.starts_at,
             s.duration_min,
             s.capacity,
             coalesce(st.full_name, '')                                        as coach,
             coalesce(l.name, '')                                              as room,
             s.coach_id,
             s.location_id,
             s.booked_count,
             (select count(*)::int from public.walk_ins w where w.session_id = s.id) as walk_in_count,
             (select count(*)::int from public.bookings b where b.session_id = s.id and b.status = 'booked' and b.attended)
               + (select count(*)::int from public.walk_ins w where w.session_id = s.id and w.present) as present_count,
             (select count(*)::int from public.waitlist_entries w where w.session_id = s.id) as waitlist_count,
             s.cancelled_at is not null                                        as cancelled,
             s.cancel_reason,
             s.template_id is null                                             as is_extra
      from public.class_sessions s
      left join public.locations l on l.id = s.location_id
      left join public.staff st    on st.user_id = s.coach_id
      where s.starts_at >= (p_from::timestamp at time zone 'America/Sao_Paulo')
        and s.starts_at <  ((p_to + 1)::timestamp at time zone 'America/Sao_Paulo')
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_get_roster(p_session_id uuid)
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
  perform public.assert_staff();

  return query
  select b.id, 'booking'::text, p.full_name, p.phone, coalesce(a.plan_name, p.plan_name), b.created_at, null::text, b.attended
  from public.bookings b
  join public.profiles p on p.id = b.student_id
  left join public.student_accounts a on a.phone = p.phone
  where b.session_id = p_session_id and b.status = 'booked'
  union all
  select w.id, 'walk_in'::text, w.full_name, w.phone, null::text, w.created_at, w.kind, w.present
  from public.walk_ins w
  where w.session_id = p_session_id;
end;
$$;

create or replace function public.admin_save_attendance(p_session_id uuid, p_present_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_staff();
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

  update public.class_sessions set attendance_taken_at = now() where id = p_session_id;
end;
$$;

create or replace function public.admin_add_walk_in(
  p_session_id uuid, p_full_name text, p_phone text, p_kind text, p_present boolean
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
  perform public.assert_staff();

  if char_length(v_name) not between 3 and 80 then
    raise exception 'INVALID_NAME';
  end if;
  if v_phone is not null and char_length(v_phone) > 11 and v_phone like '55%' then
    v_phone := substr(v_phone, 3);
  end if;
  if v_phone is not null and v_phone !~ '^[1-9]{2}[0-9]{8,9}$' then
    raise exception 'INVALID_PHONE';
  end if;

  perform 1 from public.class_sessions where id = p_session_id and cancelled_at is null for update;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;

  insert into public.walk_ins (session_id, full_name, phone, kind, present, created_by)
  values (p_session_id, v_name, v_phone, p_kind, coalesce(p_present, false), auth.uid())
  returning id into v_id;

  update public.class_sessions set booked_count = booked_count + 1 where id = p_session_id;
  return v_id;
end;
$$;

create or replace function public.admin_remove_walk_in(p_walk_in_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  perform public.assert_staff();

  delete from public.walk_ins where id = p_walk_in_id returning session_id into v_session_id;
  if v_session_id is null then
    raise exception 'WALK_IN_NOT_FOUND';
  end if;

  update public.class_sessions set booked_count = greatest(booked_count - 1, 0) where id = v_session_id;
  perform public.promote_waitlist(v_session_id);
end;
$$;

-- =============================================================================
-- Painel: reservas (7.x) — só admin
-- =============================================================================
create function public.admin_cancel_booking(p_booking_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  perform public.assert_admin();

  update public.bookings
     set status = 'cancelled', cancelled_at = now(), cancelled_by = 'admin', cancel_reason = nullif(btrim(p_reason), '')
   where id = p_booking_id and status = 'booked'
  returning session_id into v_session_id;
  if v_session_id is null then
    raise exception 'BOOKING_NOT_FOUND';
  end if;

  update public.class_sessions set booked_count = greatest(booked_count - 1, 0) where id = v_session_id;
  perform public.promote_waitlist(v_session_id);
  perform public.audit('booking.cancel', jsonb_build_object('booking_id', p_booking_id, 'reason', p_reason));
end;
$$;

-- Reserva em nome do aluno (pelo celular). p_force = pode passar da capacidade (RN-21).
create function public.admin_book_for_student(p_session_id uuid, p_phone text, p_force boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid;
  v_session public.class_sessions%rowtype;
  v_id      uuid;
begin
  perform public.assert_admin();

  select id into v_student from public.profiles
  where phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
  order by updated_at desc limit 1;
  if v_student is null then
    raise exception 'STUDENT_NOT_FOUND';
  end if;

  select * into v_session from public.class_sessions where id = p_session_id for update;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;
  if v_session.cancelled_at is not null then
    raise exception 'CLASS_CANCELLED';
  end if;
  if exists (
    select 1 from public.bookings b join public.profiles p on p.id = b.student_id
    where b.session_id = p_session_id and b.status = 'booked' and p.phone = (select phone from public.profiles where id = v_student)
  ) then
    raise exception 'ALREADY_BOOKED';
  end if;
  if not coalesce(p_force, false) and v_session.booked_count >= v_session.capacity then
    raise exception 'CLASS_FULL';
  end if;

  insert into public.bookings (session_id, student_id) values (p_session_id, v_student) returning id into v_id;
  delete from public.waitlist_entries where session_id = p_session_id and student_id = v_student;
  update public.class_sessions set booked_count = booked_count + 1 where id = p_session_id;
  perform public.audit('booking.create_for_student', jsonb_build_object('session_id', p_session_id, 'phone', p_phone));
  return v_id;
end;
$$;

-- Move a reserva para outra aula (7.4).
create function public.admin_move_booking(p_booking_id uuid, p_target_session_id uuid, p_force boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_phone   text;
  v_new     uuid;
begin
  perform public.assert_admin();

  select * into v_booking from public.bookings where id = p_booking_id and status = 'booked' for update;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  if v_booking.session_id = p_target_session_id then
    raise exception 'ALREADY_BOOKED';
  end if;
  select phone into v_phone from public.profiles where id = v_booking.student_id;

  v_new := public.admin_book_for_student(p_target_session_id, v_phone, p_force);
  perform public.admin_cancel_booking(p_booking_id, 'Movida para outra aula');
  perform public.audit('booking.move', jsonb_build_object('booking_id', p_booking_id, 'to_session_id', p_target_session_id));
  return v_new;
end;
$$;

-- =============================================================================
-- Painel: aulas (exceções, 6.x) — só admin
-- =============================================================================
create function public.admin_cancel_session(p_session_id uuid, p_reason text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_count  int;
begin
  perform public.assert_admin();
  if v_reason is null or char_length(v_reason) > 80 then
    raise exception 'INVALID_REASON';
  end if;
  perform 1 from public.class_sessions where id = p_session_id and cancelled_at is null for update;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;

  v_count := public.cancel_session_internal(p_session_id, v_reason);
  perform public.audit('session.cancel', jsonb_build_object('session_id', p_session_id, 'reason', v_reason, 'bookings', v_count));
  return v_count;
end;
$$;

create function public.admin_restore_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if exists (
    select 1 from public.class_sessions s join public.closures c
      on c.day = (s.starts_at at time zone 'America/Sao_Paulo')::date
    where s.id = p_session_id
  ) then
    raise exception 'DAY_CLOSED';
  end if;
  update public.class_sessions set cancelled_at = null, cancel_reason = null where id = p_session_id and cancelled_at is not null;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;
  perform public.audit('session.restore', jsonb_build_object('session_id', p_session_id));
end;
$$;

-- Aula fora da grade (6.3).
create function public.admin_create_extra_session(
  p_date date, p_time time, p_modality_id text, p_capacity int, p_duration_min int, p_location_id uuid, p_coach_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mod public.modalities%rowtype;
  v_starts timestamptz := (p_date + p_time) at time zone 'America/Sao_Paulo';
  v_id uuid;
begin
  perform public.assert_admin();
  select * into v_mod from public.modalities where id = p_modality_id;
  if not found then
    raise exception 'MODALITY_NOT_FOUND';
  end if;
  if v_starts <= now() then
    raise exception 'CLASS_STARTED';
  end if;
  if exists (select 1 from public.closures where day = p_date) then
    raise exception 'DAY_CLOSED';
  end if;
  if exists (select 1 from public.class_sessions where modality_id = p_modality_id and starts_at = v_starts) then
    raise exception 'DUPLICATE_SLOT';
  end if;

  insert into public.class_sessions (template_id, modality_id, starts_at, duration_min, capacity, location_id, coach_id)
  values (null, p_modality_id, v_starts,
          coalesce(p_duration_min, v_mod.duration_min), coalesce(p_capacity, v_mod.capacity),
          coalesce(p_location_id, v_mod.location_id), coalesce(p_coach_id, v_mod.coach_id))
  returning id into v_id;

  perform public.audit('session.create_extra', jsonb_build_object('session_id', v_id, 'date', p_date, 'time', p_time, 'modality_id', p_modality_id));
  return v_id;
end;
$$;

-- Ajusta UMA aula (6.4). Horário não muda aqui: para trocar, cancele e crie uma extra.
create function public.admin_update_session(
  p_session_id uuid, p_capacity int, p_duration_min int, p_location_id uuid, p_coach_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if p_capacity is null or p_capacity < 1 or p_duration_min is null or p_duration_min < 5 then
    raise exception 'INVALID_VALUE';
  end if;
  update public.class_sessions
     set capacity = p_capacity, duration_min = p_duration_min, location_id = p_location_id, coach_id = p_coach_id
   where id = p_session_id;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;
  perform public.promote_waitlist(p_session_id);
  perform public.audit('session.update', jsonb_build_object('session_id', p_session_id, 'capacity', p_capacity));
end;
$$;

-- Fecha a academia num dia (6.1). Devolve aulas e reservas canceladas.
create function public.admin_close_day(p_day date, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason   text := nullif(btrim(coalesce(p_reason, '')), '');
  v_session  uuid;
  v_sessions int := 0;
  v_bookings int := 0;
begin
  perform public.assert_admin();
  if v_reason is null or char_length(v_reason) > 80 then
    raise exception 'INVALID_REASON';
  end if;
  if p_day < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'OUT_OF_WINDOW';
  end if;

  insert into public.closures (day, reason, created_by) values (p_day, v_reason, auth.uid())
  on conflict (day) do update set reason = excluded.reason;

  for v_session in
    select id from public.class_sessions
    where (starts_at at time zone 'America/Sao_Paulo')::date = p_day and cancelled_at is null
    for update
  loop
    v_bookings := v_bookings + public.cancel_session_internal(v_session, v_reason);
    v_sessions := v_sessions + 1;
  end loop;

  perform public.audit('day.close', jsonb_build_object('day', p_day, 'reason', v_reason, 'sessions', v_sessions, 'bookings', v_bookings));
  return jsonb_build_object('sessions', v_sessions, 'bookings', v_bookings);
end;
$$;

-- Reabre o dia: as aulas voltam (as reservas canceladas não voltam).
create function public.admin_reopen_day(p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  delete from public.closures where day = p_day;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  update public.class_sessions set cancelled_at = null, cancel_reason = null
   where (starts_at at time zone 'America/Sao_Paulo')::date = p_day and cancelled_at is not null;
  perform public.ensure_class_sessions(p_day, p_day);
  perform public.audit('day.reopen', jsonb_build_object('day', p_day));
end;
$$;

-- Dias fechados e aulas canceladas/extras a partir de hoje.
create function public.admin_list_exceptions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'closures', coalesce((
      select jsonb_agg(jsonb_build_object('day', c.day, 'reason', c.reason) order by c.day)
      from public.closures c where c.day >= v_today), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'session_id', s.id, 'modality_id', s.modality_id,
               'class_date', (s.starts_at at time zone 'America/Sao_Paulo')::date,
               'start_time', to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
               'cancelled', s.cancelled_at is not null, 'cancel_reason', s.cancel_reason,
               'is_extra', s.template_id is null, 'capacity', s.capacity, 'booked_count', s.booked_count)
             order by s.starts_at)
      from public.class_sessions s
      where s.starts_at >= (v_today::timestamp at time zone 'America/Sao_Paulo')
        and (s.cancelled_at is not null or s.template_id is null)
        and not exists (select 1 from public.closures c where c.day = (s.starts_at at time zone 'America/Sao_Paulo')::date)
    ), '[]'::jsonb)
  );
end;
$$;

-- =============================================================================
-- Painel: estrutura (equipe, locais, modalidades, grade) — só admin
-- =============================================================================
create function public.admin_list_staff()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', s.user_id, 'full_name', s.full_name, 'email', s.email, 'role', s.role,
               'active', s.active, 'created_at', s.created_at, 'is_me', s.user_id = auth.uid())
             order by s.active desc, s.role, s.full_name)
      from public.staff s), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'kind', i.kind, 'email', i.email, 'full_name', i.full_name, 'role', i.role,
               'code', i.code, 'expires_at', i.expires_at)
             order by i.created_at desc)
      from public.staff_invites i
      where i.used_at is null and i.revoked_at is null and i.expires_at > now()), '[]'::jsonb)
  );
end;
$$;

-- Convite de primeiro acesso. Devolve o código.
create function public.admin_invite_staff(p_email text, p_full_name text, p_role text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name  text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_code  text := public.new_access_code();
begin
  perform public.assert_admin();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_EMAIL';
  end if;
  if char_length(v_name) not between 2 and 80 then
    raise exception 'INVALID_NAME';
  end if;
  if p_role not in ('admin', 'professor') then
    raise exception 'INVALID_VALUE';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'EMAIL_IN_USE';
  end if;

  update public.staff_invites set revoked_at = now()
   where lower(email) = v_email and used_at is null and revoked_at is null;
  insert into public.staff_invites (kind, email, full_name, role, code, created_by)
  values ('invite', v_email, v_name, p_role, v_code, auth.uid());

  perform public.audit('staff.invite', jsonb_build_object('email', v_email, 'role', p_role));
  return v_code;
end;
$$;

create function public.admin_revoke_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  update public.staff_invites set revoked_at = now() where id = p_invite_id and used_at is null and revoked_at is null;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  perform public.audit('staff.revoke_invite', jsonb_build_object('invite_id', p_invite_id));
end;
$$;

-- Código de nova senha para alguém da equipe (1.5).
create function public.admin_create_reset_code(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff public.staff%rowtype;
  v_code  text := public.new_access_code();
begin
  perform public.assert_admin();
  select * into v_staff from public.staff where user_id = p_user_id;
  if not found or v_staff.email is null then
    raise exception 'NOT_FOUND';
  end if;

  update public.staff_invites set revoked_at = now()
   where lower(email) = lower(v_staff.email) and used_at is null and revoked_at is null;
  insert into public.staff_invites (kind, email, full_name, role, code, created_by, expires_at)
  values ('reset', lower(v_staff.email), v_staff.full_name, v_staff.role, v_code, auth.uid(), now() + interval '2 days');

  perform public.audit('staff.reset_code', jsonb_build_object('user_id', p_user_id));
  return v_code;
end;
$$;

-- Nome, papel e ativo. Ninguém altera o próprio papel/acesso; sempre sobra 1 admin ativo.
create function public.admin_update_staff(p_user_id uuid, p_full_name text, p_role text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_old  public.staff%rowtype;
begin
  perform public.assert_admin();
  if char_length(v_name) not between 2 and 80 then
    raise exception 'INVALID_NAME';
  end if;
  if p_role not in ('admin', 'professor') then
    raise exception 'INVALID_VALUE';
  end if;

  select * into v_old from public.staff where user_id = p_user_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if p_user_id = auth.uid() and (p_role <> v_old.role or not p_active) then
    raise exception 'CANNOT_CHANGE_SELF';
  end if;

  update public.staff set full_name = v_name, role = p_role, active = p_active where user_id = p_user_id;
  if not exists (select 1 from public.staff where role = 'admin' and active) then
    raise exception 'LAST_ADMIN';
  end if;
  perform public.audit('staff.update', jsonb_build_object('user_id', p_user_id, 'role', p_role, 'active', p_active));
end;
$$;

-- Exclui a conta (login) de alguém da equipe. O histórico de chamadas continua.
create function public.admin_remove_staff(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if p_user_id = auth.uid() then
    raise exception 'CANNOT_CHANGE_SELF';
  end if;
  if not exists (select 1 from public.staff where user_id = p_user_id) then
    raise exception 'NOT_FOUND';
  end if;
  perform public.audit('staff.remove', jsonb_build_object('user_id', p_user_id,
    'email', (select email from public.staff where user_id = p_user_id)));
  delete from auth.users where id = p_user_id;                         -- staff cai em cascata
end;
$$;

create function public.admin_list_locations()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_staff();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', l.id, 'name', l.name, 'max_capacity', l.max_capacity, 'active', l.active,
             'modality_count', (select count(*)::int from public.modalities m where m.location_id = l.id))
           order by l.active desc, l.name)
    from public.locations l), '[]'::jsonb);
end;
$$;

create function public.admin_save_location(p_id uuid, p_name text, p_max_capacity int, p_active boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_id   uuid := p_id;
begin
  perform public.assert_admin();
  if char_length(v_name) not between 2 and 60 then
    raise exception 'INVALID_NAME';
  end if;
  if p_max_capacity is not null and p_max_capacity < 1 then
    raise exception 'INVALID_VALUE';
  end if;
  if exists (select 1 from public.locations where lower(name) = lower(v_name) and id is distinct from p_id) then
    raise exception 'DUPLICATE_NAME';
  end if;

  if v_id is null then
    insert into public.locations (name, max_capacity, active) values (v_name, p_max_capacity, coalesce(p_active, true))
    returning id into v_id;
  else
    update public.locations set name = v_name, max_capacity = p_max_capacity, active = coalesce(p_active, true) where id = v_id;
    if not found then
      raise exception 'NOT_FOUND';
    end if;
  end if;
  perform public.audit('location.save', jsonb_build_object('id', v_id, 'name', v_name));
  return v_id;
end;
$$;

create function public.admin_list_modalities()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_staff();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'name', m.name, 'color', m.color, 'capacity', m.capacity, 'duration_min', m.duration_min,
             'location_id', m.location_id, 'coach_id', m.coach_id, 'sort_order', m.sort_order, 'active', m.active,
             'template_count', (select count(*)::int from public.schedule_templates t where t.modality_id = m.id and t.active))
           order by m.sort_order, m.name)
    from public.modalities m), '[]'::jsonb);
end;
$$;

-- Cria/edita modalidade. Devolve { id, kept } (kept = aulas futuras com reserva mantidas).
create function public.admin_save_modality(
  p_id text, p_name text, p_color text, p_capacity int, p_duration_min int,
  p_location_id uuid, p_coach_id uuid, p_sort_order int, p_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_id   text := p_id;
  v_kept int := 0;
begin
  perform public.assert_admin();
  if char_length(v_name) not between 2 and 40 then
    raise exception 'INVALID_NAME';
  end if;
  if coalesce(p_color, '') !~ '^#[0-9a-fA-F]{6}$' or p_capacity is null or p_capacity < 1
     or p_duration_min is null or p_duration_min < 5 or p_duration_min > 240 then
    raise exception 'INVALID_VALUE';
  end if;
  if exists (select 1 from public.modalities where lower(name) = lower(v_name) and id is distinct from p_id) then
    raise exception 'DUPLICATE_NAME';
  end if;

  if v_id is null then
    v_id := 'm-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into public.modalities (id, name, color, capacity, duration_min, location_id, coach_id, sort_order, active)
    values (v_id, v_name, p_color, p_capacity, p_duration_min, p_location_id, p_coach_id,
            coalesce(p_sort_order, (select coalesce(max(sort_order), 0) + 1 from public.modalities)), coalesce(p_active, true));
  else
    update public.modalities
       set name = v_name, color = p_color, capacity = p_capacity, duration_min = p_duration_min,
           location_id = p_location_id, coach_id = p_coach_id, sort_order = coalesce(p_sort_order, sort_order),
           active = coalesce(p_active, true)
     where id = v_id;
    if not found then
      raise exception 'MODALITY_NOT_FOUND';
    end if;
    v_kept := public.refresh_future_sessions(array(select id from public.schedule_templates where modality_id = v_id));
  end if;

  perform public.audit('modality.save', jsonb_build_object('id', v_id, 'name', v_name));
  return jsonb_build_object('id', v_id, 'kept', v_kept);
end;
$$;

create function public.admin_list_templates()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_staff();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', t.id, 'weekday', t.weekday, 'start_time', to_char(t.start_time, 'HH24:MI'),
             'modality_id', t.modality_id, 'capacity', t.capacity, 'location_id', t.location_id,
             'coach_id', t.coach_id, 'active', t.active, 'valid_from', t.valid_from)
           order by t.weekday, t.start_time)
    from public.schedule_templates t), '[]'::jsonb);
end;
$$;

-- Cria/edita horário fixo (5.x). Devolve { id, kept }.
create function public.admin_save_template(
  p_id uuid, p_weekday int, p_start_time time, p_modality_id text,
  p_capacity int, p_location_id uuid, p_coach_id uuid, p_active boolean, p_valid_from date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id   uuid := p_id;
  v_kept int := 0;
begin
  perform public.assert_admin();
  if p_weekday is null or p_weekday not between 1 and 7 or p_start_time is null
     or (p_capacity is not null and p_capacity < 1) then
    raise exception 'INVALID_VALUE';
  end if;
  if not exists (select 1 from public.modalities where id = p_modality_id) then
    raise exception 'MODALITY_NOT_FOUND';
  end if;
  if exists (
    select 1 from public.schedule_templates
    where weekday = p_weekday and start_time = p_start_time and modality_id = p_modality_id and id is distinct from p_id
  ) then
    raise exception 'DUPLICATE_SLOT';
  end if;

  if v_id is null then
    insert into public.schedule_templates (weekday, start_time, modality_id, capacity, location_id, coach_id, active, valid_from)
    values (p_weekday, p_start_time, p_modality_id, p_capacity, p_location_id, p_coach_id, coalesce(p_active, true), p_valid_from)
    returning id into v_id;
    perform public.ensure_class_sessions(public.booking_window_start(), public.booking_window_end());
  else
    update public.schedule_templates
       set weekday = p_weekday, start_time = p_start_time, modality_id = p_modality_id, capacity = p_capacity,
           location_id = p_location_id, coach_id = p_coach_id, active = coalesce(p_active, true), valid_from = p_valid_from
     where id = v_id;
    if not found then
      raise exception 'NOT_FOUND';
    end if;
    v_kept := public.refresh_future_sessions(array[v_id]);
  end if;

  perform public.audit('template.save', jsonb_build_object('id', v_id, 'weekday', p_weekday, 'start_time', p_start_time, 'modality_id', p_modality_id));
  return jsonb_build_object('id', v_id, 'kept', v_kept);
end;
$$;

-- Remove o horário. Aulas futuras sem reserva somem; com reserva, ficam. Devolve quantas ficaram.
create function public.admin_delete_template(p_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kept int;
begin
  perform public.assert_admin();
  update public.schedule_templates set active = false where id = p_id;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  v_kept := public.refresh_future_sessions(array[p_id]);
  delete from public.schedule_templates where id = p_id;              -- aulas mantidas: template_id vira null
  perform public.audit('template.delete', jsonb_build_object('id', p_id, 'kept', v_kept));
  return v_kept;
end;
$$;

-- =============================================================================
-- Painel: alunos (8.x) — só admin
-- =============================================================================
create function public.admin_list_students(p_search text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q      text := nullif(btrim(coalesce(p_search, '')), '');
  v_digits text := nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '');
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(x order by x->>'full_name')
    from (
      select jsonb_build_object(
               'phone', p.phone,
               'full_name', (array_agg(p.full_name order by p.updated_at desc))[1],
               'devices', count(*)::int,
               'plan_name', a.plan_name,
               'plan_valid_until', a.plan_valid_until,
               'blocked', a.blocked_at is not null,
               'bookings_30d', (select count(*)::int from public.bookings b join public.profiles p2 on p2.id = b.student_id
                                join public.class_sessions s on s.id = b.session_id
                                where p2.phone = p.phone and b.status = 'booked'
                                  and s.starts_at >= now() - interval '30 days' and s.starts_at < now()),
               'attended_30d', (select count(*)::int from public.bookings b join public.profiles p2 on p2.id = b.student_id
                                join public.class_sessions s on s.id = b.session_id
                                where p2.phone = p.phone and b.status = 'booked' and b.attended
                                  and s.starts_at >= now() - interval '30 days'),
               'absences_30d', public.recent_absences(p.phone, 30)
             ) as x
      from public.profiles p
      left join public.student_accounts a on a.phone = p.phone
      where v_q is null
         or p.full_name ilike '%' || v_q || '%'
         or (v_digits is not null and p.phone like '%' || v_digits || '%')
      group by p.phone, a.plan_name, a.plan_valid_until, a.blocked_at
      limit 300
    ) t
  ), '[]'::jsonb);
end;
$$;

create function public.admin_get_student(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if not exists (select 1 from public.profiles where phone = p_phone) then
    raise exception 'STUDENT_NOT_FOUND';
  end if;
  return jsonb_build_object(
    'phone', p_phone,
    'full_name', (select full_name from public.profiles where phone = p_phone order by updated_at desc limit 1),
    'devices', (select count(*)::int from public.profiles where phone = p_phone),
    'plan_name', (select plan_name from public.student_accounts where phone = p_phone),
    'plan_valid_until', (select plan_valid_until from public.student_accounts where phone = p_phone),
    'blocked', exists (select 1 from public.student_accounts where phone = p_phone and blocked_at is not null),
    'blocked_reason', (select blocked_reason from public.student_accounts where phone = p_phone),
    'absences_30d', public.recent_absences(p_phone, 30),
    'bookings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'booking_id', b.id, 'session_id', s.id, 'modality_id', s.modality_id,
               'class_date', (s.starts_at at time zone 'America/Sao_Paulo')::date,
               'start_time', to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
               'starts_at', s.starts_at, 'status', b.status, 'attended', b.attended,
               'attendance_taken', s.attendance_taken_at is not null, 'cancel_reason', b.cancel_reason)
             order by s.starts_at desc)
      from (select * from public.bookings b0
            where b0.student_id in (select id from public.profiles where phone = p_phone)
            order by b0.created_at desc limit 40) b
      join public.class_sessions s on s.id = b.session_id), '[]'::jsonb)
  );
end;
$$;

create function public.admin_update_student(
  p_phone text, p_plan_name text, p_plan_valid_until date, p_blocked boolean, p_blocked_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text := nullif(btrim(coalesce(p_plan_name, '')), '');
begin
  perform public.assert_admin();
  if not exists (select 1 from public.profiles where phone = p_phone) then
    raise exception 'STUDENT_NOT_FOUND';
  end if;

  insert into public.student_accounts (phone, plan_name, plan_valid_until, blocked_at, blocked_reason, updated_at)
  values (p_phone, v_plan, p_plan_valid_until,
          case when p_blocked then now() end, case when p_blocked then nullif(btrim(p_blocked_reason), '') end, now())
  on conflict (phone) do update
    set plan_name = excluded.plan_name,
        plan_valid_until = excluded.plan_valid_until,
        blocked_at = case when p_blocked then coalesce(public.student_accounts.blocked_at, now()) end,
        blocked_reason = excluded.blocked_reason,
        updated_at = now();

  update public.profiles set plan_name = v_plan, plan_valid_until = p_plan_valid_until where phone = p_phone;
  perform public.audit('student.update', jsonb_build_object('phone', p_phone, 'plan', v_plan, 'blocked', p_blocked));
end;
$$;

-- =============================================================================
-- Painel: regras, aviso, relatórios e histórico
-- =============================================================================
create function public.admin_get_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  return (select to_jsonb(s) - 'id' from public.app_settings s where s.id);
end;
$$;

-- Atualiza só os campos enviados. Os limites ficam nas constraints da tabela.
create function public.admin_update_settings(p jsonb)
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
  -- Fila desligada: ninguém fica esperando à toa.
  if not (public.settings()).waitlist_enabled then
    delete from public.waitlist_entries;
  end if;
  perform public.audit('settings.update', p);
exception
  when check_violation or invalid_text_representation or invalid_datetime_format then
    raise exception 'INVALID_VALUE';
end;
$$;

-- Relatório do período (10.1, 10.2). Só aulas que já aconteceram e não foram canceladas.
create function public.admin_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if p_to < p_from or p_to - p_from > 366 then
    raise exception 'OUT_OF_WINDOW';
  end if;

  return (
    with sessions as (
      select s.*, (s.starts_at at time zone 'America/Sao_Paulo') as local_ts
      from public.class_sessions s
      where s.cancelled_at is null
        and s.starts_at >= (p_from::timestamp at time zone 'America/Sao_Paulo')
        and s.starts_at <  ((p_to + 1)::timestamp at time zone 'America/Sao_Paulo')
        and s.starts_at < now()
    ),
    taken as (
      select b.attended from public.bookings b join sessions s on s.id = b.session_id
      where b.status = 'booked' and s.attendance_taken_at is not null
    )
    select jsonb_build_object(
      'sessions', (select count(*)::int from sessions),
      'capacity', (select coalesce(sum(capacity), 0)::int from sessions),
      'booked',   (select coalesce(sum(booked_count), 0)::int from sessions),
      'attendance_rate', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where attended) / count(*)) end from taken),
      'active_students', (select count(distinct p.phone)::int from public.bookings b
                          join sessions s on s.id = b.session_id join public.profiles p on p.id = b.student_id
                          where b.status = 'booked'),
      'by_modality', coalesce((
        select jsonb_agg(jsonb_build_object('modality_id', modality_id, 'sessions', n, 'capacity', cap, 'booked', bk) order by bk desc)
        from (select modality_id, count(*)::int n, sum(capacity)::int cap, sum(booked_count)::int bk from sessions group by modality_id) m
      ), '[]'::jsonb),
      'top_slots', coalesce((
        select jsonb_agg(jsonb_build_object('weekday', wd, 'start_time', hm, 'modality_id', modality_id,
                                            'occupancy', occ, 'full_count', full_n, 'sessions', n) order by occ desc, full_n desc)
        from (
          select extract(isodow from local_ts)::int wd, to_char(local_ts, 'HH24:MI') hm, modality_id, count(*)::int n,
                 round(100.0 * sum(least(booked_count, capacity)) / nullif(sum(capacity), 0))::int occ,
                 count(*) filter (where booked_count >= capacity)::int full_n
          from sessions group by 1, 2, 3
          order by occ desc nulls last limit 8
        ) t
      ), '[]'::jsonb),
      'top_absences', coalesce((
        select jsonb_agg(jsonb_build_object('phone', phone, 'full_name', full_name, 'absences', n) order by n desc)
        from (
          select p.phone, max(p.full_name) full_name, count(*)::int n
          from public.bookings b join sessions s on s.id = b.session_id join public.profiles p on p.id = b.student_id
          where b.status = 'booked' and not b.attended and s.attendance_taken_at is not null
          group by p.phone order by n desc limit 10
        ) t
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- Linhas para a planilha (10.3).
create function public.admin_export_bookings(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  if p_to < p_from or p_to - p_from > 366 then
    raise exception 'OUT_OF_WINDOW';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'class_date', (s.starts_at at time zone 'America/Sao_Paulo')::date,
             'start_time', to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
             'modality', m.name, 'location', coalesce(l.name, ''), 'coach', coalesce(st.full_name, ''),
             'student', p.full_name, 'phone', p.phone, 'status', b.status,
             'attended', case when s.attendance_taken_at is null then null else b.attended end,
             'booked_at', b.created_at, 'cancelled_at', b.cancelled_at, 'cancelled_by', b.cancelled_by)
           order by s.starts_at, p.full_name)
    from public.bookings b
    join public.class_sessions s on s.id = b.session_id
    join public.modalities m     on m.id = s.modality_id
    join public.profiles p       on p.id = b.student_id
    left join public.locations l on l.id = s.location_id
    left join public.staff st    on st.user_id = s.coach_id
    where s.starts_at >= (p_from::timestamp at time zone 'America/Sao_Paulo')
      and s.starts_at <  ((p_to + 1)::timestamp at time zone 'America/Sao_Paulo')
  ), '[]'::jsonb);
end;
$$;

create function public.admin_list_audit(p_limit int default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('at', a.at, 'actor_name', a.actor_name, 'action', a.action, 'details', a.details) order by a.at desc)
    from (select * from public.audit_log order by at desc limit least(greatest(coalesce(p_limit, 100), 1), 500)) a
  ), '[]'::jsonb);
end;
$$;

-- =============================================================================
-- Visão de reservas para o painel do Supabase (recriada com local e professor)
-- =============================================================================
create view public.admin_bookings
with (security_invoker = true) as
select
  b.id                                                            as booking_id,
  b.status,
  b.created_at                                                    as booked_at,
  b.cancelled_at,
  b.cancelled_by,
  p.full_name                                                     as student_name,
  p.phone                                                         as student_phone,
  p.plan_name,
  s.id                                                            as session_id,
  (s.starts_at at time zone 'America/Sao_Paulo')::date            as class_date,
  to_char(s.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI') as start_time,
  m.name                                                          as modality,
  st.full_name                                                    as coach,
  l.name                                                          as room
from public.bookings b
join public.class_sessions s on s.id = b.session_id
join public.modalities m     on m.id = s.modality_id
join public.profiles p       on p.id = b.student_id
left join public.locations l on l.id = s.location_id
left join public.staff st    on st.user_id = s.coach_id;
revoke all on public.admin_bookings from public, anon, authenticated;

-- =============================================================================
-- Segurança: RLS ligado e sem políticas nas tabelas novas (acesso só pelas
-- funções). Locais são públicos para leitura (a agenda mostra o nome).
-- =============================================================================
alter table public.staff_invites    enable row level security;
alter table public.audit_log        enable row level security;
alter table public.locations        enable row level security;
alter table public.closures         enable row level security;
alter table public.student_accounts enable row level security;
alter table public.app_settings     enable row level security;
alter table public.waitlist_entries enable row level security;

create policy "Todos leem locais" on public.locations for select to anon, authenticated using (true);
create policy "Aluno lê a própria fila" on public.waitlist_entries for select to authenticated using ((select auth.uid()) = student_id);

-- Internas: ninguém chama pela API.
revoke all on function public.new_access_code()                     from public, anon, authenticated;
revoke all on function public.handle_staff_signup()                 from public, anon, authenticated;
revoke all on function public.audit(text, jsonb)                    from public, anon, authenticated;
revoke all on function public.settings()                            from public, anon, authenticated;
revoke all on function public.refresh_future_sessions(uuid[])       from public, anon, authenticated;
revoke all on function public.promote_waitlist(uuid)                from public, anon, authenticated;
revoke all on function public.cancel_session_internal(uuid, text)   from public, anon, authenticated;
revoke all on function public.recent_absences(text, int)            from public, anon, authenticated;
revoke all on function public.assert_staff()                        from public, anon, authenticated;

-- Públicas (visitante e aluno).
revoke all on function public.get_public_settings()                 from public;
revoke all on function public.list_classes()                        from public;
revoke all on function public.check_staff_code(text, text)          from public;
revoke all on function public.redeem_reset_code(text, text, text)   from public;
grant execute on function public.get_public_settings()               to anon, authenticated;
grant execute on function public.list_classes()                      to anon, authenticated;
grant execute on function public.check_staff_code(text, text)        to anon, authenticated;
grant execute on function public.redeem_reset_code(text, text, text) to anon, authenticated;

-- Aluno com sessão.
revoke all on function public.list_my_bookings()   from public, anon;
revoke all on function public.join_waitlist(uuid)  from public, anon;
revoke all on function public.leave_waitlist(uuid) from public, anon;
grant execute on function public.list_my_bookings()   to authenticated;
grant execute on function public.join_waitlist(uuid)  to authenticated;
grant execute on function public.leave_waitlist(uuid) to authenticated;

-- Painel (cada função confere o papel por dentro).
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.is_staff()', 'public.my_staff_profile()',
    'public.admin_list_sessions(date, date)',
    'public.admin_cancel_booking(uuid, text)', 'public.admin_book_for_student(uuid, text, boolean)',
    'public.admin_move_booking(uuid, uuid, boolean)',
    'public.admin_cancel_session(uuid, text)', 'public.admin_restore_session(uuid)',
    'public.admin_create_extra_session(date, time, text, int, int, uuid, uuid)',
    'public.admin_update_session(uuid, int, int, uuid, uuid)',
    'public.admin_close_day(date, text)', 'public.admin_reopen_day(date)', 'public.admin_list_exceptions()',
    'public.admin_list_staff()', 'public.admin_invite_staff(text, text, text)', 'public.admin_revoke_invite(uuid)',
    'public.admin_create_reset_code(uuid)', 'public.admin_update_staff(uuid, text, text, boolean)',
    'public.admin_remove_staff(uuid)',
    'public.admin_list_locations()', 'public.admin_save_location(uuid, text, int, boolean)',
    'public.admin_list_modalities()', 'public.admin_save_modality(text, text, text, int, int, uuid, uuid, int, boolean)',
    'public.admin_list_templates()', 'public.admin_save_template(uuid, int, time, text, int, uuid, uuid, boolean, date)',
    'public.admin_delete_template(uuid)',
    'public.admin_list_students(text)', 'public.admin_get_student(text)',
    'public.admin_update_student(text, text, date, boolean, text)',
    'public.admin_get_settings()', 'public.admin_update_settings(jsonb)',
    'public.admin_report(date, date)', 'public.admin_export_bookings(date, date)', 'public.admin_list_audit(int)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
