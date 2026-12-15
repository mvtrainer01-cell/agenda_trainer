// Testes da gestão pelo administrador (migração 20261201000000_admin_management).
// Chamado por agenda.db.test.mjs, que monta o banco e os alunos A e B.

const PROF = '00000000-0000-0000-0000-0000000000f1'

export async function runManagementTests({ db, check, as, expectError, adminSessions, ids }) {
  const { A, B, ADMIN } = ids
  const one = async (sql) => (await db.query(sql)).rows[0]
  const val = async (sql) => Object.values(await one(sql))[0]
  // Aulas futuras (mais de 3h) sem ninguém, para cada teste usar uma diferente.
  const freeSessions = async () =>
    (await db.query(`
      select id, modality_id, starts_at, (starts_at at time zone 'America/Sao_Paulo')::date::text as day
      from public.class_sessions
      where starts_at > now() + interval '3 hours' and starts_at < public.booking_window_end()::timestamp
        and booked_count = 0 and cancelled_at is null and template_id is not null
      order by starts_at`)).rows
  const sessionRow = (id) => one(`select * from public.class_sessions where id = '${id}'`)

  // --- Papéis -----------------------------------------------------------------
  await db.exec(`insert into auth.users (id, email) values ('${PROF}', 'prof@teste.com');
                 insert into public.staff (user_id, full_name, email, role) values ('${PROF}', 'Juliana Lima', 'prof@teste.com', 'professor')`)
  await as(PROF)
  check('professor: is_staff verdadeiro, is_admin falso', (await val('select public.is_staff()')) === true && (await val('select public.is_admin()')) === false)
  check('professor vê as aulas', Array.isArray(await adminSessions(new Date().toISOString().slice(0, 10))))
  await expectError('professor não acessa a equipe', 'select public.admin_list_staff()', 'NOT_ADMIN')
  await expectError('professor não fecha dia', `select public.admin_close_day(current_date + 1, 'Teste')`, 'NOT_ADMIN')
  check('my_staff_profile traz papel', (await val('select public.my_staff_profile()'))?.role === 'professor')

  // --- Convite de primeiro acesso -----------------------------------------------
  await as(ADMIN)
  await expectError('convite com e-mail inválido', `select public.admin_invite_staff('sem-arroba', 'Carlos Andrade', 'professor')`, 'INVALID_EMAIL')
  await expectError('convite para e-mail já usado', `select public.admin_invite_staff('prof@teste.com', 'Outra', 'professor')`, 'EMAIL_IN_USE')
  const code = await val(`select public.admin_invite_staff(' Carlos@Teste.com ', 'Carlos  Andrade', 'professor')`)
  check('convite gera código de 8 caracteres', /^[A-Z2-9]{8}$/.test(code), code)
  await db.exec(`select set_config('request.jwt.claim.sub', '', false)`)
  check('código confere como convite', (await val(`select public.check_staff_code('carlos@teste.com', '${code.toLowerCase()}')`)) === 'invite')
  check('código errado não confere', (await val(`select public.check_staff_code('carlos@teste.com', 'XXXXXXXX')`)) === null)

  const WRONG = '00000000-0000-0000-0000-0000000000f2'
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${WRONG}', 'carlos@teste.com', '{"invite_code":"ERRADO12"}')`)
  check('cadastro com código errado não vira equipe', !(await one(`select 1 from public.staff where user_id = '${WRONG}'`)))
  await db.exec(`delete from auth.users where id = '${WRONG}'`)

  const CARLOS = '00000000-0000-0000-0000-0000000000f3'
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${CARLOS}', 'carlos@teste.com', '{"invite_code":"${code}"}')`)
  const carlos = await one(`select * from public.staff where user_id = '${CARLOS}'`)
  check('cadastro com código vira professor', carlos?.role === 'professor' && carlos?.full_name === 'Carlos Andrade')
  check('código usado não vale de novo', (await val(`select public.check_staff_code('carlos@teste.com', '${code}')`)) === null)

  // --- Gestão da equipe -------------------------------------------------------
  await as(ADMIN)
  await expectError('admin não muda o próprio papel', `select public.admin_update_staff('${ADMIN}', 'Admin', 'professor', true)`, 'CANNOT_CHANGE_SELF')
  await expectError('admin não se exclui', `select public.admin_remove_staff('${ADMIN}')`, 'CANNOT_CHANGE_SELF')
  await db.query(`select public.admin_update_staff('${CARLOS}', 'Carlos A.', 'professor', false)`)
  await as(CARLOS)
  check('desativado perde o acesso', (await val('select public.is_staff()')) === false)
  await as(ADMIN)
  const staffList = await val('select public.admin_list_staff()')
  check('lista da equipe com convites', staffList.members.length === 3 && Array.isArray(staffList.invites))

  const reset = await val(`select public.admin_create_reset_code('${PROF}')`)
  await db.exec(`select set_config('request.jwt.claim.sub', '', false)`)
  check('código de nova senha confere', (await val(`select public.check_staff_code('prof@teste.com', '${reset}')`)) === 'reset')
  await expectError('senha curta', `select public.redeem_reset_code('prof@teste.com', '${reset}', '123')`, 'WEAK_PASSWORD')
  await db.query(`select public.redeem_reset_code('prof@teste.com', '${reset}', 'senhaNova123')`)
  check('nova senha gravada', (await one(`select encrypted_password from auth.users where id = '${PROF}'`)).encrypted_password === 'hash:senhaNova123')
  await expectError('código de senha não vale de novo', `select public.redeem_reset_code('prof@teste.com', '${reset}', 'outraSenha1')`, 'INVALID_CODE')

  await as(ADMIN)
  await db.query(`select public.admin_remove_staff('${CARLOS}')`)
  check('excluir remove a conta', !(await one(`select 1 from auth.users where id = '${CARLOS}'`)))

  // --- Locais -------------------------------------------------------------------
  const mv = await val(`select id from public.locations where lower(name) = 'mv trainer'`)
  check('seed cria o local MV Trainer', !!mv)
  const sala2 = await val(`select public.admin_save_location(null, ' Sala  2 ', 10, true)`)
  await expectError('local com nome repetido', `select public.admin_save_location(null, 'sala 2', null, true)`, 'DUPLICATE_NAME')
  await db.query(`select public.admin_save_location('${mv}', 'MV Trainer Centro', null, true)`)
  await as(A)
  check('agenda mostra o nome novo do local', (await db.query('select room from public.list_classes()')).rows.every((r) => r.room === 'MV Trainer Centro'))
  await as(ADMIN)
  await db.query(`select public.admin_save_location('${mv}', 'MV Trainer', null, true)`)

  // --- Modalidades: mudança refaz aulas futuras vazias, mantém as com reserva ----
  const [bookedHiit] = (await freeSessions()).filter((s) => s.modality_id === 'hiit')
  if (bookedHiit) {
    await as(A)
    await db.query(`select public.book_class('${bookedHiit.id}')`)
  }
  await as(ADMIN)
  const saved = await val(`select public.admin_save_modality('hiit', 'HIIT', '#65a30d', 18, 45, '${sala2}', '${PROF}', 4, true)`)
  check('modalidade salva informa aulas mantidas', saved.id === 'hiit' && saved.kept === (bookedHiit ? 1 : 0), JSON.stringify(saved))
  const hiitFuture = (await db.query(`select capacity, location_id, coach_id, booked_count from public.class_sessions
                                      where modality_id = 'hiit' and starts_at > now() and cancelled_at is null`)).rows
  check('aulas futuras vazias usam os dados novos', hiitFuture.filter((s) => s.booked_count === 0).every((s) => s.capacity === 18 && s.location_id === sala2 && s.coach_id === PROF))
  if (bookedHiit) check('aula com reserva fica como estava', (await sessionRow(bookedHiit.id)).capacity === 16)
  await as(A)
  const hiitListed = (await db.query(`select coach, room from public.list_classes() where modality_id = 'hiit' and booked_count = 0 limit 1`)).rows[0]
  check('agenda mostra professor e local da modalidade', hiitListed?.coach === 'Juliana Lima' && hiitListed?.room === 'Sala 2')
  await as(ADMIN)
  await expectError('cor inválida', `select public.admin_save_modality(null, 'Yoga', 'verde', 10, 60, null, null, null, true)`, 'INVALID_VALUE')
  const yoga = (await val(`select public.admin_save_modality(null, 'Yoga', '#0ea5e9', 10, 60, '${mv}', null, null, true)`)).id
  check('nova modalidade criada', yoga.startsWith('m-'))

  // --- Grade semanal ------------------------------------------------------------
  const target = (await freeSessions()).at(-1)
  const weekday = await val(`select extract(isodow from '${target.day}'::date)::int`)
  const tpl = (await val(`select public.admin_save_template(null, ${weekday}, '21:30', '${yoga}', 8, null, null, true, null)`)).id
  const yogaSessions = (await db.query(`select * from public.class_sessions where template_id = '${tpl}'`)).rows
  check('horário novo gera aulas na janela', yogaSessions.length >= 1 && yogaSessions.every((s) => s.capacity === 8))
  await expectError('horário repetido', `select public.admin_save_template(null, ${weekday}, '21:30', '${yoga}', null, null, null, true, null)`, 'DUPLICATE_SLOT')
  await db.query(`select public.admin_save_template('${tpl}', ${weekday}, '21:30', '${yoga}', 6, null, null, true, null)`)
  check('editar horário atualiza aulas vazias', (await db.query(`select capacity from public.class_sessions where template_id = '${tpl}'`)).rows.every((s) => s.capacity === 6))
  const kept = await val(`select public.admin_delete_template('${tpl}')`)
  check('remover horário apaga aulas vazias', kept === 0 && !(await one(`select 1 from public.class_sessions where template_id = '${tpl}'`)))

  // --- Aula extra e ajuste de aula ----------------------------------------------
  const extra = await val(`select public.admin_create_extra_session('${target.day}', '22:15', '${yoga}', null, null, null, null)`)
  check('aula extra criada com valores da modalidade', (await sessionRow(extra)).capacity === 10)
  await expectError('aula extra repetida', `select public.admin_create_extra_session('${target.day}', '22:15', '${yoga}', null, null, null, null)`, 'DUPLICATE_SLOT')
  await expectError('aula extra no passado', `select public.admin_create_extra_session(current_date - 1, '10:00', '${yoga}', null, null, null, null)`, 'CLASS_STARTED')
  await db.query(`select public.admin_update_session('${extra}', 3, 30, '${sala2}', '${PROF}')`)
  check('ajuste de uma aula', (await sessionRow(extra)).capacity === 3)
  check('aula extra aparece no painel', (await adminSessions(target.day)).some((s) => s.session_id === extra && s.is_extra))

  // --- Regras configuráveis + aviso ------------------------------------------------
  await expectError('regra fora do limite', `select public.admin_update_settings('{"cancel_deadline_hours": 99}')`, 'INVALID_VALUE')
  await expectError('prazo só em meias horas', `select public.admin_update_settings('{"cancel_deadline_hours": 0.25}')`, 'INVALID_VALUE')
  await db.query(`select public.admin_update_settings('{"cancel_deadline_hours": 1.5}')`)
  check('prazo de 1h30 para cancelar', Number((await val('select public.get_public_settings()')).cancel_deadline_hours) === 1.5)
  await db.query(`select public.admin_update_settings('{"cancel_deadline_hours": 0, "waitlist_enabled": true, "announcement_text": "Fechado dia 25/12", "announcement_until": null}')`)
  const pub = await val('select public.get_public_settings()')
  check('regras públicas com aviso', pub.cancel_deadline_hours === 0 && pub.waitlist_enabled === true && pub.announcement === 'Fechado dia 25/12')

  // --- Lista de espera -----------------------------------------------------------
  await db.query(`select public.admin_update_session('${extra}', 1, 30, null, null)`)
  await as(A)
  const bookingExtra = await val(`select public.book_class('${extra}')`)
  await as(B)
  await expectError('lotada', `select public.book_class('${extra}')`, 'CLASS_FULL')
  check('entra na fila na 1ª posição', (await val(`select public.join_waitlist('${extra}')`)) === 1)
  check('agenda mostra a posição na fila', (await db.query(`select my_waitlist_position from public.list_classes() where session_id = '${extra}'`)).rows[0].my_waitlist_position === 1)
  await as(A)
  await expectError('fila só com aula lotada', `select public.join_waitlist('${(await freeSessions())[0].id}')`, 'CLASS_NOT_FULL')
  await db.query(`select public.cancel_booking('${bookingExtra}')`)
  await as(B)
  check('vaga liberada vai para a fila', !!(await db.query(`select my_booking_id from public.list_classes() where session_id = '${extra}'`)).rows[0].my_booking_id)
  check('fila esvaziada', !(await one(`select 1 from public.waitlist_entries where session_id = '${extra}'`)))

  // --- Reservas pelo admin --------------------------------------------------------
  await as(ADMIN)
  const [s1, s2] = await freeSessions()
  const forA = await val(`select public.admin_book_for_student('${s1.id}', '11987654321', false)`)
  await expectError('reserva repetida pelo admin', `select public.admin_book_for_student('${s1.id}', '11987654321', false)`, 'ALREADY_BOOKED')
  await expectError('aluno inexistente', `select public.admin_book_for_student('${s1.id}', '11900000000', false)`, 'STUDENT_NOT_FOUND')
  const moved = await val(`select public.admin_move_booking('${forA}', '${s2.id}', false)`)
  check('mover reserva', (await one(`select status, cancelled_by from public.bookings where id = '${forA}'`)).cancelled_by === 'admin'
    && (await one(`select status from public.bookings where id = '${moved}'`)).status === 'booked')
  await db.query(`select public.admin_cancel_booking('${moved}', 'Teste')`)
  await as(A)
  const notice = (await db.query('select * from public.list_my_bookings()')).rows.find((b) => b.booking_id === moved)
  check('aluno vê a reserva cancelada pela academia', notice?.status === 'cancelled' && notice?.cancel_reason === 'Teste')

  // --- Alunos: bloqueio, limite por dia, penalidade --------------------------------
  await as(ADMIN)
  const students = await val(`select public.admin_list_students('joão')`)
  check('busca de alunos por nome', students.length === 1 && students[0].phone === '21999998888')
  await db.query(`select public.admin_update_student('21999998888', 'Plano Completo', '2026-12-31', true, 'Teste')`)
  await as(B)
  await expectError('aluno bloqueado não reserva', `select public.book_class('${(await freeSessions())[0].id}')`, 'STUDENT_BLOCKED')
  await as(ADMIN)
  await db.query(`select public.admin_update_student('21999998888', 'Plano Completo', '2026-12-31', false, null)`)
  check('plano aparece no perfil do aluno', (await one(`select plan_name from public.profiles where id = '${B}'`)).plan_name === 'Plano Completo')

  await db.query(`select public.admin_update_settings('{"max_bookings_per_day": 1}')`)
  const sameDay = (await freeSessions()).filter((s, _, all) => all.filter((o) => o.day === s.day).length >= 2)
  if (sameDay.length >= 2) {
    const day = sameDay[0].day
    const [d1, d2] = sameDay.filter((s) => s.day === day)
    await as(B)
    await db.query(`select public.book_class('${d1.id}')`)
    await expectError('limite de reservas por dia', `select public.book_class('${d2.id}')`, 'DAILY_LIMIT_REACHED')
  }
  await as(ADMIN)
  await db.query(`select public.admin_update_settings('{"max_bookings_per_day": 0, "penalty_enabled": true, "penalty_absences": 1}')`)
  const pastSession = await val(`insert into public.class_sessions (modality_id, starts_at, duration_min, capacity)
                                 values ('func', now() - interval '1 day', 50, 15) returning id`)
  await db.exec(`insert into public.bookings (session_id, student_id) values ('${pastSession}', '${B}')`)
  await db.query(`select public.admin_save_attendance('${pastSession}', '{}')`)
  await as(B)
  await expectError('penalidade por falta', `select public.book_class('${(await freeSessions())[0].id}')`, 'STUDENT_PENALIZED')
  await as(ADMIN)
  await db.query(`select public.admin_update_settings('{"penalty_enabled": false}')`)

  // --- Fechar a academia num dia ----------------------------------------------------
  const closeTarget = (await freeSessions()).at(-1)
  await as(A)
  const bookingClosed = await val(`select public.book_class('${closeTarget.id}')`)
  await as(ADMIN)
  const closed = await val(`select public.admin_close_day('${closeTarget.day}', 'Feriado')`)
  check('fechar dia cancela aulas e reservas', closed.sessions >= 1 && closed.bookings >= 1, JSON.stringify(closed))
  const exceptions = await val('select public.admin_list_exceptions()')
  check('exceções listam o dia fechado', exceptions.closures.some((c) => c.reason === 'Feriado'))
  await as(A)
  await expectError('não reserva aula cancelada', `select public.book_class('${closeTarget.id}')`, 'CLASS_CANCELLED')
  const listedClosed = (await db.query(`select cancelled, cancel_reason from public.list_classes() where session_id = '${closeTarget.id}'`)).rows[0]
  check('agenda mostra aula cancelada com motivo', listedClosed.cancelled === true && listedClosed.cancel_reason === 'Feriado')
  check('aluno vê a reserva cancelada', (await db.query('select * from public.list_my_bookings()')).rows.some((b) => b.booking_id === bookingClosed && b.status === 'cancelled'))
  await as(ADMIN)
  await expectError('não reativa aula de dia fechado', `select public.admin_restore_session('${closeTarget.id}')`, 'DAY_CLOSED')
  await db.query(`select public.admin_reopen_day('${closeTarget.day}')`)
  check('reabrir dia devolve as aulas', (await sessionRow(closeTarget.id)).cancelled_at === null)

  // --- Relatórios, planilha e histórico ---------------------------------------------
  const report = await val(`select public.admin_report(current_date - 30, current_date)`)
  check('relatório do período', typeof report.sessions === 'number' && Array.isArray(report.by_modality) && Array.isArray(report.top_absences))
  const rows = await val(`select public.admin_export_bookings(current_date - 30, current_date + 14)`)
  check('planilha de reservas', rows.length > 0 && 'student' in rows[0])
  const audit = await val('select public.admin_list_audit(500)')
  const access = await val('select public.admin_access_report(30)')
  check('acessos dos alunos', access.totals.students >= 2 && access.totals.active_today >= 1 && access.daily.length === 30
    && access.students.some((s) => s.user_agent === 'Teste iPhone') && !access.students.some((s) => s.name === 'Admin Teste'))
  await expectError('acessos: período inválido', 'select public.admin_access_report(0)', 'OUT_OF_WINDOW')
  check('histórico registra as ações', audit.some((a) => a.action === 'day.close' && a.actor_name === 'Admin Teste'))

  // --- Primeiro acesso: "Aula experimental" / "Já sou aluno" ---------------------------
  const NEW = '00000000-0000-0000-0000-0000000000e1'
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${NEW}', true)`)
  await db.exec(`select set_config('request.jwt.claim.sub', '', false)`)
  await db.exec('set role anon')
  check('visitante: celular cadastrado é reconhecido', (await val(`select public.is_phone_registered('+55 (11) 98765-4321')`)) === true)
  check('visitante: celular novo não é reconhecido', (await val(`select public.is_phone_registered('(41) 98888-7777')`)) === false)
  check('visitante: celular inválido → falso', (await val(`select public.is_phone_registered('abc')`)) === false)
  await expectError('visitante não grava identificação', `select public.save_student_identity('Fulano', '41988887777', 'aluno')`, 'permission denied for function save_student_identity')
  await expectError('normalize_phone é interna', `select public.normalize_phone('11987654321')`, 'permission denied for function normalize_phone')
  await db.exec('reset role')
  await as(NEW)
  await expectError('tipo do primeiro acesso inválido', `select public.save_student_identity('Nova Pessoa', '41988887777', 'outro')`, 'INVALID_VALUE')
  await db.query(`select public.save_student_identity('Nova Pessoa', '+55 (41) 98888-7777', 'experimental')`)
  check('primeiro acesso grava "experimental" e normaliza o celular', (await one(`select student_type, phone from public.profiles where id = '${NEW}'`))?.phone === '41988887777'
    && (await val(`select student_type from public.profiles where id = '${NEW}'`)) === 'experimental')
  await db.query(`select public.save_my_identity('Nova Pessoa Silva', '41988887777')`)
  check('save_my_identity (app antigo) continua funcionando e mantém o tipo', (await val(`select student_type from public.profiles where id = '${NEW}'`)) === 'experimental')
  const [trial1, trial2] = await freeSessions()
  await db.query(`select public.book_class('${trial1.id}')`)
  await db.query(`select public.book_class('${trial2.id}')`)
  // Mesmo celular em outro aparelho não reserva de novo a mesma aula.
  const OTHER = '00000000-0000-0000-0000-0000000000e2'
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${OTHER}', true)`)
  await as(OTHER)
  await db.query(`select public.save_student_identity('Nova Pessoa (outro aparelho)', '(41) 98888-7777')`)
  await expectError('mesmo celular, outro aparelho, mesma aula', `select public.book_class('${trial1.id}')`, 'PHONE_ALREADY_BOOKED')
  check('reserva repetida não ocupa vaga', (await sessionRow(trial1.id)).booked_count === 1)
  await db.exec('set role authenticated')
  await expectError('phone_has_booking é interna', `select public.phone_has_booking('${trial1.id}', '41988887777')`, 'permission denied for function phone_has_booking')
  await db.exec('reset role')
  await as(ADMIN)
  const trialRow = async (id) => (await db.query(`select * from public.admin_get_roster('${id}')`)).rows.find((r) => r.full_name === 'Nova Pessoa Silva')
  check('chamada: 1ª reserva marcada como experimental', (await trialRow(trial1.id))?.walk_in_type === 'experimental')
  check('chamada: reservas seguintes sem a marca', (await trialRow(trial2.id))?.walk_in_type === null)

  // --- Segurança ----------------------------------------------------------------------
  await as(A)
  await expectError('aluno não lê a equipe', 'select public.admin_list_staff()', 'NOT_ADMIN')
  await expectError('aluno não vê acessos', 'select public.admin_access_report(30)', 'NOT_ADMIN')
  await expectError('aluno não muda regras', `select public.admin_update_settings('{}')`, 'NOT_ADMIN')
  await db.exec('set role authenticated')
  check('RLS: aluno não lê convites', (await db.query('select * from public.staff_invites')).rows.length === 0)
  check('RLS: aluno não lê histórico', (await db.query('select * from public.audit_log')).rows.length === 0)
  check('RLS: aluno não lê regras', (await db.query('select * from public.app_settings')).rows.length === 0)
  await db.exec('reset role')
  await db.exec('set role anon')
  await expectError('visitante não reserva em nome de outro', `select public.admin_book_for_student('${s1.id}', '11987654321', true)`, 'permission denied for function admin_book_for_student')
  check('visitante lê regras públicas', (await val('select public.get_public_settings()')).booking_window_weeks === 2)
  await db.exec('reset role')
}
