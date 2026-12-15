-- =============================================================================
-- Primeiro acesso do aluno: "Aula experimental" ou "Já sou aluno".
--
-- Na primeira reserva, quem informa um celular que o sistema ainda não conhece
-- marca uma das duas opções. Celular já cadastrado (outro aparelho, ou
-- cadastrado pelo admin) não vê as opções.
--
--   * profiles.student_type: 'experimental' | 'aluno' (null = não informado,
--     ex.: quem já era cadastrado antes desta versão);
--   * normalize_phone(): regra única do celular (só dígitos, sem o +55),
--     interna (não exposta na API);
--   * is_phone_registered(celular): o app decide se mostra as opções.
--     Devolve só verdadeiro/falso, nunca nome nem dado da pessoa;
--   * save_student_identity(nome, celular, tipo): grava a identificação.
--     save_my_identity(nome, celular) continua existindo (versões antigas do
--     app ainda instaladas) e só repassa para a nova, sem tipo;
--   * admin_get_roster: a PRIMEIRA reserva de quem marcou "Aula experimental"
--     vem marcada como experimental (coluna walk_in_type).
--
-- Nenhum comando destrutivo: só adiciona coluna/funções e substitui o corpo
-- de funções existentes, com a mesma assinatura.
-- =============================================================================

alter table public.profiles
  add column if not exists student_type text
  constraint profiles_student_type_check check (student_type in ('experimental', 'aluno'));

comment on column public.profiles.student_type is
  'Marcado pelo aluno no primeiro acesso: experimental (aula experimental) ou aluno (já é aluno).';

-- Celular só com dígitos e sem o código do país (+55). Não valida.
create or replace function public.normalize_phone(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when char_length(d) > 11 and d like '55%' then substr(d, 3)
           else d
         end
  from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) x;
$$;

comment on function public.normalize_phone(text) is 'Uso interno: celular só com dígitos, sem +55.';
revoke all on function public.normalize_phone(text) from public, anon, authenticated;

-- O celular já é conhecido? (perfil de algum aparelho ou cadastro do admin)
create or replace function public.is_phone_registered(p_phone text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_phone(p_phone);
begin
  if v_phone !~ '^[1-9]{2}[0-9]{8,9}$' then
    return false;
  end if;
  return exists (select 1 from public.profiles where phone = v_phone)
      or exists (select 1 from public.student_accounts where phone = v_phone);
end;
$$;

comment on function public.is_phone_registered(text) is
  'Primeiro acesso: o celular já está cadastrado? Só verdadeiro/falso.';
revoke all on function public.is_phone_registered(text) from public;
grant execute on function public.is_phone_registered(text) to anon, authenticated;

-- Grava (ou corrige) nome e celular do aluno deste aparelho.
-- p_student_type: só no primeiro acesso com celular novo; null mantém o que já havia.
-- O aparelho novo herda o plano definido pelo admin para aquele celular.
create or replace function public.save_student_identity(
  p_full_name    text,
  p_phone        text,
  p_student_type text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_name  text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_phone text := public.normalize_phone(p_phone);
  v_type  text := nullif(btrim(coalesce(p_student_type, '')), '');
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if char_length(v_name) not between 3 and 80 then
    raise exception 'INVALID_NAME';
  end if;
  if v_phone !~ '^[1-9]{2}[0-9]{8,9}$' then
    raise exception 'INVALID_PHONE';
  end if;
  if v_type is not null and v_type not in ('experimental', 'aluno') then
    raise exception 'INVALID_VALUE';
  end if;

  insert into public.profiles (id, full_name, phone, plan_name, plan_valid_until, student_type)
  select v_user, v_name, v_phone, a.plan_name, a.plan_valid_until, v_type
  from (select 1) x
  left join public.student_accounts a on a.phone = v_phone
  on conflict (id) do update
    set full_name        = excluded.full_name,
        phone            = excluded.phone,
        updated_at       = now(),
        plan_name        = coalesce(excluded.plan_name, public.profiles.plan_name),
        plan_valid_until = coalesce(excluded.plan_valid_until, public.profiles.plan_valid_until),
        student_type     = coalesce(excluded.student_type, public.profiles.student_type);
end;
$$;

comment on function public.save_student_identity(text, text, text) is
  'Identificação do aluno (nome, celular e, no primeiro acesso, experimental/aluno).';
revoke all on function public.save_student_identity(text, text, text) from public, anon;
grant execute on function public.save_student_identity(text, text, text) to authenticated;

-- Compatibilidade: versões antigas do app chamam esta. Mesma assinatura,
-- agora só repassa (as permissões existentes continuam valendo).
create or replace function public.save_my_identity(p_full_name text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.save_student_identity(p_full_name, p_phone, null);
end;
$$;

comment on function public.save_my_identity(text, text) is
  'Obsoleta: use save_student_identity. Mantida para versões antigas do app.';

-- Chamada: a primeira reserva de quem marcou "Aula experimental" vem marcada.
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
  select b.id, 'booking'::text, p.full_name, p.phone, coalesce(a.plan_name, p.plan_name), b.created_at,
         case when p.student_type = 'experimental'
                   and not exists (select 1 from public.bookings b2
                                   where b2.student_id = b.student_id and b2.status = 'booked'
                                     and b2.created_at < b.created_at)
              then 'experimental' end,
         b.attended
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
