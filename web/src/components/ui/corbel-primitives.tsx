import { Check, Moon, Palette, Sun } from 'lucide-react'
import type { ReactNode } from 'react'

const palettes = { forest: 'Forest Gold', pastel: 'Pastel', mono: 'Mono', ocean: 'Ocean', sage: 'Sage' }
export type CorbelPalette = keyof typeof palettes
export type CorbelTheme = 'light' | 'dark'

export function KpiTile({ label, value, icon }: { label: string; value: number; icon: ReactNode }) {
  return (
    <div className="cb-tile">
      <dt>
        {icon}
        {label}
      </dt>
      <dd>{value}</dd>
    </div>
  )
}

export function PaletteBar({
  palette,
  theme,
  onPalette,
  onTheme,
}: {
  palette: CorbelPalette
  theme: CorbelTheme
  onPalette: (p: CorbelPalette) => void
  onTheme: (t: CorbelTheme) => void
}) {
  return (
    <div className="appearance" role="group" aria-label="Appearance">
      <button
        type="button"
        className="headbtn"
        popoverTarget="palette-options"
        aria-label="Colour palette"
        title={palettes[palette] + ' palette'}
      >
        <Palette />
      </button>
      <div id="palette-options" popover="auto" className="palette-options">
        <h2>Colour palette</h2>
        {Object.entries(palettes).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={palette === id}
            onClick={(event) => {
              onPalette(id as CorbelPalette)
              event.currentTarget.parentElement?.hidePopover()
            }}
          >
            {label}
            {palette === id && <Check />}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="headbtn"
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}
      >
        {theme === 'dark' ? <Sun /> : <Moon />}
      </button>
    </div>
  )
}
