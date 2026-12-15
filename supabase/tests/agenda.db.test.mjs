// Rodar: npm run test:db
// Testa a migração e as regras do banco num Postgres em memória (PGlite),
// com stubs mínimos do que o Supabase fornece (schema auth, papéis, publicação).
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const migrationsDir = new URL('migrations/', root)
const migrationPaths = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort().map((f) => new URL(f, migrationsDir))
const seedPath = new URL('seed.sql', root)
const db = new PGlite()

await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (
    id uuid primary key, email text, raw_user_meta_data jsonb default '{}',
    encrypted_password text, updated_at timestamptz,
    is_anonymous boolean not null default false, created_at timestamptz not null default now()
  );
  -- Sessões de login (o app renova enquanto está aberto): usadas no relatório de acessos.
  create table auth.sessions (
    id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz default now(), updated_at timestamptz default now(), refreshed_at timestamp, user_agent text
  );
  -- pgcrypto do Supabase (schema extensions), simulado.
  create schema extensions;
  create function extensions.gen_salt(text) returns text language sql as $$ select 'salt' $$;
  create function extensions.crypt(text, text) returns text language sql as $$ select 'hash:' || $1 $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create publication supabase_realtime;
  -- Como no Supabase: anon/authenticated recebem acesso amplo por padrão,
  -- e quem restringe é o RLS e os revoke da migração.
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`)
for (const path of migrationPaths) await db.exec(readFileSync(path, 'utf8'))
await db.exec(readFileSync(seedPath, 'utf8'))
await db.exec(readFileSync(seedPath, 'utf8')) // idempotente

// Sessões anônimas (aparelhos). C nunca informa nome e celular.
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const C = '00000000-0000-0000-0000-00000000000c'
await db.exec(`insert into auth.users (id, is_anonymous) values ('${A}', true), ('${B}', true), ('${C}', true);
  insert into auth.sessions (user_id, user_agent, refreshed_at) values ('${A}', 'Teste iPhone', now() at time zone 'UTC')`)

let failures = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${extra}`); if (!ok) failures++ }
const as = (uid) => db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false)`)
const expectError = async (name, sql, code) => {
  try { await db.query(sql); check(name, false, '(não lançou erro)') }
  catch (e) { check(name, e.message === code, `→ ${e.message}`) }
}

// --- Agenda pública: visitante sem sessão (papel anon) ---------------------
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`)
await db.exec('set role anon')
const publicClasses = (await db.query('select * from public.list_classes()')).rows
check('anon vê a agenda', publicClasses.length === 86)
check('anon: nenhuma aula marcada como minha', publicClasses.every((c) => c.my_booking_id === null))
await expectError('anon não grava identificação', `select public.save_my_identity('Fulano', '11987654321')`, 'permission denied for function save_my_identity')
await expectError('anon não reserva', `select public.book_class('${publicClasses[0].session_id}')`, 'permission denied for function book_class')
await expectError('anon não lê perfis', 'select * from public.profiles', 'permission denied for table profiles')
await db.exec('reset role')

// --- Identificação (nome + celular) ------------------------------------------
await as(A)
await expectError('nome curto', `select public.save_my_identity('Ma', '11987654321')`, 'INVALID_NAME')
await expectError('celular sem DDD', `select public.save_my_identity('Matheus Leander', '98765-4321')`, 'INVALID_PHONE')
await db.query(`select public.save_my_identity('  Matheus   Leander ', '+55 (11) 98765-4321')`)
let profile = (await db.query(`select full_name, phone from public.profiles where id = '${A}'`)).rows[0]
check('identificação normalizada', profile?.full_name === 'Matheus Leander' && profile?.phone === '11987654321', JSON.stringify(profile))
await db.query(`select public.save_my_identity('Matheus L. Leander', '11987654321')`)
profile = (await db.query(`select full_name from public.profiles where id = '${A}'`)).rows[0]
check('corrigir dados atualiza o mesmo perfil', profile?.full_name === 'Matheus L. Leander' && (await db.query('select count(*)::int n from public.profiles')).rows[0].n === 1)
await as(B)
await db.query(`select public.save_my_identity('João Lima', '21999998888')`)

