/**
 * Gestão → Equipe (docs/ADMIN-GESTAO.md, 1.x).
 * Convite por CÓDIGO (sem e-mail): o admin gera o código e a pessoa cria a
 * própria senha em /admin → "Primeiro acesso".
 */
import { useState } from 'react'
import { isValidEmail, STAFF_ROLE_LABELS, STAFF_ROLES, type StaffInvite, type StaffMember, type StaffRole } from '../../../domain/management'
import { errorMessage } from '../../../domain/messages'
import { useCreateResetCode, useInviteStaff, useRemoveStaff, useRevokeInvite, useStaff, useUpdateStaff } from '../../../queries/managementQueries'
import { BottomSheet } from '../../../shared/ui/BottomSheet'
import { useToast } from '../../../shared/ui/toastContext'
import { initials } from './formUtils'
import { Avatar, Badge, Field, FormError, ListRow, MgmtScreen, Note, QueryView, SectionTitle, Segmented, SettingRow, SheetActions, Switch } from './ui'

const ROLE_OPTIONS = STAFF_ROLES.map((role) => ({ value: role, label: STAFF_ROLE_LABELS[role].label }))

const formatDate = (date: Date) => date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

export function StaffScreen({ onBack }: { onBack: () => void }) {
  const staff = useStaff()
  const [inviteOpen, setInviteOpen] = useState(false)
  const [editing, setEditing] = useState<StaffMember | null>(null)

  return (
    <MgmtScreen title="Equipe" onBack={onBack}>
      <QueryView query={staff}>
        {({ members, invites }) => (
          <>
            <SectionTitle
              action={
                <button type="button" className="adm-btn primary sm" onClick={() => setInviteOpen(true)}>
                  + Adicionar
                </button>
              }
            >
              {members.length} {members.length === 1 ? 'pessoa' : 'pessoas'}
            </SectionTitle>
            <div className="mg-list">
              {members.map((m) => (
                <ListRow
                  key={m.userId}
                  leading={<Avatar dark={m.role === 'admin'}>{initials(m.fullName)}</Avatar>}
                  title={m.isMe ? `${m.fullName} (você)` : m.fullName}
                  subtitle={m.email}
                  muted={!m.active}
                  trailing={
                    m.active ? (
                      <Badge tone={m.role === 'admin' ? 'dark' : 'green'}>{STAFF_ROLE_LABELS[m.role].label}</Badge>
                    ) : (
                      <Badge tone="off">Inativo</Badge>
                    )
                  }
                  onClick={() => setEditing(m)}
                />
              ))}
            </div>

            {invites.length > 0 && (
              <>
                <SectionTitle>Códigos pendentes</SectionTitle>
                <div className="mg-list">
                  {invites.map((invite) => (
                    <InviteRow key={invite.id} invite={invite} />
                  ))}
                </div>
              </>
            )}

            <Note>
              <b>Admin</b>: {STAFF_ROLE_LABELS.admin.description} <b>Professor</b>: {STAFF_ROLE_LABELS.professor.description}
            </Note>
          </>
        )}
      </QueryView>

      <InviteSheet open={inviteOpen} onClose={() => setInviteOpen(false)} />
      <BottomSheet open={editing !== null} onClose={() => setEditing(null)} label="Editar pessoa da equipe">
        {editing && <MemberForm key={editing.userId} member={editing} onClose={() => setEditing(null)} />}
      </BottomSheet>
    </MgmtScreen>
  )
}

/** Convite ou código de nova senha ainda não usado (1.2, 1.5). */
function InviteRow({ invite }: { invite: StaffInvite }) {
  const revoke = useRevokeInvite()
  const toast = useToast()
  const kind = invite.kind === 'invite' ? 'Primeiro acesso' : 'Nova senha'

  function handleRevoke() {
    if (!window.confirm(`Cancelar o código de ${invite.fullName}?`)) return
    revoke.mutate(invite.id, {
      onSuccess: () => toast('Código cancelado'),
      onError: (error) => toast(errorMessage(error)),
    })
  }

  return (
    <ListRow
      leading={<Avatar>🔑</Avatar>}
      title={invite.fullName}
      subtitle={`${kind} · ${invite.email} · código ${invite.code} · vale até ${formatDate(invite.expiresAt)}`}
      trailing={
        <button type="button" className="adm-btn danger sm" onClick={handleRevoke} disabled={revoke.isPending} aria-busy={revoke.isPending}>
          Cancelar
        </button>
      }
    />
  )
}

/** Mostra o código gerado com instrução e botão de copiar. */
function CodeBox({ code, email, kind }: { code: string; email: string; kind: 'invite' | 'reset' }) {
  const toast = useToast()

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      toast('Código copiado')
    } catch {
      toast('Não foi possível copiar. Anote o código.')
    }
  }

  return (
    <>
      <div className="mg-code" aria-label="Código de acesso">
        {code}
      </div>
      <Note>
        Peça para a pessoa abrir <b>{window.location.origin}/admin</b> → <b>{kind === 'invite' ? 'Primeiro acesso' : 'Primeiro acesso ou nova senha'}</b>,
        usar o e-mail <b>{email}</b> e este código. {kind === 'invite' ? 'Vale por 7 dias.' : 'Vale por 2 dias.'}
      </Note>
      <SheetActions>
        <button type="button" className="adm-btn ghost block" onClick={() => void copy()}>
          Copiar código
        </button>
      </SheetActions>
    </>
  )
}

