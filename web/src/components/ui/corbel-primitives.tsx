import { Moon, Sun } from 'lucide-react'
import type { ReactNode } from 'react'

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

export function ThemePicker({ theme, onTheme }: {
  theme: CorbelTheme
  onTheme: (value: CorbelTheme) => void
}) {
  return (
    <fieldset className="theme-picker">
      <legend>Appearance</legend>
      <div>
        {(['light', 'dark'] as const).map(value => {
          const Icon = value === 'light' ? Sun : Moon
          return (
            <button
              key={value}
              type="button"
              className={theme === value ? 'primary' : 'secondary'}
              aria-pressed={theme === value}
              onClick={() => onTheme(value)}
            >
              <Icon aria-hidden="true" />
              {value === 'light' ? 'Light' : 'Dark'}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
