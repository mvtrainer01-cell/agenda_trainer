/**
 * Tipos centrais do domínio "Agenda de Aulas".
 * Não dependem de React nem do Supabase: qualquer camada pode importá-los.
 */

/** Data local no formato `YYYY-MM-DD` (fuso da academia). */
export type IsoDate = string

/** Horário local no formato `HH:MM` (24h). */
export type TimeOfDay = string

export type ModalityId = string

/** Modalidade de aula (Funcional, Musculação...). */
export interface Modality {
  id: ModalityId
  name: string
  /** Cor de destaque da modalidade (CSS), dentro da paleta verde e preto. */
  color: string
  /** Ordem de exibição nos filtros. */
  sortOrder: number
}

/** Dados fixos de uma aula (uma ocorrência única de uma modalidade). RN-02. */
export interface ClassInfo {
  id: string
  modalityId: ModalityId
  date: IsoDate
  time: TimeOfDay
  startsAt: Date
  durationMin: number
  capacity: number
  coach: string
  room: string
}

/** Aula com a ocupação atual e a situação do aluno logado. */
export interface ClassSession extends ClassInfo {
  takenSeats: number
  /** Id da reserva do aluno nesta aula, ou `null` se ele não reservou. */
  myBookingId: string | null
  /** Aula cancelada pela academia (feriado, imprevisto). */
  cancelled: boolean
  cancelReason: string | null
  /** Posição do aluno na fila de espera (1 = próximo), ou `null`. */
  myWaitlistPosition: number | null
}

/** Reserva do aluno em uma única aula (RN-05: sem recorrência). */
export interface Booking {
  id: string
  createdAt: Date
  session: ClassInfo
  /** `cancelled` só aparece quando a ACADEMIA cancelou (o aluno precisa ver o aviso). */
  status: 'booked' | 'cancelled'
  cancelReason: string | null
}

/**
 * Aluno identificado neste aparelho (nome e celular informados na primeira
 * reserva). Não há login: plano e validade só existem se o admin cadastrar.
 */
export interface Student {
  id: string
  fullName: string
  /** Só dígitos (DDD + número). */
  phone: string
  planName: string | null
  planValidUntil: IsoDate | null
}

/** Estado do botão da aula na agenda. */
export type ClassStatus = 'booked' | 'cancelled' | 'closed' | 'waiting' | 'full' | 'available'
