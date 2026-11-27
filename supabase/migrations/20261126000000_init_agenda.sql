-- =============================================================================
-- Agenda de Aulas — estrutura inicial (app do aluno)
--
-- Princípios:
--   * Regras críticas rodam AQUI, no banco (o front só desenha a tela).
--   * Aluno nunca grava direto nas tabelas: só pelas funções save_my_identity /
--     book_class / cancel_booking (RLS sem políticas de insert/update/delete).
--   * Fuso oficial: America/Sao_Paulo.
--   * O aluno NÃO faz login. A agenda é pública (papel anon). Na primeira
--     reserva o app cria uma sessão ANÔNIMA do Supabase Auth (salva no
--     aparelho) e grava nome e celular com save_my_identity. Daí em diante
--     auth.uid() identifica o aluno.
--   * Códigos de erro (raise exception 'CLASS_FULL'...) são os mesmos de
--     src/domain/errors.ts.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------

-- Modalidades (Funcional, Musculação, Híbrido, HIIT). RN-02, RN-04.
create table public.modalities (
  id           text primary key,                       -- 'func', 'musc', 'hib', 'hiit'
  name         text not null,
  color        text not null,                          -- cor de destaque (CSS)
  capacity     int  not null check (capacity > 0),     -- vagas padrão
  coach        text not null,                          -- professor(a) padrão
  room         text not null,                          -- local padrão
  duration_min int  not null check (duration_min > 0),
  sort_order   int  not null default 0,
  active       boolean not null default true
);
comment on table public.modalities is 'Modalidades de aula e seus valores padrão (capacidade, professor, local, duração).';

-- Grade fixa semanal que gera as aulas (RN-01).
create table public.schedule_templates (
  id          uuid primary key default gen_random_uuid(),
  weekday     smallint not null check (weekday between 1 and 7),  -- ISO: 1 = segunda ... 7 = domingo
  start_time  time not null,
  modality_id text not null references public.modalities (id),
  active      boolean not null default true,
  unique (weekday, start_time, modality_id)
);
comment on table public.schedule_templates is 'Grade semanal fixa. Cada linha gera uma aula por semana.';

-- Aulas: cada ocorrência única (data + horário). Gerada a partir da grade.
-- capacidade/professor/local são copiados da modalidade na geração, para que
-- o admin possa ajustar uma aula específica sem afetar as demais.
create table public.class_sessions (
  id           uuid primary key default gen_random_uuid(),
  template_id  uuid references public.schedule_templates (id) on delete set null,
  modality_id  text not null references public.modalities (id),
  starts_at    timestamptz not null,
  duration_min int  not null check (duration_min > 0),
  capacity     int  not null check (capacity > 0),
  coach        text not null,
  room         text not null,
  -- Ocupação atual. Mantida SOMENTE pelas funções book_class/cancel_booking.
  -- Fica nesta tabela (e não num count) para o Realtime avisar todos os
  -- alunos sem expor quem reservou (RN-11, RN-22).
  booked_count int  not null default 0 check (booked_count >= 0),
  created_at   timestamptz not null default now(),
  unique (modality_id, starts_at)
);
create index class_sessions_starts_at_idx on public.class_sessions (starts_at);
comment on table public.class_sessions is 'Aulas (ocorrências únicas). booked_count é mantido pelas funções de reserva.';

-- Aluno (1:1 com a sessão anônima do aparelho). Criado por save_my_identity
-- na primeira reserva. Plano e validade são opcionais, geridos pelo admin.
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  full_name        text not null check (char_length(full_name) between 3 and 80),
  phone            text not null check (phone ~ '^[1-9]{2}[0-9]{8,9}$'),   -- só dígitos: DDD + número
  plan_name        text,
  plan_valid_until date,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
-- O admin procura o aluno pelo celular (o mesmo aluno pode ter mais de um aparelho).
create index profiles_phone_idx on public.profiles (phone);
comment on table public.profiles is 'Aluno identificado por nome e celular (sem login). Um registro por aparelho.';

-- Reservas. RN-05: cada reserva vale para UMA aula.
-- Cancelamento não apaga a linha: muda o status (histórico para o admin).
create table public.bookings (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.class_sessions (id) on delete cascade,
  student_id   uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'booked' check (status in ('booked', 'cancelled')),
  created_at   timestamptz not null default now(),   -- "momento da reserva" (RN-18)
  cancelled_at timestamptz
);
-- RN-07: no máximo uma reserva ativa por aluno por aula (proteção extra).
create unique index bookings_one_active_per_student_idx
  on public.bookings (session_id, student_id) where status = 'booked';
