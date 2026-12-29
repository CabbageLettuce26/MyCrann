import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { Tick } from '../components/print/ExportDialog'
import { ReportPaper, reportHtml } from '../components/print/ReportPaper'
import { PersonPicker } from '../components/PersonSearch'
import { Button, Select } from '../components/ui'
import { PAPERS } from '../core/print/plan'
import { hideLiving } from '../core/privacy'
import { REPORTS, makeReport, type ReportType } from '../core/reports'
import { messageOf, useTree } from '../store/tree'
import { focusPerson, useUi } from '../store/ui'
import { NoPeople } from './NoPeople'

const DEFAULTS = { type: 'family' as ReportType, paper: 'A4', hideLiving: true }

export function ReportsView() {
  const tree = useTree((s) => s.history.tree)
  const saved = useTree((s) => s.settings.report) as Partial<typeof DEFAULTS> | undefined
  const setSetting = useTree((s) => s.setSetting)
  const { focusId, show } = useUi()
  const [busy, setBusy] = useState('')
  const paperElement = useRef<HTMLElement>(null)
  const choices = { ...DEFAULTS, ...saved }
  const type = Object.hasOwn(REPORTS, choices.type) ? choices.type : DEFAULTS.type
  const set = (change: Partial<typeof DEFAULTS>) => setSetting('report', { ...choices, ...change })
  const person = focusPerson(tree, focusId)
  const personId = person?.id ?? ''

  const report = useMemo(
    () => makeReport(choices.hideLiving ? hideLiving(tree) : tree, type, personId),
    [tree, choices.hideLiving, type, personId]
  )
  // A list of thousands takes a moment to draw, so the buttons react first.
  const shown = useDeferredValue(report)
  if (!person) return <NoPeople />

  const paper = PAPERS[choices.paper] ?? PAPERS.A4!
  const name = REPORTS[type].about === 'person' ? `${report.title} ${report.subtitle.replace(/, [^,]*$/, '')}` : `${report.title} ${report.subtitle}`
  const html = () => reportHtml(paperElement.current!, name, paper, new Date().toLocaleDateString(undefined, { dateStyle: 'long' }))
  const run = async (message: string, job: () => Promise<string | null | void>) => {
    setBusy(message)
    try {
      const path = await job()
      if (path) useTree.setState({ notice: `Saved to ${path}.`, error: null })
    } catch (error) {
      useTree.setState({ error: messageOf(error) })
    } finally {
      setBusy('')
    }
  }
  const ready = !busy && shown === report

  return (
    <div className="flex h-full">
      <aside className="border-line flex w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r p-5">
        <h1 className="text-2xl font-semibold">Reports</h1>
        <ul aria-label="Reports" className="flex flex-col gap-1">
          {(Object.keys(REPORTS) as ReportType[]).map((key) => (
            <li key={key}>
              <button
                type="button"
                aria-current={key === type || undefined}
                onClick={() => set({ type: key })}
                className="hover:bg-hover aria-[current=true]:bg-hover w-full rounded-lg px-3 py-2 text-left transition"
              >
                <span className="block font-medium">{REPORTS[key].name}</span>
                <span className="text-muted block text-xs">{REPORTS[key].summary}</span>
              </button>
            </li>
          ))}
        </ul>
        {REPORTS[type].about === 'person' && <PersonPicker label="Report about" person={person} onPick={(p) => useUi.setState({ focusId: p.id })} />}
        <Select label="Paper" value={choices.paper} onValue={(value) => set({ paper: value })} options={['A4', 'Letter', 'A3', 'Legal'].map((p): [string, string] => [p, p])} />
        <Tick label="Hide living people’s details" checked={choices.hideLiving} onValue={(value) => set({ hideLiving: value })} />
        <div className="flex gap-2">
          <Button look="primary" disabled={!ready} onClick={() => void run('Saving…', () => window.desktop.savePdf(name, html()))}>
            Save PDF
          </Button>
          <Button disabled={!ready} onClick={() => void run('Opening the print window…', () => window.desktop.print(html(), { ...paper, name: choices.paper }).then(() => undefined))}>
            Print
          </Button>
        </div>
        <p role="status" className="text-muted min-h-5">
          {busy}
        </p>
        <div className="border-line border-t pt-4">
          <p className="text-muted mb-2">To print or save a chart, open it and press Export. Backups and GEDCOM files are in Settings.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => show('tree')}>Tree</Button>
            <Button onClick={() => show('charts')}>Charts</Button>
            <Button onClick={() => show('settings')}>Settings</Button>
          </div>
        </div>
      </aside>
      <div className="bg-side min-w-0 flex-1 overflow-auto p-6">
        <div className="mx-auto bg-white shadow-xl" style={{ width: `min(100%, ${paper.width}mm)`, minHeight: `${paper.height}mm`, padding: '16mm' }}>
          <ReportPaper ref={paperElement} report={shown} />
        </div>
      </div>
    </div>
  )
}
