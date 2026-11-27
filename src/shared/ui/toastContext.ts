import { createContext, useContext } from 'react'

export type ShowToast = (message: string) => void

export const ToastContext = createContext<ShowToast | null>(null)

/** Mostra um aviso rápido (ver `<ToastProvider>`). */
export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast precisa estar dentro de <ToastProvider>.')
  return show
}
