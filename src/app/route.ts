import { useSyncExternalStore } from 'react'

/**
 * Navegação mínima por URL (sem biblioteca de rotas):
 * - `/`      → app do aluno (sem login);
 * - `/admin` → painel do administrador (único com login).
 * Usar URL permite salvar o painel nos favoritos e usar o "voltar" do navegador.
 * Em produção, o Cloudflare Pages devolve o index.html para qualquer caminho.
 */
export type Route = 'student' | 'admin'

export const ADMIN_PATH = '/admin'
const NAVIGATE_EVENT = 'mv-agenda:navigate'

function readRoute(): Route {
  return window.location.pathname.replace(/\/+$/, '') === ADMIN_PATH ? 'admin' : 'student'
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange)
  window.addEventListener(NAVIGATE_EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(NAVIGATE_EVENT, onChange)
  }
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, readRoute)
}

export function navigate(route: Route): void {
  const path = route === 'admin' ? ADMIN_PATH : '/'
  if (window.location.pathname === path) return
  window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
}
