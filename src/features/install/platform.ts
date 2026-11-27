/**
 * Detecção da plataforma, para decidir como oferecer a instalação do PWA.
 * Função pura (recebe os dados do navegador) para poder ser testada.
 */
export type InstallPlatform = 'ios' | 'android' | 'other'

export interface PlatformInfo {
  platform: InstallPlatform
  /** Celular ou tablet. A etiqueta "Baixar app" só aparece nesses aparelhos. */
  isMobile: boolean
  /** No iPhone a instalação só funciona pelo Safari. */
  isIosSafari: boolean
}

export function detectPlatform(userAgent: string, maxTouchPoints: number): PlatformInfo {
  // iPadOS se apresenta como "Macintosh", mas tem tela de toque.
  const isIos = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
  const isAndroid = /Android/i.test(userAgent)
  // Chrome, Firefox, Edge e outros no iOS se identificam com estes sufixos.
  const isIosSafari = isIos && /Safari/i.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(userAgent)

  return {
    platform: isIos ? 'ios' : isAndroid ? 'android' : 'other',
    isMobile: isIos || isAndroid || /Mobi/i.test(userAgent),
    isIosSafari,
  }
}

/** `true` quando o app já está aberto instalado (tela inicial), e não no navegador. */
export function isRunningStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches
}
