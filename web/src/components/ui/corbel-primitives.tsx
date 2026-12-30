import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from 'motion/react'
import { Moon, Sun } from 'lucide-react'

export type CorbelPalette = 'mono' | 'pastel' | 'ocean' | 'sage'
export type CorbelTheme = 'light' | 'dark'

const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1]
const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1]

export const CORBEL_STYLE = `
.cb{
  --cb-bg:#e6ecef;--cb-mesh-a:#bcd9f2;--cb-mesh-b:#bfe6d6;--cb-mesh-c:#f6cfc7;
  --cb-glass:rgba(255,255,255,.56);--cb-glass-2:rgba(255,255,255,.72);--cb-glass-3:rgba(255,255,255,.9);--cb-rim:rgba(255,255,255,.85);
  --cb-surface:#fbfcfd;--cb-well:rgba(20,32,42,.06);--cb-line:rgba(20,32,42,.09);--cb-line-2:rgba(20,32,42,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.7) inset,0 24px 48px -30px rgba(28,60,82,.28);
  --cb-text:#14202a;--cb-muted:#4c5a65;--cb-faint:#5f6d78;
  --cb-primary:#2a6f9a;--cb-primary-2:#8ec3ea;--cb-primary-ink:#1d5578;--cb-primary-soft:#d6e8f5;
  --cb-pill:#14202a;--cb-on-pill:#f3f7f8;
  --cb-sky:#a9d2f1;--cb-mint:#a7e1ca;--cb-coral:#f6b4a3;--cb-lemon:#f1e08f;
  --cb-ocean:#1f4d6a;--cb-c1:#2a6f9a;--cb-c2:#8ec3ea;--cb-c4:#df7659;
  color:var(--cb-text);background:var(--cb-bg);
}
.cb[data-theme="dark"]{
  --cb-bg:#0c1216;--cb-mesh-a:rgba(70,140,200,.30);--cb-mesh-b:rgba(46,160,128,.22);--cb-mesh-c:rgba(230,120,95,.14);
  --cb-glass:rgba(255,255,255,.06);--cb-glass-2:rgba(255,255,255,.09);--cb-glass-3:#1d272e;--cb-rim:rgba(255,255,255,.09);
  --cb-surface:#172129;--cb-well:rgba(255,255,255,.07);--cb-line:rgba(255,255,255,.09);--cb-line-2:rgba(255,255,255,.17);
  --cb-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 24px 48px -30px rgba(0,0,0,.7);
  --cb-text:#e8eef1;--cb-muted:#a7b3bb;--cb-faint:#8d9aa3;
  --cb-primary:#79b6e3;--cb-primary-2:#a9d2f1;--cb-primary-ink:#a9d2f1;--cb-primary-soft:rgba(121,182,227,.15);
  --cb-pill:#e8eef1;--cb-on-pill:#0f171c;--cb-ocean:#24597a;
  --cb-c1:#79b6e3;--cb-c2:#b8daf3;--cb-c4:#f09a82;
  color-scheme:dark;
}
.cb[data-palette="mono"]{
  --cb-bg:#efefed;--cb-mesh-a:#e1e1de;--cb-mesh-b:#f9f9f7;--cb-mesh-c:#e6e6e3;
  --cb-glass:rgba(255,255,255,.68);--cb-glass-2:rgba(255,255,255,.82);--cb-glass-3:rgba(255,255,255,.95);
  --cb-primary:#121212;--cb-primary-2:#a3a39e;--cb-primary-ink:#121212;--cb-primary-soft:#e4e4e1;
  --cb-pill:#121212;--cb-on-pill:#f6f6f4;
  --cb-sky:#121212;--cb-mint:#ffffff;--cb-lemon:#e2e2de;--cb-coral:#d2d2cd;
  --cb-ocean:#121212;--cb-c1:#121212;--cb-c2:#b4b4af;--cb-c4:#8e8e89;
}
.cb[data-palette="mono"][data-theme="dark"]{
  --cb-bg:#0b0b0b;--cb-mesh-a:rgba(255,255,255,.05);--cb-mesh-b:rgba(255,255,255,.025);--cb-mesh-c:rgba(255,255,255,.035);
  --cb-primary:#ededeb;--cb-primary-2:#6c6c68;--cb-primary-ink:#ffffff;
  --cb-pill:#ededeb;--cb-on-pill:#111111;
  --cb-sky:#f0f0ee;--cb-mint:#d6d6d2;--cb-lemon:#c2c2bd;--cb-coral:#ababa6;
  --cb-ocean:#222222;--cb-c1:#ededeb;--cb-c2:#6c6c68;--cb-c4:#8e8e8a;
}
.cb[data-palette="ocean"]{
  --cb-bg:#e4ebf0;--cb-mesh-a:#b4d3ef;--cb-mesh-b:#b6e2e6;--cb-mesh-c:#cfe0f3;
  --cb-sky:#9fcbef;--cb-mint:#9fdce0;--cb-lemon:#cfe3f5;--cb-coral:#8fc6d6;--cb-ocean:#173f5f;
}
.cb[data-palette="ocean"][data-theme="dark"]{
  --cb-bg:#0a1118;--cb-mesh-a:rgba(60,130,200,.34);--cb-mesh-b:rgba(40,160,170,.24);--cb-mesh-c:rgba(90,140,210,.16);--cb-ocean:#1e4c70;
}
.cb[data-palette="sage"]{
  --cb-bg:#e9ebe4;--cb-mesh-a:#cfe3c8;--cb-mesh-b:#e6e2c6;--cb-mesh-c:#c9e2d6;
  --cb-primary:#2f6b4f;--cb-primary-2:#9ccdb2;--cb-primary-ink:#245640;--cb-primary-soft:#dcede3;
  --cb-sky:#bfe0c4;--cb-mint:#a9dcc6;--cb-lemon:#ece2a8;--cb-coral:#e9c9a7;--cb-ocean:#234a3a;
  --cb-c1:#2f6b4f;--cb-c2:#9ccdb2;--cb-c4:#d0864f;
}
.cb[data-palette="sage"][data-theme="dark"]{
  --cb-bg:#0c120f;--cb-mesh-a:rgba(80,160,110,.28);--cb-mesh-b:rgba(200,180,90,.14);--cb-mesh-c:rgba(60,150,130,.2);
  --cb-primary:#8fd1ad;--cb-primary-2:#b9e3c8;--cb-primary-ink:#b9e3c8;--cb-ocean:#2a5845;
  --cb-c1:#8fd1ad;--cb-c2:#c9e8d3;--cb-c4:#f0a576;
}
.cb-mesh i{position:fixed;border-radius:50%;filter:blur(64px);opacity:.9;pointer-events:none}
.cb-mesh i:nth-child(1){width:60vmax;height:60vmax;left:-18vmax;top:-22vmax;background:radial-gradient(closest-side,var(--cb-mesh-a),transparent)}
.cb-mesh i:nth-child(2){width:66vmax;height:66vmax;right:-22vmax;bottom:-26vmax;background:radial-gradient(closest-side,var(--cb-mesh-b),transparent)}
.cb-mesh i:nth-child(3){width:44vmax;height:44vmax;right:8vmax;top:-14vmax;background:radial-gradient(closest-side,var(--cb-mesh-c),transparent)}
.cb .card,.cb .cb-pane{background:var(--cb-glass);backdrop-filter:blur(14px);border-color:var(--cb-rim);box-shadow:var(--cb-shadow);border-radius:22px}
.cb .cb-tile{--cb-text:#14202a;--cb-muted:rgba(20,32,42,.74);--cb-line-2:rgba(20,32,42,.18);color:var(--cb-text);border-radius:22px;padding:18px 20px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.45)}
.cb .cb-sky{background:var(--cb-sky)}.cb .cb-mint{background:var(--cb-mint)}.cb .cb-lemon{background:var(--cb-lemon)}.cb .cb-coral{background:var(--cb-coral)}
.cb[data-palette="mono"]:not([data-theme="dark"]) .cb-sky{--cb-text:#f3f7f8;--cb-muted:rgba(243,247,248,.78);color:var(--cb-text)}
.cb[data-theme="dark"] .card,.cb[data-theme="dark"] .decision,.cb[data-theme="dark"] .qrow{color:var(--cb-text)}
.cb[data-theme="dark"] input,.cb[data-theme="dark"] textarea,.cb[data-theme="dark"] select{background:var(--cb-glass-2);color:var(--cb-text);border-color:var(--cb-line-2)}
.cb[data-theme="dark"] .secondary{background:var(--cb-glass-2);color:var(--cb-text);border-color:var(--cb-line-2)}
.cb[data-theme="dark"] .source pre{background:rgba(255,255,255,.04);color:var(--cb-text)}
`

