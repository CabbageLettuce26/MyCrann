import type { ReactNode } from 'react'

export const LIMITS = ['1', '2', '3', '4', '5', '6', '8', '10', 'All']

/** Enough for any real tree. */
const ALL = 60

export const toCount = (limit: string) => (limit === 'All' ? ALL : Number(limit))

/** The box of controls over a chart. */
export function ChartPanel({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="bg-panel/90 border-line flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-2 shadow-sm">
      <h1 className="max-w-64 truncate font-semibold">{name}</h1>
      {children}
    </div>
  )
}

export function Choice({ label, value, options, onValue }: {
  label: string
  value: string
  options: string[] | [value: string, name: string][]
  onValue: (value: string) => void
}) {
  return (
    <label className="text-muted flex items-center gap-1.5 text-xs">
      {label}
      <select
        className="border-line bg-page text-ink h-7 max-w-56 rounded-md border px-1.5"
        value={value}
        onChange={(e) => onValue(e.target.value)}
      >
        {options.map((option) => {
          const [key, name] = Array.isArray(option) ? option : [option, option]
          return (
            <option key={key} value={key}>
              {name}
            </option>
          )
        })}
      </select>
    </label>
  )
}
