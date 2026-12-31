import {
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  CircleCheck,
  CircleDashed,
  CircleDotDashed,
  Clock,
  ListFilter,
  Search,
  SignalHigh,
  UserCircle,
  X,
} from 'lucide-react'

export type FilterType = 'Status' | 'Client' | 'Readiness'
export type FilterOperator = 'is' | 'is not' | 'is any of'

export type ProjectFilter = {
  id: string
  type: FilterType
  operator: FilterOperator
  value: string[]
}

export const STATUS_VALUES = [
  'Changes requested',
  'Pending approval',
  'Ready for review',
  'Approved',
  'Draft',
] as const

export const READINESS_VALUES = [
  '90%+ Ready',
  '50–89% In progress',
  'Under 50% Early',
] as const

function FilterIcon({ type, val }: { type: FilterType; val?: string }) {
  if (val) {
    if (val === 'Approved')
      return <CircleCheck className="size-3.5" />
    if (val === 'Pending approval')
      return <Clock className="size-3.5" />
    if (val === 'Ready for review')
      return <CircleDotDashed className="size-3.5" />
    if (val === 'Draft')
      return <CircleDashed className="size-3.5" />
    if (type === 'Client') return <UserCircle className="size-3.5" />
    if (type === 'Readiness') return <SignalHigh className="size-3.5" />
  }
  switch (type) {
    case 'Status':
      return <CircleDashed className="size-3.5" />
    case 'Client':
      return <UserCircle className="size-3.5" />
    case 'Readiness':
      return <SignalHigh className="size-3.5" />
  }
}