export function AnimatedCount({
  value,
  format = (n: number) => String(Math.round(n)),
}: {
  value: number
  format?: (n: number) => string
}) {
  const reduce = useReducedMotion()
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => format(v))
  useEffect(() => {
    if (reduce) {
      mv.set(value)
      return
    }
    const c = animate(mv, value, { duration: 0.9, ease: EXPO })
    return () => c.stop()
  }, [value, reduce, mv])
  return <motion.span>{text}</motion.span>
}

export function KpiTile({
  tone,
  label,
  value,
  sub,
  icon,
}: {
  tone: 'sky' | 'mint' | 'lemon' | 'coral'
  label: string
  value: number
  sub?: string
  icon?: ReactNode
}) {
  return (
    <motion.div
      className={`cb-tile cb-${tone} flex flex-col justify-between gap-2`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EXPO }}
      whileHover={{ y: -2 }}
    >
      <div className="between" style={{ opacity: 0.85 }}>
        <span className="small" style={{ color: 'inherit', fontWeight: 600 }}>
          {label}
        </span>
        {icon}
      </div>
      <b style={{ fontSize: 28, lineHeight: 1.1, letterSpacing: '-0.03em' }}>
        <AnimatedCount value={value} />
      </b>
      {sub && (
        <span className="small" style={{ color: 'inherit', opacity: 0.78 }}>
          {sub}
        </span>
      )}
    </motion.div>
  )
}

