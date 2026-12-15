/**
 * Identificação do aluno, sem login.
 *
 * O aluno abre a agenda sem se identificar. Na primeira reserva, informa nome
 * e celular, que ficam guardados no aparelho para as próximas.
 * As mesmas regras são conferidas no banco (`save_student_identity`).
 */

/**
 * Marcado no primeiro acesso, por quem informa um celular ainda não cadastrado.
 * Mesmos valores do banco (`profiles.student_type`).
 */
export const STUDENT_TYPES = ['experimental', 'aluno'] as const
export type StudentType = (typeof STUDENT_TYPES)[number]
export const STUDENT_TYPE_LABELS: Record<StudentType, string> = { experimental: 'Aula experimental', aluno: 'Já sou aluno' }

/** Dados que o aluno informa na primeira reserva. `phone` só com dígitos (DDD + número). */
export interface StudentIdentity {
  fullName: string
  phone: string
  /** Só no primeiro acesso com celular novo; fora disso fica vazio. */
  studentType?: StudentType | null
}

export const IDENTITY_LIMITS = { nameMinLength: 3, nameMaxLength: 80 } as const

export type IdentityField = keyof StudentIdentity

export type IdentityValidation =
  | { ok: true; value: StudentIdentity }
  | { ok: false; errors: Partial<Record<IdentityField, string>> }

/** Tira espaços duplicados e das pontas. */
export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

/** Só dígitos, sem o código do país (+55). */
export function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits
}

/** Celular ou fixo brasileiro com DDD: 10 ou 11 dígitos, DDD sem zero. */
export function isValidPhone(digits: string): boolean {
  return /^[1-9]{2}\d{8,9}$/.test(digits)
}

/** Máximo de dígitos do celular: DDD (2) + número (9). */
export const PHONE_MAX_DIGITS = 11

/**
 * Máscara enquanto digita: aceita só números (no máximo 11, sem o +55) e
 * formata aos poucos: `(11` → `(11) 9876` → `(11) 9876-5432` → `(11) 98765-4321`.
 * Fixo com 10 dígitos fica `(11) 3456-7890`.
 */
export function maskPhone(value: string): string {
  const d = normalizePhone(value).slice(0, PHONE_MAX_DIGITS)
  if (d.length === 0) return ''
  if (d.length <= 2) return `(${d}`
  const ddd = d.slice(0, 2)
  const rest = d.slice(2)
  if (rest.length <= 4) return `(${ddd}) ${rest}`
  const split = rest.length === 9 ? 5 : 4 // celular: 5 + 4; fixo ou incompleto: 4 + resto
  return `(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`
}

/** `11987654321` → `(11) 98765-4321`. Valor inválido volta como veio. */
export function formatPhone(digits: string): string {
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(digits)
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : digits
}

/**
 * `requireType`: o celular é novo e as opções "Aula experimental" / "Já sou
 * aluno" estão na tela; uma delas é obrigatória.
 */
export function validateIdentity(input: StudentIdentity, { requireType = false }: { requireType?: boolean } = {}): IdentityValidation {
  const fullName = normalizeName(input.fullName)
  const phone = normalizePhone(input.phone)
  const errors: Partial<Record<IdentityField, string>> = {}

  if (fullName.length < IDENTITY_LIMITS.nameMinLength) errors.fullName = 'Informe seu nome.'
  else if (fullName.length > IDENTITY_LIMITS.nameMaxLength) errors.fullName = 'Nome muito longo.'

  if (!phone) errors.phone = 'Informe seu celular.'
  else if (!isValidPhone(phone)) errors.phone = 'Celular inválido. Use DDD + número.'

  const studentType = requireType ? (input.studentType ?? null) : null
  if (requireType && !studentType) errors.studentType = 'Marque uma opção.'

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { fullName, phone, studentType } }
}

/** `true` se os dados informados são os mesmos já guardados (evita gravar à toa). */
export function isSameIdentity(a: StudentIdentity, b: StudentIdentity): boolean {
  return a.fullName === b.fullName && a.phone === b.phone
}