/** 1.2: adicionar alguém à equipe. */
function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const invite = useInviteStaff()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<StaffRole>('professor')
  const [code, setCode] = useState<string | null>(null)

  function close() {
    onClose()
    setFullName('')
    setEmail('')
    setRole('professor')
    setCode(null)
    invite.reset()
  }

  const valid = fullName.trim().length >= 2 && isValidEmail(email)

  function submit() {
    if (!valid) return
    invite.mutate({ fullName, email, role }, { onSuccess: (generated) => setCode(generated) })
  }

  return (
    <BottomSheet open={open} onClose={close} label="Adicionar à equipe">
      <div className="mg-sheet">
        <h3>Adicionar à equipe</h3>
        {code ? (
          <>
            <p className="mg-sub">Pronto! Este é o código de primeiro acesso de {fullName.trim()}.</p>
            <CodeBox code={code} email={email.trim().toLowerCase()} kind="invite" />
            <SheetActions>
              <button type="button" className="adm-btn primary block" onClick={close}>
                Concluir
              </button>
            </SheetActions>
          </>
        ) : (
          <>
            <p className="mg-sub">Gera um código. Com ele, a pessoa cria a própria senha e entra no painel.</p>
            <Field label="Nome completo" htmlFor="st-name">
              <input id="st-name" className="adm-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ex.: Carlos Andrade" />
            </Field>
            <Field label="E-mail" htmlFor="st-email">
              <input
                id="st-email"
                className="adm-input"
                type="email"
                inputMode="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@exemplo.com"
              />
            </Field>
            <Field label="Papel" hint={STAFF_ROLE_LABELS[role].description}>
              <Segmented label="Papel" options={ROLE_OPTIONS} value={role} onChange={setRole} />
            </Field>
            <FormError error={invite.error} />
            <SheetActions>
              <button type="button" className="adm-btn primary block" onClick={submit} disabled={!valid || invite.isPending} aria-busy={invite.isPending}>
                {invite.isPending ? 'Gerando…' : 'Gerar código de acesso'}
              </button>
              <button type="button" className="adm-btn ghost block" onClick={close}>
                Cancelar
              </button>
            </SheetActions>
          </>
        )}
      </div>
    </BottomSheet>
  )
}

/** 1.3 a 1.5: editar, desativar, nova senha e excluir. */
function MemberForm({ member, onClose }: { member: StaffMember; onClose: () => void }) {
  const update = useUpdateStaff()
  const resetCode = useCreateResetCode()
  const remove = useRemoveStaff()
  const toast = useToast()
  const [fullName, setFullName] = useState(member.fullName)
  const [role, setRole] = useState<StaffRole>(member.role)
  const [active, setActive] = useState(member.active)

  function save() {
    update.mutate(
      { userId: member.userId, fullName, role, active },
      {
        onSuccess: () => {
          toast('Equipe atualizada')
          onClose()
        },
      },
    )
  }

  function handleRemove() {
    if (!window.confirm(`Excluir o acesso de ${member.fullName}? A pessoa não consegue mais entrar. O histórico de chamadas continua.`)) return
    remove.mutate(member.userId, {
      onSuccess: () => {
        toast('Acesso excluído')
        onClose()
      },
      onError: (error) => toast(errorMessage(error)),
    })
  }

  return (
    <div className="mg-sheet">
      <h3>{member.fullName}</h3>
      <p className="mg-sub">
        {member.email} · na equipe desde {member.createdAt.toLocaleDateString('pt-BR')}
      </p>
      {member.isMe && <Note>Este é você: não dá para mudar o próprio papel, desativar ou excluir o próprio acesso.</Note>}

      <Field label="Nome" htmlFor="sm-name">
        <input id="sm-name" className="adm-input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </Field>
      <Field label="Papel" hint={STAFF_ROLE_LABELS[role].description}>
        {member.isMe ? (
          <Badge tone="dark">{STAFF_ROLE_LABELS[role].label}</Badge>
        ) : (
          <Segmented label="Papel" options={ROLE_OPTIONS} value={role} onChange={setRole} />
        )}
      </Field>
      <div style={{ marginTop: 14 }}>
        <SettingRow title="Acesso ativo" description="Desativado não entra no painel.">
          <Switch checked={active} onChange={setActive} label="Acesso ativo" disabled={member.isMe} />
        </SettingRow>
      </div>

      <FormError error={update.error} />
      <SheetActions>
        <button type="button" className="adm-btn primary block" onClick={save} disabled={fullName.trim().length < 2 || update.isPending} aria-busy={update.isPending}>
          {update.isPending ? 'Salvando…' : 'Salvar'}
        </button>
      </SheetActions>

      {resetCode.data ? (
        <CodeBox code={resetCode.data} email={member.email} kind="reset" />
      ) : (
        <SheetActions>
          <button type="button" className="adm-btn ghost block" onClick={() => resetCode.mutate(member.userId)} disabled={resetCode.isPending} aria-busy={resetCode.isPending}>
            {resetCode.isPending ? 'Gerando…' : 'Gerar código de nova senha'}
          </button>
        </SheetActions>
      )}
      <FormError error={resetCode.error} />

      {!member.isMe && (
        <SheetActions>
          <button type="button" className="adm-btn danger block" onClick={handleRemove} disabled={remove.isPending} aria-busy={remove.isPending}>
            Excluir acesso
          </button>
        </SheetActions>
      )}
    </div>
  )
}
