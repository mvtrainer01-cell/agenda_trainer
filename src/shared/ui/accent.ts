import type { CSSProperties } from 'react'

/** Define a cor de destaque `--c` usada pelos cards de aula (borda, tag, barra). */
export function accentStyle(color: string): CSSProperties {
  return { '--c': color } as CSSProperties
}
