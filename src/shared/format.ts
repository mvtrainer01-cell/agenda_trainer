/** "Mariana Souza" → "MS" */
export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase()
}

/** Junta com " · " só as partes preenchidas: ("", "Sala 1") → "Sala 1". */
export function joinMeta(...parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => p?.trim() ?? '')
    .filter(Boolean)
    .join(' · ')
}

/** "Mariana Souza" → "Mariana" */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? ''
}
