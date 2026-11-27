/**
 * Identificação do aluno, sem login.
 *
 * O aluno abre a agenda sem se identificar. Na primeira reserva, informa nome
 * e celular, que ficam guardados no aparelho para as próximas.
 * As mesmas regras são conferidas no banco (`save_my_identity`).
 */

/** Dados que o aluno informa na primeira reserva. `phone` só com dígitos (DDD + número). */
export interface StudentIdentity {
  fullName: string
  phone: string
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

/** `11987654321` → `(11) 98765-4321`. Valor inválido volta como veio. */
export function formatPhone(digits: string): string {
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(digits)
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : digits
}

export function validateIdentity(input: StudentIdentity): IdentityValidation {
  const fullName = normalizeName(input.fullName)
  const phone = normalizePhone(input.phone)
  const errors: Partial<Record<IdentityField, string>> = {}

  if (fullName.length < IDENTITY_LIMITS.nameMinLength) errors.fullName = 'Informe seu nome.'
  else if (fullName.length > IDENTITY_LIMITS.nameMaxLength) errors.fullName = 'Nome muito longo.'

  if (!phone) errors.phone = 'Informe seu celular.'
  else if (!isValidPhone(phone)) errors.phone = 'Celular inválido. Use DDD + número.'

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { fullName, phone } }
}

/** `true` se os dados informados são os mesmos já guardados (evita gravar à toa). */
export function isSameIdentity(a: StudentIdentity, b: StudentIdentity): boolean {
  return a.fullName === b.fullName && a.phone === b.phone
}
