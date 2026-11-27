import { LockIcon } from '../shared/ui/icons'
import { navigate } from './route'
import './AdminEntryButton.css'

/** Entrada da área do administrador (o único login do sistema). */
export function AdminEntryButton() {
  return (
    <button type="button" className="admin-entry" onClick={() => navigate('admin')} aria-label="Entrar como administrador">
      <LockIcon />
      Admin
    </button>
  )
}
