import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { watchForAppUpdates } from './app/appUpdate'
import { registerServiceWorker } from './app/registerServiceWorker'
import { ServicesContext } from './app/services'
import { createServices } from './data/createServices'
import { initInstallPrompt } from './features/install/installPrompt'
import './styles/tokens.css'
import './styles/base.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // vagas mudam: dados com mais de 30s são recarregados
      retry: 1,
      refetchOnWindowFocus: true, // ao voltar para o app, atualiza as vagas
    },
  },
})

initInstallPrompt() // antes de tudo: o navegador pode avisar cedo que o app é instalável
registerServiceWorker() // versão nova publicada → recarrega sozinho
watchForAppUpdates() // confere /version.json: se mudou, limpa o cache e recarrega

const services = await createServices()

const root = document.getElementById('root')
if (!root) throw new Error('Elemento #root não encontrado em index.html.')

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ServicesContext value={services}>
        <App />
      </ServicesContext>
    </QueryClientProvider>
  </StrictMode>,
)
