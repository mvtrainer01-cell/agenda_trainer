import type { StudentIdentity } from '../domain/identity'
import type { PublicSettings } from '../domain/policy'
import type { Booking, ClassSession, Modality, Student } from '../domain/types'

/**
 * Contrato de acesso a dados do app do aluno.
 *
 * As telas só conhecem esta interface. Existem duas implementações:
 * - `mock/`: dados simulados no navegador (localStorage), igual ao protótipo;
 * - `supabase/`: banco real.
 *
 * O aluno NÃO faz login. A agenda é pública; na primeira reserva ele informa
 * nome e celular (`saveIdentity`), que ficam ligados a este aparelho.
 *
 * Erros de negócio são lançados como `BookingError` (domain/errors.ts).
 */
export interface AgendaRepository {
  /** Aluno identificado neste aparelho, ou `null` se ainda não informou nome e celular. */
  getStudent(): Promise<Student | null>

  /** Grava (ou corrige) nome e celular do aluno deste aparelho. */
  saveIdentity(identity: StudentIdentity): Promise<void>

  /**
   * O celular já é conhecido (outro aparelho ou cadastro do admin)? Decide se o
   * primeiro acesso mostra "Aula experimental" / "Já sou aluno".
   */
  isPhoneRegistered(phone: string): Promise<boolean>

  /**
   * "Não sou eu": desliga o aparelho do aluno atual. As reservas dele
   * continuam valendo (o admin vê), mas deixam de aparecer aqui.
   */
  forgetIdentity(): Promise<void>

  /** Modalidades ativas, em ordem de exibição. */
  listModalities(): Promise<Modality[]>

  /**
   * Todas as aulas da janela de agendamento (RN-06: semana atual + próxima),
   * com a ocupação atual e a reserva do aluno, se houver.
   */
  listClasses(): Promise<ClassSession[]>

  /** Reservas ativas do aluno (futuras e já realizadas). Vazio se não identificado. */
  listMyBookings(): Promise<Booking[]>

  /** Reserva uma vaga. Exige identificação. RN-05 a RN-11. */
  bookClass(sessionId: string): Promise<void>

  /** Cancela uma reserva. RN-14 e RN-15. */
  cancelBooking(bookingId: string): Promise<void>

  /** Regras configuradas pelo admin (prazos, janela, fila) e aviso do topo. Pública. */
  getSettings(): Promise<PublicSettings>

  /** Entra na fila de uma aula lotada. Devolve a posição (1 = próximo). */
  joinWaitlist(sessionId: string): Promise<number>

  /** Sai da fila de espera da aula. */
  leaveWaitlist(sessionId: string): Promise<void>

  /**
   * Avisa quando a ocupação das aulas muda por ação de outras pessoas
   * (RN-11, RN-22). Retorna a função para parar de escutar.
   */
  subscribeToChanges(onChange: () => void): () => void
}
