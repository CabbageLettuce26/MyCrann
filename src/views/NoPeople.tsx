import { Button } from '../components/ui'
import { useTransfer } from '../store/transfer'
import { useUi } from '../store/ui'

export function NoPeople() {
  const { open, busy } = useTransfer()
  const add = useUi((s) => s.add)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-semibold">Start your family tree</h1>
      <p className="text-muted max-w-sm">Add yourself first. Then add your parents, and work upwards.</p>
      <Button look="primary" onClick={() => add({ kind: 'person' })}>
        Add the first person
      </Button>
      <Button disabled={!!busy} onClick={() => void open()}>
        Open a GEDCOM file or backup
      </Button>
    </div>
  )
}
