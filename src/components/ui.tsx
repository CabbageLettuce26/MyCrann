import { X } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes
} from 'react'
import { normaliseDate, parseDate } from '../core/dates/dates'

const BUTTONS = {
  primary: 'bg-accent text-accent-ink hover:opacity-90 px-3.5',
  plain: 'border border-line bg-panel hover:bg-hover px-3',
  quiet: 'text-muted hover:bg-hover hover:text-ink px-2',
  danger: 'text-danger hover:bg-hover px-3'
}

export function Button({
  look = 'plain',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof BUTTONS }) {
  return (
    <button
      type="button"
      className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:pointer-events-none disabled:opacity-35 ${BUTTONS[look]} ${className}`}
      {...props}
    />
  )
}

export function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-panel rounded-2xl p-5 shadow-sm" aria-label={title}>
      <header className="mb-3 flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  )
}

const BOX = 'w-full min-w-0 rounded-lg border border-line bg-page px-3 outline-none transition focus:border-accent'

function Field({ label, id, hint, className = '', children }: {
  label: string
  id: string
  hint?: string | false
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="text-muted mb-1 block text-xs font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-danger mt-1 text-xs">{hint}</p>}
    </div>
  )
}

type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  label: string
  value: string
  onValue: (value: string) => void
  hint?: string | false
}

export function TextField({ label, value, onValue, hint, className, ...props }: TextProps) {
  const id = useId()
  return (
    <Field label={label} id={id} hint={hint} className={className}>
      <input id={id} className={`${BOX} h-9`} value={value} onChange={(e) => onValue(e.target.value)} {...props} />
    </Field>
  )
}

/** Tidies recognised dates when you leave the box, and keeps anything else as typed. */
export function DateField({ value, onValue, ...props }: Omit<TextProps, 'hint'>) {
  const unknown = value.trim() !== '' && !parseDate(value)
  return (
    <TextField
      placeholder="12 MAY 1895, ABT 1890, BEF 1920"
      {...props}
      value={value}
      onValue={onValue}
      onBlur={() => onValue(normaliseDate(value))}
      hint={
        unknown &&
        'Not a date the app can read. It will be kept as typed, but not used for sorting. Try 1899, AFT 1905 or BET 1880 AND 1885.'
      }
    />
  )
}

export function TextArea({ label, value, onValue, ...props }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  label: string
  value: string
  onValue: (value: string) => void
}) {
  const id = useId()
  return (
    <Field label={label} id={id}>
      <textarea id={id} rows={3} className={`${BOX} resize-y py-2`} value={value} onChange={(e) => onValue(e.target.value)} {...props} />
    </Field>
  )
}

export function Select<T extends string>({ label, value, onValue, options, className }: {
  label: string
  value: T
  onValue: (value: T) => void
  options: Record<T, string> | [T, string][]
  className?: string
}) {
  const id = useId()
  const list = Array.isArray(options) ? options : (Object.entries(options) as [T, string][])
  return (
    <Field label={label} id={id} className={className}>
      <select id={id} className={`${BOX} h-9`} value={value} onChange={(e) => onValue(e.target.value as T)}>
        {list.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </Field>
  )
}

/** A form in a pop-up. onSave returns false to stay open. */
export function FormDialog({ title, saveLabel = 'Save', wide, extra, onSave, onClose, children }: {
  title: string
  saveLabel?: string
  wide?: boolean
  /** Shown bottom left, e.g. a Delete button. */
  extra?: ReactNode
  onSave: () => boolean | void
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Dialog title={title} size={wide ? 'wide' : 'normal'} onClose={onClose}>
      <form
        className="flex min-h-0 flex-col"
        onSubmit={(event) => {
          event.preventDefault()
          if (onSave() !== false) onClose()
        }}
      >
        <div className="flex flex-col gap-4 overflow-y-auto px-6 pb-5">{children}</div>
        <footer className="border-line flex items-center gap-2 border-t px-6 py-4">
          <div className="mr-auto">{extra}</div>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look="primary">
            {saveLabel}
          </Button>
        </footer>
      </form>
    </Dialog>
  )
}

const DIALOG_SIZES = { normal: 'max-h-[88vh] max-w-xl', wide: 'max-h-[88vh] max-w-3xl', full: 'h-[92vh] max-h-none max-w-[94vw]' }

export function Dialog({ title, size = 'normal', onClose, children }: {
  title: string
  size?: keyof typeof DIALOG_SIZES
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className={`bg-panel w-full flex-col overflow-hidden rounded-2xl shadow-2xl open:flex ${DIALOG_SIZES[size]}`}
    >
      <header className="flex items-center justify-between py-4 pr-4 pl-6">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Button look="quiet" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </Button>
      </header>
      {children}
    </dialog>
  )
}
