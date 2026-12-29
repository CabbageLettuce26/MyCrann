import { memo, type Ref } from 'react'
import type { Report } from '../../core/reports'
import type { Size } from '../../core/print/plan'
import { escapeXml } from '../../core/print/sheet'

/** Always dark on white, on screen as on paper. */
const CSS = `
.report { color: #23211d; background: #fff; font: 10pt/1.45 'Segoe UI', system-ui, sans-serif; overflow-wrap: anywhere }
.report h1 { font-size: 20pt; font-weight: 600; line-height: 1.2; margin: 0 }
.report .about { color: #6a665d; margin: 1mm 0 7mm }
.report h2 { font-size: 12.5pt; font-weight: 600; color: #1f6b4f; margin: 6mm 0 2mm; break-after: avoid }
.report p { margin: 0 0 1.5mm; white-space: pre-line }
.report table { width: 100%; border-collapse: collapse; margin-bottom: 2mm }
.report thead { display: table-header-group }
.report th { text-align: left; color: #6a665d; font-weight: 600; font-size: 8.5pt }
.report th, .report td { padding: 1.2mm 3mm 1.2mm 0; border-bottom: 0.2mm solid #dfdcd5; vertical-align: top; white-space: pre-line }
.report tr { break-inside: avoid }
.report .person { display: flex; gap: 3mm; margin-bottom: 2mm; break-inside: avoid }
.report .person > span { color: #6a665d; min-width: 9mm; font-variant-numeric: tabular-nums }
.report .person b { font-weight: 600 }
.report .person small { display: block; font-size: 9pt }
`

/** Beyond this the indent would leave no room for the text. */
const MAX_INDENT = 12

export const ReportPaper = memo(function ReportPaper({ report, ref }: { report: Report; ref?: Ref<HTMLElement> }) {
  return (
    <>
      <style>{CSS}</style>
      <article ref={ref} className="report" aria-label={report.title}>
        <h1>{report.title}</h1>
        <p className="about">{report.subtitle}</p>
        {report.blocks.map((block, i) => {
          if (block.type === 'heading') return <h2 key={i}>{block.text}</h2>
          if (block.type === 'text') return <p key={i}>{block.text}</p>
          if (block.type === 'person') {
            return (
              <div key={i} className="person" style={{ marginLeft: `${Math.min(block.indent, MAX_INDENT) * 5}mm` }}>
                <span>{block.number}</span>
                <div>
                  <b>{block.name}</b>
                  {block.lines.map((line, j) => (
                    <small key={j}>{line}</small>
                  ))}
                </div>
              </div>
            )
          }
          return (
            <table key={i}>
              {block.head.some(Boolean) && (
                <thead>
                  <tr>
                    {block.head.map((cell, j) => (
                      <th key={j}>{cell}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {block.rows.map((row, j) => (
                  <tr key={j}>
                    {row.map((cell, k) => (
                      <td key={k}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        })}
      </article>
    </>
  )
})

/** The report as a page to print, with a number at the foot of every sheet. */
export function reportHtml(element: HTMLElement, name: string, paper: Size, date: string): string {
  const small = "font: 8pt 'Segoe UI', sans-serif; color: #6a665d"
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeXml(name)}</title><style>
@page { size: ${paper.width}mm ${paper.height}mm; margin: 16mm 16mm 18mm;
  @bottom-left { content: "${date.replace(/["\\]/g, '')}"; ${small} }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); ${small} } }
body { margin: 0 }
${CSS}</style></head><body>${element.outerHTML}</body></html>`
}
