/** Proporção do arquivo `public/logo.png` (190 × 144). Se trocar a logo, atualize. */
const LOGO_RATIO = 190 / 144

/**
 * Logo da academia (branca, fundo transparente: só funciona sobre fundo escuro).
 * `width`/`height` reservam o espaço antes de a imagem carregar (sem "pulo" no layout).
 */
export function BrandLogo({ height, className }: { height: number; className?: string }) {
  return (
    <img
      src="/logo.png"
      alt="MV Trainer · Método Derrete"
      height={height}
      width={Math.round(height * LOGO_RATIO)}
      className={className}
      decoding="async"
    />
  )
}