// RLS: cada aparelho lê só o próprio perfil; visitante não lê nenhum
await db.exec('set role authenticated')
const visible = (await db.query('select full_name from public.profiles')).rows
check('RLS: aparelho lê só o próprio perfil', visible.length === 1 && visible[0].full_name === 'João Lima')
await db.exec('reset role')
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`)
await db.exec('set role anon')
await expectError('visitante não lê perfis', 'select * from public.profiles', 'permission denied for table profiles')
await expectError('visitante não lê reservas', 'select * from public.bookings', 'permission denied for table bookings')
await db.exec('reset role')

await as(A)
const classes = (await db.query('select * from public.list_classes()')).rows
const weekdays = new Set(classes.map((c) => new Date(c.class_date).getUTCDay()))
check('list_classes gera 2 semanas (86 aulas)', classes.length === 86, `(${classes.length})`)
check('sem aulas no domingo', !weekdays.has(0))
await db.query('select * from public.list_classes()')
check('geração idempotente', (await db.query('select count(*)::int n from public.class_sessions')).rows[0].n === 86)

const future = classes.filter((c) => new Date(c.starts_at) > new Date(Date.now() + 3 * 3600e3))
const target = future[0]
const soon = classes.find((c) => new Date(c.starts_at) > new Date() && new Date(c.starts_at) < new Date(Date.now() + 2 * 3600e3))
const past = classes.find((c) => new Date(c.starts_at) < new Date())

const booking = (await db.query(`select public.book_class('${target.session_id}') as id`)).rows[0].id
check('reserva aceita', !!booking)
check('booked_count +1', (await db.query(`select booked_count from public.class_sessions where id='${target.session_id}'`)).rows[0].booked_count === 1)
const mine = (await db.query('select * from public.list_my_bookings()')).rows
check('list_my_bookings traz a reserva', mine.length === 1 && mine[0].booking_id === booking)
const listed = (await db.query('select * from public.list_classes()')).rows.find((c) => c.session_id === target.session_id)
check('list_classes marca my_booking_id', listed.my_booking_id === booking)

await expectError('RN-07 duplicada', `select public.book_class('${target.session_id}')`, 'ALREADY_BOOKED')
if (past) await expectError('RN-09 aula iniciada', `select public.book_class('${past.session_id}')`, 'CLASS_STARTED')
else console.log('SKIP RN-09 (nenhuma aula passada na janela agora)')
await expectError('aula inexistente', `select public.book_class(gen_random_uuid())`, 'CLASS_NOT_FOUND')

// RN-08: lotar uma aula com capacidade 1
const full = future[1]
await db.exec(`update public.class_sessions set capacity = 1 where id = '${full.session_id}'`)
await db.query(`select public.book_class('${full.session_id}')`)
await as(B)
await expectError('RN-08 lotada', `select public.book_class('${full.session_id}')`, 'CLASS_FULL')

// RLS-like: B não cancela reserva de A
await expectError('não cancela reserva de outro aluno', `select public.cancel_booking('${booking}')`, 'BOOKING_NOT_FOUND')
check('B não vê reservas de A', (await db.query('select * from public.list_my_bookings()')).rows.length === 0)

// RN-14/RN-15: cancelamento
await as(A)
await db.query(`select public.cancel_booking('${booking}')`)
check('cancelamento libera a vaga', (await db.query(`select booked_count from public.class_sessions where id='${target.session_id}'`)).rows[0].booked_count === 0)
check('reserva fica como cancelled', (await db.query(`select status from public.bookings where id='${booking}'`)).rows[0].status === 'cancelled')
await expectError('cancelar duas vezes', `select public.cancel_booking('${booking}')`, 'BOOKING_NOT_FOUND')
const again = (await db.query(`select public.book_class('${target.session_id}') as id`)).rows[0].id
check('pode reservar de novo após cancelar', !!again)

if (soon) {
  const b2 = (await db.query(`select public.book_class('${soon.session_id}') as id`)).rows[0].id
  await expectError('RN-14 prazo de 2h', `select public.cancel_booking('${b2}')`, 'CANCEL_DEADLINE_PASSED')
} else {
  // força: move uma aula reservada para daqui 1h
  await db.exec(`update public.class_sessions set starts_at = now() + interval '1 hour' where id = '${target.session_id}'`)
  await expectError('RN-14 prazo de 2h', `select public.cancel_booking('${again}')`, 'CANCEL_DEADLINE_PASSED')
}

// RN-06: fora da janela
await db.exec(`update public.class_sessions set starts_at = now() + interval '30 days' where id = '${future[2].session_id}'`)
await expectError('RN-06 fora da janela', `select public.book_class('${future[2].session_id}')`, 'OUT_OF_WINDOW')

// Aparelho com sessão, mas sem nome e celular
await as(C)
await expectError('reservar exige identificação', `select public.book_class('${future[3].session_id}')`, 'IDENTITY_REQUIRED')

// Sem sessão nenhuma
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`)
await expectError('sem sessão', `select public.book_class('${future[3].session_id}')`, 'NOT_AUTHENTICATED')

