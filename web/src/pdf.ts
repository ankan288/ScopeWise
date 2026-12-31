import { jsPDF } from 'jspdf'
import {
  labels,
  noteText,
  quote,
  openQuestions,
  readinessScore,
  status,
  type Key,
  type Snapshot,
} from './domain'

export function exportBriefPdf(snapshot: Snapshot, title: string) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 44
  const maxWidth = pageWidth - margin * 2
  let y = 52

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage()
      y = 52
    }
  }

  // The built-in Helvetica font cannot encode the rupee sign.
  const printable = (text: string) => text.replace(/₹/g, 'INR ')
  const paragraph = (text: string, height: number) => {
    for (const line of doc.splitTextToSize(printable(text), maxWidth)) {
      ensureSpace(height)
      doc.text(line, margin, y)
      y += height
    }
  }

  const scoreInfo = readinessScore(snapshot.decisions)

  // Header band
  doc.setFillColor(17, 24, 39)
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  const titleLines = doc.splitTextToSize(printable(title), maxWidth)
  const extra = (titleLines.length - 1) * 22
  doc.rect(0, 0, pageWidth, 88 + extra, 'F')
  doc.text(titleLines, margin, 36)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(
    `ScopeWise  |  Version ${snapshot.version}  |  ${status(snapshot)}  |  Readiness: ${scoreInfo.score}%`,
    margin,
    56 + extra,
  )
  doc.text(`Generated ${new Date().toLocaleString()}`, margin, 72 + extra)

  y = 116 + extra
  doc.setTextColor(17, 24, 39)

  const values = (...fields: Key[]) =>
    fields
      .map(
        (f) =>
          snapshot.decisions.find(
            (r) => r.field === f && r.status === 'confirmed',
          )?.value,
      )
      .filter(Boolean)
      .join(' ')

  const addSection = (heading: string, body: string) => {
    ensureSpace(48)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(55, 65, 81)
    doc.text(heading.toUpperCase(), margin, y)
    y += 15
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(11)
    doc.setTextColor(17, 24, 39)
    paragraph(body || 'Awaiting clarification.', 15)
    y += 14
  }

  const latestOrder = snapshot.orders?.at(-1)
  const paymentAdded =
    !!latestOrder &&
    /\b(payment|payments|pay|checkout|deposit|ordering|upi)\b/i.test(
      latestOrder.change,
    ) &&
    !/\b(no|exclude|without)\b/i.test(latestOrder.change)
  const paymentText = paymentAdded
    ? `Updated by Change Order: ${latestOrder.change}`
    : values('commerce')
  const deliveryText = latestOrder
    ? [values('deadline'), `Revised total per Change Order: ${quote(latestOrder)}`]
        .filter(Boolean)
        .join(' ')
    : values('deadline', 'budget')

  if (latestOrder)
    addSection(
      'Change orders (latest terms take precedence)',
      quote(latestOrder),
    )
  addSection('Scope', values('scope', 'pages'))
  addSection('Orders, payments & exclusions', paymentText)
  addSection('Delivery & budget', deliveryText)
  addSection('Inputs & design', values('content', 'style'))
  addSection('Acceptance criteria', values('acceptance'))

  if (snapshot.notes?.length)
    addSection('Reviewed source notes · separate from agreed scope', noteText(snapshot.notes))
  const open = openQuestions(snapshot.decisions)
  if (open.length) {
    addSection(
      'Open questions',
      open
        .map((r, i) => `${i + 1}. [${r.priority.toUpperCase()}] ${r.question}`)
        .join('\n'),
    )
  }

  // Evidence traceability
  const evidenced = snapshot.decisions.filter((d) => d.evidence.length > 0)
  if (evidenced.length) {
    ensureSpace(54)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(55, 65, 81)
    doc.text('EVIDENCE TRACEABILITY', margin, y)
    y += 16
    for (const d of evidenced) {
      const quoteText = d.evidence
        .map((e) => `[${e.source}] "${e.quote}"`)
        .join('  ')
      const line = `${labels[d.field]} (${d.status}): ${quoteText}`
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9.5)
      doc.setTextColor(75, 85, 99)
      paragraph(line, 13)
      y += 6
    }
    y += 8
  }

  // Sign-off footer
  ensureSpace(44)
  doc.setDrawColor(209, 213, 219)
  doc.line(margin, y, pageWidth - margin, y)
  y += 18
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(17, 24, 39)
  if (snapshot.approved) {
    const by = snapshot.approvedBy ? ` by ${snapshot.approvedBy}` : ''
    paragraph(
      `Approval recorded${by} on ${new Date(snapshot.approved).toLocaleString()}.`,
      14,
    )
    if (snapshot.approvalComment) {
      doc.setFont('helvetica', 'normal')
      paragraph(`Client note: ${snapshot.approvalComment}`, 14)
    }
  } else if (snapshot.ready) {
    doc.text(
      `Ready for client review (Version ${snapshot.version}).`,
      margin,
      y,
    )
  } else {
    doc.text(
      `Draft (${snapshot.blockers.length} open blockers). Not yet ready for sign-off.`,
      margin,
      y,
    )
  }

  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  doc.save(`ScopeWise-${slug || 'project'}-v${snapshot.version}.pdf`)
}
