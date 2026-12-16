import { useTheme } from '@/context/ThemeContext'

interface BrandLogoProps {
  className?: string
  /** Use the horizontal lockup instead of the standalone symbol. */
  horizontal?: boolean
}

/** Final CampusSwap logo, choosing the correct variant for the active theme. */
export function BrandLogo({ className = '', horizontal = false }: BrandLogoProps) {
  const { resolvedTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  const src = horizontal
    ? `/logo/campusswap-horizontal-${dark ? 'dark' : 'light'}.svg`
    : dark
      ? '/logo/campusswap-mono-white.svg'
      : '/logo/campusswap-symbol.svg'

  return (
    <img
      src={src}
      alt="CampusSwap"
      aria-hidden="true"
      draggable={false}
      className={`block shrink-0 select-none ${className}`}
    />
  )
}