// --- Visão do admin ----------------------------------------------------------
const adminRows = (await db.query('select * from public.admin_bookings')).rows
check('admin_bookings mostra reservas com nome e celular', adminRows.length > 0 && adminRows.every((r) => r.student_name && r.student_phone))
await db.exec('set role anon')
await expectError('anon não lê admin_bookings', 'select * from public.admin_bookings', 'permission denied for view admin_bookings')
await expectError('anon não roda a limpeza', 'select * from public.purge_old_records()', 'permission denied for function purge_old_records')
await db.exec('reset role')
await as(A)
await db.exec('set role authenticated')
await expectError('aluno não lê admin_bookings', 'select * from public.admin_bookings', 'permission denied for view admin_bookings')
await expectError('aluno não roda a limpeza', 'select * from public.purge_old_records()', 'permission denied for function purge_old_records')
await db.exec('reset role')

// --- Retenção de 2 meses -----------------------------------------------------
const oldSession = (await db.query(`
  insert into public.class_sessions (modality_id, starts_at, duration_min, capacity)
  values ('func', now() - interval '70 days', 50, 15) returning id`)).rows[0].id
const recentSession = (await db.query(`
  insert into public.class_sessions (modality_id, starts_at, duration_min, capacity)
  values ('func', now() - interval '40 days', 50, 15) returning id`)).rows[0].id
await db.exec(`insert into public.bookings (session_id, student_id) values ('${oldSession}', '${A}'), ('${recentSession}', '${A}')`)
const purge = (await db.query('select * from public.purge_old_records()')).rows[0]
check('limpeza apaga aula com mais de 2 meses', (await db.query(`select 1 from public.class_sessions where id = '${oldSession}'`)).rows.length === 0, JSON.stringify(purge))
check('limpeza apaga as reservas dela', (await db.query(`select 1 from public.bookings where session_id = '${oldSession}'`)).rows.length === 0 && purge.bookings_deleted === 1)
check('limpeza mantém aula com menos de 2 meses', (await db.query(`select 1 from public.class_sessions where id = '${recentSession}'`)).rows.length === 1)
check('limpeza não toca na agenda atual', (await db.query(`select count(*)::int n from public.class_sessions where starts_at > now() - interval '7 days'`)).rows[0].n >= 80)
await expectError('retenção inválida', 'select * from public.purge_old_records(0)', 'INVALID_RETENTION')

// =============================================================================
// Painel do admin (RN-18 a RN-21)
// =============================================================================
const ADMIN = '00000000-0000-0000-0000-0000000000ad'
await db.exec(`insert into auth.users (id) values ('${ADMIN}'); insert into public.staff (user_id, full_name) values ('${ADMIN}', 'Admin Teste')`)
const day = classes.find((c) => c.session_id === future[4].session_id).class_date
const isoDay = new Date(day).toISOString().slice(0, 10)

// Aluno (sessão anônima) não é admin
await as(A)
await expectError('aluno não acessa o painel', `select * from public.admin_list_sessions('${isoDay}', '${isoDay}')`, 'NOT_ADMIN')
check('is_admin() falso para aluno', (await db.query('select public.is_admin() as v')).rows[0].v === false)

// Reserva de A numa aula para aparecer na chamada
const rollSession = future[4].session_id
const bookingA = (await db.query(`select public.book_class('${rollSession}') as id`)).rows[0].id

