/**
 * Guarda o evento `beforeinstallprompt` (Chrome/Edge/Android), que permite
 * abrir a instalação nativa do PWA a partir de um botão nosso.
 *
 * O navegador pode disparar o evento ANTES do React montar, então o listener
 * é registrado em `main.tsx` via `initInstallPrompt()`.
 *
 * Obs.: o evento só existe em HTTPS (ou localhost). Pelo IP da rede local
 * (http://192.168...) ele não dispara, e a etiqueta mostra o passo a passo.
 */
import { useSyncExternalStore } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export interface InstallPromptState {
  /** O navegador permite abrir a instalação nativa agora. */
  canPromptNatively: boolean
  /** O app acabou de ser instalado nesta sessão. */
  installed: boolean
}

let deferredEvent: BeforeInstallPromptEvent | null = null
let snapshot: InstallPromptState = { canPromptNatively: false, installed: false }
const listeners = new Set<() => void>()

function update(next: Partial<InstallPromptState>): void {
  snapshot = { ...snapshot, ...next }
  listeners.forEach((notify) => notify())
}

export function initInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // usamos o nosso botão no lugar do aviso padrão do navegador
    deferredEvent = event as BeforeInstallPromptEvent
    update({ canPromptNatively: true })
  })
  window.addEventListener('appinstalled', () => {
    deferredEvent = null
    update({ canPromptNatively: false, installed: true })
  })
}

/** Abre a instalação nativa. Retorna `unavailable` se o navegador não oferece. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredEvent) return 'unavailable'
  const event = deferredEvent
  deferredEvent = null // o evento só pode ser usado uma vez
  update({ canPromptNatively: false })
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useInstallPrompt(): InstallPromptState {
  return useSyncExternalStore(subscribe, () => snapshot)
}
