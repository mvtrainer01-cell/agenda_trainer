import { registerSW } from 'virtual:pwa-register'

/** De quanto em quanto tempo o app aberto procura uma versão nova. */
const UPDATE_CHECK_MS = 30 * 60_000

/**
 * PWA sempre na versão publicada mais recente.
 *
 * Com `registerType: 'autoUpdate'`, a versão nova é baixada em segundo plano
 * e assume na hora; `registerSW` então recarrega a página. Sem isso, o
 * navegador mostraria a versão antiga (em cache) até a visita seguinte.
 * O app também confere atualizações enquanto fica aberto (ex.: no celular).
 */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return
      window.setInterval(() => void registration.update().catch(() => undefined), UPDATE_CHECK_MS)
    },
  })
}
