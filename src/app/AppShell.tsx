import type { ReactNode, Ref } from 'react'
import { InstallAppButton } from '../features/install/InstallAppButton'
import { AdminEntryButton } from './AdminEntryButton'
import { BottomNav } from './BottomNav'
import { BrandLogo } from './BrandLogo'
import type { NavProps } from './tabs'
import { TopBar } from './TopBar'

interface AppShellProps {
  isDesktop: boolean
  /** Saudação ("Olá, Matheus 👋"). */
  hello: string
  title: string
  nav?: NavProps
  initials?: string
  contentRef?: Ref<HTMLElement>
  children: ReactNode
}

/**
 * Estrutura da página. As telas são as mesmas; só a moldura muda:
 * - celular: cabeçalho preto (logo centralizada e "Baixar app") + barra de abas inferior;
 * - site (≥ 900px): barra do topo (abas, logo ao centro, aluno) + conteúdo centralizado.
 */
export function AppShell({ isDesktop, hello, title, nav, initials, contentRef, children }: AppShellProps) {
  return (
    <>
      {isDesktop ? (
        <TopBar nav={nav} greeting={nav ? hello : undefined} initials={initials} />
      ) : (
        <header className="app-header">
          {/* Linha da logo (grade 1fr | logo | 1fr): "Admin" à esquerda, logo ao centro, "Baixar app" à direita. */}
          <div className="app-header-top">
            <div className="app-header-start">
              <AdminEntryButton />
            </div>
            <BrandLogo height={52} className="app-header-logo" />
            <div className="app-header-action">
              <InstallAppButton />
            </div>
          </div>
          <div className="hello">{hello}</div>
          <h1>{title}</h1>
        </header>
      )}

      <main className="content" ref={contentRef}>
        <div className="page">
          {isDesktop && <h1 className="page-title">{title}</h1>}
          {children}
        </div>
      </main>

      {!isDesktop && nav && <BottomNav {...nav} />}
    </>
  )
}
