// Rodar: npm run test:db
// Testa a migração e as regras do banco num Postgres em memória (PGlite),
// com stubs mínimos do que o Supabase fornece (schema auth, papéis, publicação).
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const migrationPath = new URL('migrations/20261126000000_init_agenda.sql', root)
const seedPath = new URL('seed.sql', root)
const db = new PGlite()

await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create publication supabase_realtime;
  -- Como no Supabase: anon/authenticated recebem acesso amplo por padrão,
  -- e quem restringe é o RLS e os revoke da migração.
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`)
await db.exec(readFileSync(migrationPath, 'utf8'))
await db.exec(readFileSync(seedPath, 'utf8'))
await db.exec(readFileSync(seedPath, 'utf8')) // idempotente

// Sessões anônimas (aparelhos). C nunca informa nome e celular.
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const C = '00000000-0000-0000-0000-00000000000c'
await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}'), ('${C}')`)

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
check('RLS: visitante não lê perfis', (await db.query('select * from public.profiles')).rows.length === 0)
check('RLS: visitante não lê reservas', (await db.query('select * from public.bookings')).rows.length === 0)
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

console.log(failures ? `\n${failures} FALHA(S)` : '\nTODOS OS TESTES DO BANCO PASSARAM')
process.exit(failures ? 1 : 0)