create index bookings_student_idx on public.bookings (student_id, status);

-- -----------------------------------------------------------------------------
-- Identificação do aluno (sem login): nome e celular do aparelho.
-- Mesmas regras de src/domain/identity.ts. Chamada também para corrigir os dados.
-- -----------------------------------------------------------------------------
create function public.save_my_identity(p_full_name text, p_phone text)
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
    v_phone := substr(v_phone, 3);                                     -- tira o +55
  end if;
  if v_phone !~ '^[1-9]{2}[0-9]{8,9}$' then
    raise exception 'INVALID_PHONE';
  end if;

  insert into public.profiles (id, full_name, phone)
  values (v_user, v_name, v_phone)
  on conflict (id) do update
    set full_name = excluded.full_name, phone = excluded.phone, updated_at = now();
end;
$$;

-- -----------------------------------------------------------------------------
-- Janela de agendamento (RN-06): segunda da semana atual até sábado da próxima.
-- Se mudar, alterar também src/domain/policy.ts.
-- -----------------------------------------------------------------------------
create function public.booking_window_start()
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('week', now() at time zone 'America/Sao_Paulo')::date;
$$;

create function public.booking_window_end()
returns date
language sql
stable
set search_path = ''
as $$
  select public.booking_window_start() + 12;  -- 7 dias (semana atual) + 5 (seg→sáb da próxima)
$$;

-- -----------------------------------------------------------------------------
-- Geração das aulas a partir da grade (RN-01). Idempotente.
-- Chamada por list_classes; não é exposta ao app.
-- -----------------------------------------------------------------------------
create function public.ensure_class_sessions(p_from date, p_to date)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.class_sessions (template_id, modality_id, starts_at, duration_min, capacity, coach, room)
  select t.id,
         m.id,
         (g.day::date + t.start_time) at time zone 'America/Sao_Paulo',
         m.duration_min,
         m.capacity,
         m.coach,
         m.room
  from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g (day)
  join public.schedule_templates t on t.weekday = extract(isodow from g.day)::int and t.active
  join public.modalities m on m.id = t.modality_id and m.active
  on conflict (modality_id, starts_at) do nothing;
$$;

-- -----------------------------------------------------------------------------
-- Leitura: aulas da janela, com ocupação e a reserva do aparelho (se houver).
-- Pública: sem sessão, auth.uid() é nulo e my_booking_id vem sempre nulo.
-- -----------------------------------------------------------------------------
create function public.list_classes()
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
  my_booking_id uuid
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
         s.coach,
         s.room,
         s.booked_count,
         b.id
  from public.class_sessions s
  left join public.bookings b
         on b.session_id = s.id and b.student_id = auth.uid() and b.status = 'booked'
  where s.starts_at >= (public.booking_window_start()::timestamp at time zone 'America/Sao_Paulo')
    and s.starts_at <  ((public.booking_window_end() + 1)::timestamp at time zone 'America/Sao_Paulo')
  order by s.starts_at;
$$;

