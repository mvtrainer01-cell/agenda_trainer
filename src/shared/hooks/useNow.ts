import { useEffect, useState } from 'react'

/**
 * Hora atual que se atualiza sozinha. Assim "Encerrada" (RN-09) e o prazo
 * de cancelamento (RN-14) mudam na tela sem precisar recarregar.
 */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}
