import { useState, type FormEvent } from 'react'
import { env } from '../../config/env'
import { MOCK_ADMIN_CREDENTIALS } from '../../data/mock/mockAdminRepository'
import { errorMessage } from '../../domain/messages'
import { useAdminSignIn } from '../../queries/adminQueries'
import { AdminHeader } from './AdminHeader'

/** Login do administrador (e-mail e senha). É o único login do sistema. */
export function AdminLogin({ onExit }: { onExit: () => void }) {
  const signIn = useAdminSignIn()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!email.trim() || !password) return
    signIn.mutate({ email, password })
  }

  return (
    <div className="adm">
      <AdminHeader title="Entrar" />
      <div className="adm-content">
        <form className="adm-inner adm-login" onSubmit={handleSubmit} noValidate>
          <p className="adm-login-intro">Acesso exclusivo do administrador para ver as aulas e fazer a chamada.</p>

          <label className="adm-label" htmlFor="adm-email">
            E-mail
          </label>
          <input
            id="adm-email"
            className="adm-input"
            type="email"
            inputMode="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label className="adm-label" htmlFor="adm-password">
            Senha
          </label>
          <input
            id="adm-password"
            className="adm-input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {signIn.isError && (
            <div className="adm-error" role="alert">
              {errorMessage(signIn.error)}
            </div>
          )}

          <button className="adm-btn primary block" type="submit" disabled={signIn.isPending || !email.trim() || !password} aria-busy={signIn.isPending}>
            {signIn.isPending ? 'Entrando…' : 'Entrar'}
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
      </div>
    </div>
  )
}