function useOutsideClose(
  ref: React.RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
) {
  useLayoutEffect(() => {
    if (!open) return
    // Keep menus inside the viewport even after adding a long client filter.
    const align = () => {
      const trigger = ref.current
      const menu = trigger?.querySelector<HTMLElement>('.card')
      if (!trigger || !menu) return
      const { left: x, top, bottom } = trigger.getBoundingClientRect()
      const right = document.documentElement.clientWidth - 16 - menu.offsetWidth
      menu.style.left = Math.min(0, right - x) + 'px'
      const above = top - (innerWidth > 560 ? 96 : 16)
      const below = innerHeight - bottom - 16
      const upward = below < 320 && above > below
      menu.dataset.side = upward ? 'above' : 'below'
      menu.style.maxHeight = Math.max(144, upward ? above : below) + 'px'
    }
    align()
    window.addEventListener('resize', align)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('resize', align)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [open, close, ref])
}

function OperatorChip({
  operator,
  valuesCount,
  onChange,
}: {
  operator: FilterOperator
  valuesCount: number
  onChange: (op: FilterOperator) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useOutsideClose(ref, open, () => setOpen(false))
  const ops: FilterOperator[] =
    valuesCount > 1 ? ['is any of', 'is not'] : ['is', 'is not']

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="px-2 py-1 text-xs font-medium transition hover:opacity-80"
        style={{ background: 'var(--cb-well, #eef0f7)' }}
      >
        {operator}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            className="card absolute left-0 top-full z-50 mt-2 min-w-[110px] p-1"
            style={{ borderRadius: 16, padding: 8 }}
          >
            {ops.map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => {
                  onChange(op)
                  setOpen(false)
                }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-xs hover:bg-black/5"
              >
                <span>{op}</span>
                {operator === op && <Check className="size-3" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function ValueChip({
  type,
  values,
  options,
  onChange,
}: {
  type: FilterType
  values: string[]
  options: string[]
  onChange: (next: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useOutsideClose(ref, open, () => {
    setOpen(false)
    setQuery('')
  })

  const filtered = options.filter((o) =>
    o.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-2 py-1 text-xs font-medium transition hover:opacity-80"
        style={{ background: 'var(--cb-well, #eef0f7)' }}
      >
        <FilterIcon type={type} val={values[0]} />
        <span>
          {values.length === 1 ? values[0] : `${values.length} selected`}
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="card absolute left-0 top-full z-50 mt-2 w-[210px] p-2"
            style={{ borderRadius: 16, padding: 8 }}
          >
            <div className="mb-2 flex items-center gap-2 border-b border-black/10 px-2 pb-2">
              <Search className="size-3.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={type + " values"}
                placeholder={type + '…'}
                className="w-full bg-transparent text-xs outline-none"
                style={{ border: 'none', padding: 0, margin: 0 }}
                autoFocus
              />
            </div>
            <div className="max-h-48 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="px-2 py-2 text-xs">No results found.</p>
              ) : (
                filtered.map((opt) => {
                  const checked = values.includes(opt)
                  return (
                    <button
                      key={opt}
                      aria-pressed={checked}
                      type="button"
                      onClick={() => {
                        const next = checked
                          ? values.filter((v) => v !== opt)
                          : [...values, opt]
                        onChange(next)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs hover:bg-black/5"
                    >
                      <span
                        className="grid size-6 shrink-0 place-items-center rounded border border-current/30"
                        style={{
                          background: checked ? 'var(--cb-pill, #14202a)' : 'transparent',
                          color: checked ? 'var(--cb-on-pill)' : 'inherit',
                        }}
                      >
                        {checked && <Check />}
                      </span>
                      <FilterIcon type={type} val={opt} />
                      <span className="truncate">{opt}</span>
                    </button>
                  )
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function ProjectFilters({
  filters,
  setFilters,
  clients,
  extra,
}: {
  filters: ProjectFilter[]
  setFilters: Dispatch<SetStateAction<ProjectFilter[]>>
  clients: string[]
  extra?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [selectedType, setSelectedType] = useState<FilterType | null>(null)
  const [query, setQuery] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  useOutsideClose(menuRef, open, () => {
    setOpen(false)
    setSelectedType(null)
    setQuery('')
  })

  const optionsByType: Record<FilterType, string[]> = {
    Status: [...STATUS_VALUES],
    Client: clients.length ? clients : ['Unassigned client'],
    Readiness: [...READINESS_VALUES],
  }

  const activeFilters = filters.filter((f) => f.value.length > 0)
  const menuTypes: FilterType[] = ['Status', 'Client', 'Readiness']
  const listItems = selectedType
    ? optionsByType[selectedType].filter((o) =>
        o.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : menuTypes.filter((t) =>
        t.toLowerCase().includes(query.trim().toLowerCase()),
      )

  return (
    <div className="flex flex-wrap items-center gap-2">
      {extra}
      <AnimatePresence mode="popLayout">
        {activeFilters.map((filter) => (
          <motion.div
            key={filter.id}
            layout
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ duration: 0.15 }}
            className="flex items-center gap-2 overflow-visible rounded-lg text-xs filter-group"
          >
            <div
              className="flex items-center gap-2 rounded-l-lg px-2 py-1 font-medium"
              style={{ background: 'var(--cb-well, #eef0f7)' }}
            >
              <FilterIcon type={filter.type} />
              <span>{filter.type}</span>
            </div>
            <OperatorChip
              operator={filter.operator}
              valuesCount={filter.value.length}
              onChange={(operator) =>
                setFilters((prev) =>
                  prev.map((f) =>
                    f.id === filter.id ? { ...f, operator } : f,
                  ),
                )
              }
            />
            <ValueChip
              type={filter.type}
              values={filter.value}
              options={optionsByType[filter.type]}
              onChange={(value) =>
                setFilters((prev) =>
                  value.length === 0
                    ? prev.filter((f) => f.id !== filter.id)
                    : prev.map((f) =>
                        f.id === filter.id
                          ? {
                              ...f,
                              value,
                              operator:
                                value.length > 1 && f.operator === 'is'
                                  ? 'is any of'
                                  : value.length === 1 &&
                                      f.operator === 'is any of'
                                    ? 'is'
                                    : f.operator,
                            }
                          : f,
                      ),
                )
              }
            />
            <button
              type="button"
              aria-label={`Remove ${filter.type} filter`}
              onClick={() =>
                setFilters((prev) => prev.filter((f) => f.id !== filter.id))
              }
              className="rounded-r-lg px-2 py-1 transition hover:opacity-75"
              style={{ background: 'var(--cb-well, #eef0f7)' }}
            >
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>

      {activeFilters.length > 0 && (
        <button
          type="button"
          className="secondary"
          onClick={() => setFilters([])}
        >
          Clear
        </button>
      )}

      <div ref={menuRef} className="relative">
        <button
          type="button"
          className="secondary flex items-center gap-2"
          aria-expanded={open}
          onClick={() => {
            setOpen((o) => !o)
            setSelectedType(null)
            setQuery('')
          }}
        >
          <ListFilter className="size-3.5" />
          <span>{activeFilters.length ? 'Add filter' : 'Filter'}</span>
        </button>
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.14 }}
              className="card absolute left-0 top-full z-50 mt-2 w-[220px] p-2"
              style={{ borderRadius: 16, padding: 8 }}
            >
              <div className="mb-2 flex items-center gap-2 border-b border-black/10 px-2 pb-2">
                <Search className="size-3.5" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search filter options"
                  placeholder={selectedType ? selectedType + '…' : 'Filter…'}
                  className="w-full bg-transparent text-xs outline-none"
                  style={{ border: 'none', padding: 0, margin: 0 }}
                  autoFocus
                />
              </div>
              <div className="max-h-52 overflow-y-auto">
                {listItems.length === 0 ? (
                  <p className="px-2 py-2 text-xs">
                    No results found.
                  </p>
                ) : selectedType ? (
                  listItems.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setFilters((prev) => [
                          ...prev,
                          {
                            id:
                              crypto.randomUUID?.() ||
                              String(Date.now() + Math.random()),
                            type: selectedType,
                            operator: 'is',
                            value: [val],
                          },
                        ])
                        setOpen(false)
                        setSelectedType(null)
                        setQuery('')
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs hover:bg-black/5"
                    >
                      <FilterIcon type={selectedType} val={val} />
                      <span className="truncate">{val}</span>
                    </button>
                  ))
                ) : (
                  (listItems as FilterType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setSelectedType(t)
                        setQuery('')
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs hover:bg-black/5"
                    >
                      <FilterIcon type={t} />
                      <span>{t}</span>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