const TICKS = 31
const GAUGE_ARC = 'M30 125 A90 90 0 0 1 210 125'
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI
  const r1 = 104
  const r2 = i % 5 === 0 ? 113 : 109
  return {
    x1: 120 + r1 * Math.cos(a),
    y1: 125 - r1 * Math.sin(a),
    x2: 120 + r2 * Math.cos(a),
    y2: 125 - r2 * Math.sin(a),
  }
})

export function ReadinessGauge({ score }: { score: number }) {
  const id = useId().replace(/:/g, '')
  const reduce = useReducedMotion()
  const v = useMotionValue(0)
  const first = useRef(true)
  useEffect(() => {
    if (reduce) {
      v.set(score)
      return
    }
    const c = animate(v, score, {
      duration: 1.1,
      delay: first.current ? 0.15 : 0,
      ease: IN_OUT,
    })
    first.current = false
    return () => c.stop()
  }, [score, reduce, v])
  const len = useTransform(v, (x) => x / 100)
  const kx = useTransform(
    v,
    (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI),
  )
  const ky = useTransform(
    v,
    (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI),
  )
  const txt = useTransform(v, (x) => `${Math.round(x)}%`)
  const [lit, setLit] = useState(-1)
  useMotionValueEvent(v, 'change', (x) => {
    const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1
    setLit((p) => (p === n ? p : n))
  })
  return (
    <div style={{ position: 'relative', maxWidth: 230, margin: '8px auto 10px' }}>
      <svg
        viewBox="0 0 240 136"
        style={{ display: 'block', width: '100%', height: 'auto', overflow: 'visible' }}
        role="img"
        aria-label={`Readiness score ${score}%`}
      >
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: 'var(--cb-c2)' }} />
            <stop offset=".55" style={{ stopColor: 'var(--cb-c1)' }} />
            <stop offset="1" style={{ stopColor: 'var(--cb-c4)' }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="var(--cb-primary)"
              strokeWidth={2}
              strokeLinecap="round"
              style={{ opacity: i <= lit ? 0.85 : 0.14, transition: 'opacity .2s' }}
            />
          ))}
        </g>
        <path
          d={GAUGE_ARC}
          fill="none"
          stroke="var(--cb-well)"
          strokeWidth={16}
          strokeLinecap="round"
        />
        <motion.path
          d={GAUGE_ARC}
          fill="none"
          stroke={`url(#${id}g)`}
          strokeWidth={16}
          strokeLinecap="round"
          style={{ pathLength: len }}
        />
        <motion.circle
          r={9}
          cx={kx}
          cy={ky}
          fill="var(--cb-surface)"
          stroke="var(--cb-primary)"
          strokeWidth={3}
        />
        <motion.circle r={3.5} cx={kx} cy={ky} fill="var(--cb-primary)" />
      </svg>
      <div
        style={{
          position: 'absolute',
          insetInline: 0,
          bottom: 0,
          textAlign: 'center',
        }}
      >
        <motion.b style={{ fontSize: 28, lineHeight: 1, letterSpacing: '-0.03em' }}>
          {txt}
        </motion.b>
        <div className="small">Readiness</div>
      </div>
    </div>
  )
}

const PALETTES: { id: CorbelPalette; label: string; dot: string }[] = [
  { id: 'pastel', label: 'Pastel', dot: '#a9d2f1' },
  { id: 'mono', label: 'Mono', dot: '#121212' },
  { id: 'ocean', label: 'Ocean', dot: '#173f5f' },
  { id: 'sage', label: 'Sage', dot: '#2f6b4f' },
]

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
    <div className="flex items-center gap-1.5" role="group" aria-label="Appearance">
      <div className="hidden sm:flex items-center gap-1.5">
        {PALETTES.map((p) => (
          <button
            key={p.id}
            type="button"
            title={p.label + ' palette'}
            aria-label={p.label + ' palette'}
            aria-pressed={palette === p.id}
            onClick={() => onPalette(p.id)}
            style={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              background: p.dot,
              border:
                palette === p.id
                  ? '2px solid var(--cb-text)'
                  : '1px solid var(--cb-line-2)',
              padding: 0,
            }}
          />
        ))}
      </div>
      <button
        type="button"
        className="headbtn"
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}
      >
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
      </button>
    </div>
  )
}
