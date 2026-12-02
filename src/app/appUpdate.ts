/**
 * Garante que ninguém fica preso numa versão antiga do app.
 *
 * Cada build publica `/version.json` com um id único, que também vai embutido
 * no código (`__APP_VERSION__`). O app compara os dois ao abrir, ao voltar
 * para a aba e a cada 5 minutos. Se forem diferentes, apaga o cache do app
 * (Cache Storage do service worker), pede a versão nova e recarrega.
 *
 * Proteção contra loop: no máximo uma recarga por versão nova (sessionStorage).
 */

const VERSION_URL = '/version.json'
const CHECK_EVERY_MS = 5 * 60_000
const RELOADED_FOR_KEY = 'mv-agenda:reloaded-for'

/** Versão publicada no servidor, ou `null` (sem internet, modo dev...). */
async function fetchPublishedVersion(): Promise<string | null> {
  try {
    const response = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' })
    if (!response.ok) return null
    const body = (await response.json()) as { version?: unknown }
    return typeof body.version === 'string' ? body.version : null
  } catch {
    return null
  }
}

/** Apaga tudo o que o service worker guardou e pede a ele a versão nova. */
export async function clearAppCache(): Promise<void> {
  if ('caches' in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map((key) => caches.delete(key)))
  }
  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map((r) => r.update().catch(() => undefined)))
  }
}

function alreadyReloadedFor(version: string): boolean {
  try {
    return sessionStorage.getItem(RELOADED_FOR_KEY) === version
  } catch {
    return false
  }
}

function markReloadedFor(version: string): void {
  try {
    sessionStorage.setItem(RELOADED_FOR_KEY, version)
  } catch {
    // sem sessionStorage (modo privado): segue sem a proteção, a versão nova já resolve
  }
}

async function checkForNewVersion(): Promise<void> {
  const published = await fetchPublishedVersion()
  if (!published || published === __APP_VERSION__ || alreadyReloadedFor(published)) return
  markReloadedFor(published)
  await clearAppCache()
  window.location.reload()
}

/** Liga a checagem de versão (só no build de produção). */
export function watchForAppUpdates(): void {
  if (import.meta.env.DEV) return
  void checkForNewVersion()
  window.setInterval(() => void checkForNewVersion(), CHECK_EVERY_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForNewVersion()
  })
}