-- Leitura: reservas ativas do aluno deste aparelho (futuras e já realizadas).
create function public.list_my_bookings()
returns table (
  booking_id   uuid,
  booked_at    timestamptz,
  session_id   uuid,
  modality_id  text,
  class_date   date,
  start_time   text,
  starts_at    timestamptz,
  duration_min int,
  capacity     int,
  coach        text,
  room         text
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
         s.coach,
         s.room
  from public.bookings b
  join public.class_sessions s on s.id = b.session_id
  where b.student_id = auth.uid() and b.status = 'booked'
  order by s.starts_at;
$$;

-- -----------------------------------------------------------------------------
-- Escrita: reservar (RN-05 a RN-11). Exige nome e celular (save_my_identity).
-- `for update` trava a linha da aula: duas pessoas nunca pegam a última vaga.
-- -----------------------------------------------------------------------------
create function public.book_class(p_session_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := auth.uid();
  v_session    public.class_sessions%rowtype;
  v_class_date date;
  v_booking_id uuid;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if not exists (select 1 from public.profiles where id = v_user) then
    raise exception 'IDENTITY_REQUIRED';                               -- nome e celular antes da 1ª reserva
  end if;

  select * into v_session from public.class_sessions where id = p_session_id for update;
  if not found then
    raise exception 'CLASS_NOT_FOUND';
  end if;

  v_class_date := (v_session.starts_at at time zone 'America/Sao_Paulo')::date;
  if v_class_date < public.booking_window_start() or v_class_date > public.booking_window_end() then
    raise exception 'OUT_OF_WINDOW';                                   -- RN-06
  end if;

  if v_session.starts_at <= now() then
    raise exception 'CLASS_STARTED';                                   -- RN-09
  end if;

  if exists (
    select 1 from public.bookings
    where session_id = p_session_id and student_id = v_user and status = 'booked'
  ) then
    raise exception 'ALREADY_BOOKED';                                  -- RN-07
  end if;

  if v_session.booked_count >= v_session.capacity then
    raise exception 'CLASS_FULL';                                      -- RN-08
  end if;

  insert into public.bookings (session_id, student_id)
  values (p_session_id, v_user)
  returning id into v_booking_id;

  update public.class_sessions
     set booked_count = booked_count + 1                               -- RN-11
   where id = p_session_id;

  return v_booking_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Escrita: cancelar (RN-14, RN-15). Só com MAIS de 2h para o início.
-- Se mudar o prazo, alterar também src/domain/policy.ts.
-- -----------------------------------------------------------------------------
create function public.cancel_booking(p_booking_id uuid)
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

  if v_starts_at - now() <= interval '2 hours' then
    raise exception 'CANCEL_DEADLINE_PASSED';                          -- RN-14
  end if;

  update public.bookings
     set status = 'cancelled', cancelled_at = now()
   where id = p_booking_id and status = 'booked';
  if not found then
    raise exception 'BOOKING_NOT_FOUND';                               -- cancelado em paralelo
  end if;

  update public.class_sessions
     set booked_count = greatest(booked_count - 1, 0)                  -- RN-15
   where id = v_session_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Segurança (RLS). Catálogo e ocupação são públicos (a agenda abre sem
-- identificação). Perfil e reservas: cada aparelho lê só os PRÓPRIOS.
-- Nenhuma política de insert/update/delete: escrita só pelas funções acima.
-- -----------------------------------------------------------------------------
alter table public.modalities         enable row level security;
alter table public.schedule_templates enable row level security;
alter table public.class_sessions     enable row level security;
alter table public.profiles           enable row level security;
alter table public.bookings           enable row level security;

create policy "Todos leem modalidades"
  on public.modalities for select to anon, authenticated using (true);

create policy "Todos leem a grade"
  on public.schedule_templates for select to anon, authenticated using (true);

-- Necessária para o Realtime de ocupação. Não expõe quem reservou.
create policy "Todos leem aulas"
  on public.class_sessions for select to anon, authenticated using (true);

create policy "Aluno lê o próprio perfil"
  on public.profiles for select to authenticated using ((select auth.uid()) = id);

create policy "Aluno lê as próprias reservas"
  on public.bookings for select to authenticated using ((select auth.uid()) = student_id);

-- Permissões das funções. `anon` = visitante sem sessão (só vê a agenda);
-- `authenticated` = aparelho com sessão anônima. Geração de aulas é interna.
revoke all on function public.ensure_class_sessions(date, date) from public, anon, authenticated;

revoke all on function public.save_my_identity(text, text) from public, anon;
revoke all on function public.list_classes()               from public, anon;
revoke all on function public.list_my_bookings()           from public, anon;
revoke all on function public.book_class(uuid)             from public, anon;
revoke all on function public.cancel_booking(uuid)         from public, anon;
revoke all on function public.booking_window_start()       from public, anon;
revoke all on function public.booking_window_end()         from public, anon;

grant execute on function public.list_classes()               to anon, authenticated;
grant execute on function public.save_my_identity(text, text) to authenticated;
grant execute on function public.list_my_bookings()           to authenticated;
grant execute on function public.book_class(uuid)             to authenticated;
grant execute on function public.cancel_booking(uuid)         to authenticated;
grant execute on function public.booking_window_start()       to authenticated;
grant execute on function public.booking_window_end()         to authenticated;

-- -----------------------------------------------------------------------------
-- Realtime: avisa os apps quando booked_count muda (RN-11, RN-22).
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table public.class_sessions;