await as(ADMIN)
check('is_admin() verdadeiro para admin', (await db.query('select public.is_admin() as v')).rows[0].v === true)
const adminSessions = async (from, to = from) => (await db.query(`select public.admin_list_sessions('${from}', '${to}') as v`)).rows[0].v
const daySessions = await adminSessions(isoDay)
const rollBefore = daySessions.find((r) => r.session_id === rollSession)
check('admin lista as aulas do dia', daySessions.length > 0 && rollBefore?.booked_count === 1, `(${daySessions.length})`)
await expectError('período grande demais', `select * from public.admin_list_sessions('2026-01-01', '2026-06-01')`, 'OUT_OF_WINDOW')

let roster = (await db.query(`select * from public.admin_get_roster('${rollSession}')`)).rows
check('RN-18 chamada traz o aluno com celular', roster.length === 1 && roster[0].full_name === 'Matheus L. Leander' && roster[0].phone === '11987654321')

// RN-20: avulso entra na chamada e conta na ocupação
await expectError('avulso sem nome', `select public.admin_add_walk_in('${rollSession}', 'Ca', null, 'avulso', true)`, 'INVALID_NAME')
await expectError('avulso com telefone inválido', `select public.admin_add_walk_in('${rollSession}', 'Carlos Henrique', '123', 'avulso', true)`, 'INVALID_PHONE')
const walkIn = (await db.query(`select public.admin_add_walk_in('${rollSession}', 'Carlos  Henrique', '(31) 99999-9999', 'experimental', true) as id`)).rows[0].id
const occ = async () => (await db.query(`select booked_count from public.class_sessions where id='${rollSession}'`)).rows[0].booked_count
check('RN-20 avulso conta na ocupação', (await occ()) === 2)
roster = (await db.query(`select * from public.admin_get_roster('${rollSession}')`)).rows
const w = roster.find((r) => r.kind === 'walk_in')
check('avulso normalizado e presente', w?.full_name === 'Carlos Henrique' && w?.phone === '31999999999' && w?.present === true && w?.walk_in_type === 'experimental')

// RN-21: acima da capacidade
await db.exec(`update public.class_sessions set capacity = 2 where id = '${rollSession}'`)
await db.query(`select public.admin_add_walk_in('${rollSession}', 'Pessoa Extra', null, 'avulso', false)`)
check('RN-21 admin passa da capacidade', (await occ()) === 3)
await as(B)
await expectError('aluno não reserva aula lotada pelo admin', `select public.book_class('${rollSession}')`, 'CLASS_FULL')

// RN-19: chamada
await as(ADMIN)
await db.query(`select public.admin_save_attendance('${rollSession}', array['${bookingA}']::uuid[])`)
roster = (await db.query(`select * from public.admin_get_roster('${rollSession}')`)).rows
check('RN-19 salva presença e falta', roster.find((r) => r.entry_id === bookingA)?.present === true && roster.filter((r) => r.present).length === 1)
const summary = (await adminSessions(isoDay)).find((r) => r.session_id === rollSession)
check('resumo com avulsos e presenças', summary.walk_in_count === 2 && summary.present_count === 1 && summary.booked_count === 3)

await db.query(`select public.admin_remove_walk_in('${walkIn}')`)
check('remover avulso libera a vaga', (await occ()) === 2)
await expectError('remover avulso inexistente', `select public.admin_remove_walk_in('${walkIn}')`, 'WALK_IN_NOT_FOUND')

// Aluno não chama funções de escrita do admin
await as(A)
await expectError('aluno não marca presença', `select public.admin_save_attendance('${rollSession}', '{}')`, 'NOT_ADMIN')
await expectError('aluno não adiciona avulso', `select public.admin_add_walk_in('${rollSession}', 'Fulano Tal', null, 'avulso', true)`, 'NOT_ADMIN')
await db.exec('set role authenticated')
check('RLS: aluno não lê avulsos', (await db.query('select * from public.walk_ins')).rows.length === 0)
check('RLS: aluno não lê staff', (await db.query('select * from public.staff')).rows.length === 0)
await db.exec('reset role')

// =============================================================================
// Gestão pelo administrador (docs/ADMIN-GESTAO.md)
// =============================================================================
const { runManagementTests } = await import('./management.db.test.mjs')
await runManagementTests({ db, check, as, expectError, adminSessions, ids: { A, B, ADMIN } })

console.log(failures ? `\n${failures} FALHA(S)` : '\nTODOS OS TESTES DO BANCO PASSARAM')
process.exit(failures ? 1 : 0)
