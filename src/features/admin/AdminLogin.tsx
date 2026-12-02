import { useState, type FormEvent } from 'react'
import { env } from '../../config/env'
import { MOCK_ADMIN_CREDENTIALS } from '../../data/mock/mockAdminRepository'
import { PASSWORD_MIN_LENGTH } from '../../domain/management'
import { errorMessage } from '../../domain/messages'
import { useAdminSignIn, useRedeemAccessCode } from '../../queries/adminQueries'
import { PasswordInput } from '../../shared/ui/PasswordInput'
import { AdminHeader } from './AdminHeader'

/** Login da equipe (admin e professor). Com código, também faz o primeiro acesso ou a nova senha (1.2, 1.5). */
export function AdminLogin({ onExit }: { onExit: () => void }) {
  const [mode, setMode] = useState<'login' | 'code'>('login')

  return (
    <div className="adm">
      <AdminHeader title={mode === 'login' ? 'Entrar' : 'Primeiro acesso'} />
      <div className="adm-content">
        {mode === 'login' ? (
          <LoginForm onExit={onExit} onUseCode={() => setMode('code')} />
        ) : (
          <AccessCodeForm onBack={() => setMode('login')} />
        )}
      </div>
    </div>
  )
}

function LoginForm({ onExit, onUseCode }: { onExit: () => void; onUseCode: () => void }) {
  const signIn = useAdminSignIn()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!email.trim() || !password) return
    signIn.mutate({ email, password })
  }

  return (
    <form className="adm-inner adm-login" onSubmit={handleSubmit} noValidate>
      <p className="adm-login-intro">Acesso da equipe (administradores e professores).</p>

      <label className="adm-label" htmlFor="adm-email">
        E-mail
      </label>
      <input id="adm-email" className="adm-input" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />

      <label className="adm-label" htmlFor="adm-password">
        Senha
      </label>
      <PasswordInput id="adm-password" className="adm-input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />

      {signIn.isError && (
        <div className="adm-error" role="alert">
          {errorMessage(signIn.error)}
        </div>
      )}

      <button className="adm-btn primary block" type="submit" disabled={signIn.isPending || !email.trim() || !password} aria-busy={signIn.isPending}>
        {signIn.isPending ? 'Entrando…' : 'Entrar'}
      </button>
      <button className="adm-btn ghost block" type="button" onClick={onUseCode}>
        Primeiro acesso (tenho um código)
      </button>
      <button className="adm-btn ghost block" type="button" onClick={onExit}>
        ‹ Voltar para a agenda
      </button>

      {env.dataSource === 'mock' && (
        <div className="adm-demo">
          <b>Modo demonstração.</b> Use <code>{MOCK_ADMIN_CREDENTIALS.email}</code> e a senha <code>{MOCK_ADMIN_CREDENTIALS.password}</code>.
        </div>
      )}
    </form>
  )
}

/** Código gerado pelo admin: cria a conta (convite) ou troca a senha (nova senha), e já entra. */
function AccessCodeForm({ onBack }: { onBack: () => void }) {
  const redeem = useRedeemAccessCode()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password.length < PASSWORD_MIN_LENGTH) return setLocalError(`A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`)
    if (password !== confirm) return setLocalError('As senhas não conferem.')
    setLocalError(null)
    redeem.mutate({ email, code, password })
  }

  const ready = email.trim() && code.trim().length === 8 && password && confirm

  return (
    <form className="adm-inner adm-login" onSubmit={handleSubmit} noValidate>
      <p className="adm-login-intro">
        Só para quem recebeu um código do administrador. Use o mesmo e-mail que ele cadastrou e crie sua senha. Sem código, não é possível entrar.
      </p>

      <label className="adm-label" htmlFor="ac-email">
        E-mail
      </label>
      <input id="ac-email" className="adm-input" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />

      <label className="adm-label" htmlFor="ac-code">
        Código
      </label>
      <input
        id="ac-code"
        className="adm-input"
        autoComplete="one-time-code"
        autoCapitalize="characters"
        maxLength={8}
        placeholder="Ex.: K7M2QX9P"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
      />

      <label className="adm-label" htmlFor="ac-password">
        Nova senha (mínimo {PASSWORD_MIN_LENGTH} caracteres)
      </label>
      <PasswordInput id="ac-password" className="adm-input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />

      <label className="adm-label" htmlFor="ac-confirm">
        Confirme a senha
      </label>
      <PasswordInput id="ac-confirm" className="adm-input" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />

      {(localError || redeem.isError) && (
        <div className="adm-error" role="alert">
          {localError ?? errorMessage(redeem.error)}
        </div>
      )}

      <button className="adm-btn primary block" type="submit" disabled={redeem.isPending || !ready} aria-busy={redeem.isPending}>
        {redeem.isPending ? 'Entrando…' : 'Criar senha e entrar'}
      </button>
      <button className="adm-btn ghost block" type="button" onClick={onBack}>
        ‹ Voltar para o login
      </button>
    </form>
  )
}
