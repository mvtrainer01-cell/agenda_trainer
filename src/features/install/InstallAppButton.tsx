import { useCallback, useMemo, useState } from 'react'
import { BottomSheet } from '../../shared/ui/BottomSheet'
import { promptInstall, useInstallPrompt } from './installPrompt'
import { detectPlatform, isRunningStandalone, type PlatformInfo } from './platform'
import './InstallAppButton.css'

/**
 * Etiqueta "Baixar app" no cabeçalho do celular.
 * - Android/Chrome: abre a instalação nativa do navegador.
 * - iPhone (ou quando o navegador não oferece): mostra o passo a passo.
 * - Some se o app já estiver instalado ou se for um computador.
 */
export function InstallAppButton() {
  const { canPromptNatively, installed } = useInstallPrompt()
  const [showSteps, setShowSteps] = useState(false)
  const info = useMemo(() => detectPlatform(navigator.userAgent, navigator.maxTouchPoints), [])
  const closeSteps = useCallback(() => setShowSteps(false), [])

  if (!info.isMobile || installed || isRunningStandalone()) return null

  async function handleClick() {
    if (canPromptNatively && (await promptInstall()) !== 'unavailable') return
    setShowSteps(true)
  }

  return (
    <>
      <button type="button" className="install-tag" onClick={() => void handleClick()}>
        <DownloadIcon />
        Baixar app
      </button>
      <BottomSheet open={showSteps} onClose={closeSteps} label="Instalar o app">
        <InstallSteps info={info} onClose={closeSteps} />
      </BottomSheet>
    </>
  )
}

function InstallSteps({ info, onClose }: { info: PlatformInfo; onClose: () => void }) {
  const steps =
    info.platform === 'ios'
      ? [
          <>
            Toque no botão <b>Compartilhar</b> <ShareIcon /> na barra do Safari.
          </>,
          <>
            Role a lista e toque em <b>Adicionar à Tela de Início</b>.
          </>,
          <>
            Toque em <b>Adicionar</b>. O app aparece na sua tela inicial.
          </>,
        ]
      : [
          <>
            Toque no menu <b>⋮</b> do navegador, no canto superior.
          </>,
          <>
            Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.
          </>,
          <>
            Confirme. O app aparece na sua tela inicial.
          </>,
        ]

  return (
    <div className="install-steps">
      <h3>Instalar o app</h3>
      <div className="sub">Tenha a agenda na tela inicial e abra como um aplicativo.</div>
      {info.platform === 'ios' && !info.isIosSafari && (
        <div className="warn">
          No iPhone, a instalação funciona pelo <b>Safari</b>. Abra este endereço no Safari e siga os passos.
        </div>
      )}
      <ol>
        {steps.map((step, index) => (
          <li key={index}>
            <span className="num">{index + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="actions">
        <button type="button" className="btn primary" onClick={onClose}>
          Entendi
        </button>
      </div>
    </div>
  )
}

const DownloadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
)

const ShareIcon = () => (
  <svg className="inline-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="ícone Compartilhar">
    <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </svg>
)
