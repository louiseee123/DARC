import { useCallback, useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  fetchSections, fetchPersonnel, fetchRecords, fetchAssignments, fetchSettings,
} from '../lib/api'
import { todayStr, addDays, formatDate, pct, toCSV, download, STATUS } from '../lib/utils'
import { Spinner, EmptyState, toast, PageHeader } from '../components/ui'
import { Icon } from '../components/icons'

const TYPES = [
  { key: 'daily_overall', label: 'Daily Overall Compliance Report', sub: 'All sections, one date', icon: 'calendar' },
  { key: 'daily_section', label: 'Daily Section Compliance Report', sub: 'Per-personnel detail', icon: 'layers' },
  { key: 'weekly', label: 'Weekly Compliance Report', sub: 'Date range by section', icon: 'history' },
  { key: 'monthly', label: 'Monthly Compliance Summary', sub: 'Month-to-date totals', icon: 'chart' },
  { key: 'personnel', label: 'Individual Personnel History', sub: 'One person, full log', icon: 'user' },
  { key: 'certificate', label: 'Certificate of Compliance', sub: 'For sections at 100%', icon: 'award' },
]

// Official report header lines.
const HEADER_LINES = [
  'Republic of the Philippines',
  'Province of Cebu',
  'City of Toledo',
  'City Disaster Risk Reduction and Management Office',
]

// Load an image file as a base64 data URL (for embedding in PDFs).
async function loadImageDataUrl(src) {
  const res = await fetch(src)
  const blob = await res.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export function Reports({ user }) {
  const [type, setType] = useState('daily_overall')
  const [date, setDate] = useState(todayStr())
  const [from, setFrom] = useState(addDays(todayStr(), -29))
  const [to, setTo] = useState(todayStr())
  const [sections, setSections] = useState([])
  const [sectionId, setSectionId] = useState('')
  const [personnel, setPersonnel] = useState([])
  const [personId, setPersonId] = useState('')
  const [records, setRecords] = useState([])
  const [settings, setSettings] = useState({})
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [secs, assigns, sett] = await Promise.all([
        fetchSections(), fetchAssignments(), fetchSettings(),
      ])
      setSettings(sett)
      let visible = secs.filter((s) => s.status === 'active')
      if (user.role !== 'admin') {
        const mine = assigns.filter((a) => a.evaluator_id === user.id).map((a) => a.section_id)
        visible = visible.filter((s) => mine.includes(s.id))
      }
      setSections(visible)
      if (!sectionId && visible.length) setSectionId(visible[0].id)

      const pers = await fetchPersonnel({ status: 'active' })
      const scoped = user.role === 'admin' ? pers : pers.filter((p) => visible.some((s) => s.id === p.section_id))
      setPersonnel(scoped)
      if (!personId && scoped.length) setPersonId(scoped[0].id)

      const recs = await fetchRecords({ from, to })
      setRecords(recs)
    } catch (e) {
      toast(e.message || 'Failed to load report data.', 'err')
    } finally {
      setLoading(false)
    }
  }, [from, to, user, sectionId, personId])

  useEffect(() => { load() }, [load])

  const report = useMemo(() => {
    const office = settings.office_name || 'City Disaster Risk Reduction and Management Office'
    const generated = new Date().toLocaleString('en-PH')
    const evaluator = user.full_name

    if (type === 'daily_overall') {
      const dayRecs = records.filter((r) => r.reporting_date === date)
      const rows = sections.map((s) => {
        const pers = personnel.filter((p) => p.section_id === s.id)
        const recs = dayRecs.filter((r) => r.section_id === s.id)
        const sub = recs.filter((r) => r.submission_status === 'submitted').length
        const not = recs.filter((r) => r.submission_status === 'not_submitted').length
        const ex = recs.filter((r) => r.submission_status === 'exempt').length
        const req = pers.length - ex
        const rate = req > 0 ? (sub / req) * 100 : 0
        const names = recs
          .filter((r) => r.submission_status === 'not_submitted')
          .map((r) => r.personnel?.full_name || 'Unknown')
          .sort()
          .join(', ')
        return [s.section_name, pers.length, sub, not, ex, pct(rate), names || '—']
      })
      const tSub = rows.reduce((a, r) => a + r[2], 0)
      const tNot = rows.reduce((a, r) => a + r[3], 0)
      const tEx = rows.reduce((a, r) => a + r[4], 0)
      const tTot = rows.reduce((a, r) => a + r[1], 0)
      const tReq = tTot - tEx
      const allNames = rows.map((r) => r[6]).filter((n) => n && n !== '—').join(' | ')
      rows.push(['OVERALL', tTot, tSub, tNot, tEx, pct(tReq > 0 ? (tSub / tReq) * 100 : 0), allNames || '—'])
      return {
        title: 'Daily Overall Compliance Report',
        meta: [`Reporting Date: ${formatDate(date)}`, `Generated: ${generated}`, `Prepared by: ${evaluator}`],
        headers: ['Section', 'Total Personnel', 'Submitted', 'Not Submitted', 'Exempt', 'Compliance %', 'Personnel Who Did Not Submit'],
        rows,
        filename: `CDRRMO_Daily_Overall_${date}`,
        office,
      }
    }

    if (type === 'daily_section') {
      const sec = sections.find((s) => s.id === sectionId)
      const pers = personnel.filter((p) => p.section_id === sectionId)
      const dayRecs = records.filter((r) => r.reporting_date === date && r.section_id === sectionId)
      const byPerson = {}
      dayRecs.forEach((r) => (byPerson[r.personnel_id] = r))
      const rows = pers.map((p) => {
        const r = byPerson[p.id]
        return [
          p.full_name,
          p.designation || '—',
          r ? STATUS[r.submission_status].label : 'Pending',
          r?.exemption_reason || '—',
          r?.remarks || '—',
          r?.verified_at ? new Date(r.verified_at).toLocaleString('en-PH') : '—',
        ]
      })
      const sub = dayRecs.filter((r) => r.submission_status === 'submitted').length
      const not = dayRecs.filter((r) => r.submission_status === 'not_submitted').length
      const ex = dayRecs.filter((r) => r.submission_status === 'exempt').length
      const req = pers.length - ex
      return {
        title: 'Daily Section Compliance Report',
        meta: [
          `Section: ${sec?.section_name || ''}`,
          `Reporting Date: ${formatDate(date)}`,
          `Total: ${pers.length} · Submitted: ${sub} · Not Submitted: ${not} · Exempt: ${ex} · Compliance: ${pct(req > 0 ? (sub / req) * 100 : 0)}`,
          `Generated: ${generated}`,
          `Prepared by: ${evaluator}`,
        ],
        headers: ['Personnel', 'Designation', 'Status', 'Exemption Reason', 'Remarks', 'Verified At'],
        rows,
        filename: `CDRRMO_Section_${date}`,
        office,
      }
    }

    if (type === 'weekly') {
      const rows = sections.map((s) => {
        const pers = personnel.filter((p) => p.section_id === s.id)
        const recs = records.filter((r) => r.section_id === s.id)
        const sub = recs.filter((r) => r.submission_status === 'submitted').length
        const not = recs.filter((r) => r.submission_status === 'not_submitted').length
        const ex = recs.filter((r) => r.submission_status === 'exempt').length
        const days = new Set(recs.map((r) => r.reporting_date)).size || 1
        const req = pers.length * days - ex
        const rate = req > 0 ? (sub / req) * 100 : 0
        const missedBy = {}
        recs.filter((r) => r.submission_status === 'not_submitted').forEach((r) => {
          const n = r.personnel?.full_name || 'Unknown'
          missedBy[n] = (missedBy[n] || 0) + 1
        })
        const missedStr = Object.entries(missedBy).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} (${c}x)`).join(', ')
        return [s.section_name, pers.length, days, sub, not, ex, pct(rate), missedStr || '—']
      })
      const tSub = rows.reduce((a, r) => a + r[3], 0)
      const tNot = rows.reduce((a, r) => a + r[4], 0)
      const tEx = rows.reduce((a, r) => a + r[5], 0)
      const tPers = rows.reduce((a, r) => a + r[1], 0)
      const tDays = rows.reduce((a, r) => a + r[2], 0)
      const tReq = tPers * (tDays / (rows.length || 1)) - tEx
      const allMissed = rows.map((r) => r[7]).filter((n) => n && n !== '—').join(' | ')
      rows.push(['OVERALL', tPers, tDays, tSub, tNot, tEx, pct(tReq > 0 ? (tSub / tReq) * 100 : 0), allMissed || '—'])
      return {
        title: 'Weekly Compliance Report',
        meta: [`Week: ${formatDate(from)} to ${formatDate(to)}`, `Generated: ${generated}`, `Prepared by: ${evaluator}`],
        headers: ['Section', 'Personnel', 'Reporting Days', 'Submitted', 'Not Submitted', 'Exempt', 'Compliance %', 'Personnel With Missed Submissions'],
        rows,
        filename: `CDRRMO_Weekly_Report_${from}_to_${to}`,
        office,
      }
    }

    if (type === 'monthly') {
      const rows = sections.map((s) => {
        const pers = personnel.filter((p) => p.section_id === s.id)
        const recs = records.filter((r) => r.section_id === s.id)
        const sub = recs.filter((r) => r.submission_status === 'submitted').length
        const not = recs.filter((r) => r.submission_status === 'not_submitted').length
        const ex = recs.filter((r) => r.submission_status === 'exempt').length
        const days = new Set(recs.map((r) => r.reporting_date)).size || 1
        const req = pers.length * days - ex
        const rate = req > 0 ? (sub / req) * 100 : 0
        const missedBy = {}
        recs.filter((r) => r.submission_status === 'not_submitted').forEach((r) => {
          const n = r.personnel?.full_name || 'Unknown'
          missedBy[n] = (missedBy[n] || 0) + 1
        })
        const missedStr = Object.entries(missedBy).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} (${c}x)`).join(', ')
        return [s.section_name, pers.length, days, sub, not, ex, pct(rate), missedStr || '—']
      })
      return {
        title: 'Monthly Compliance Summary',
        meta: [`Period: ${formatDate(from)} to ${formatDate(to)}`, `Generated: ${generated}`, `Prepared by: ${evaluator}`],
        headers: ['Section', 'Personnel', 'Reporting Days', 'Submitted', 'Not Submitted', 'Exempt', 'Compliance %', 'Personnel With Missed Submissions'],
        rows,
        filename: `CDRRMO_Monthly_Summary_${from}_to_${to}`,
        office,
      }
    }

    if (type === 'certificate') {
      const sec = sections.find((s) => s.id === sectionId)
      const pers = personnel.filter((p) => p.section_id === sectionId)
      const recs = records.filter((r) => r.section_id === sectionId)
      const days = new Set(recs.map((r) => r.reporting_date)).size
      const sub = recs.filter((r) => r.submission_status === 'submitted').length
      const exempt = recs.filter((r) => r.submission_status === 'exempt').length
      const required = pers.length * days - exempt
      const rate = required > 0 ? (sub / required) * 100 : 0
      return {
        kind: 'certificate',
        title: 'Certificate of Compliance',
        meta: [
          `Section: ${sec?.section_name || ''}`,
          `Period: ${formatDate(from)} to ${formatDate(to)}`,
          `${days} reporting day(s) · ${sub} of ${required} required submissions`,
          `Compliance: ${pct(rate)}`,
        ],
        headers: [],
        rows: [],
        filename: `CDRRMO_Certificate_${(sec?.section_name || 'section').replace(/\s+/g, '_')}_${from}_to_${to}`,
        office,
        generated,
        evaluator,
        sectionName: sec?.section_name || '',
        compliance: rate,
        periodFrom: from,
        periodTo: to,
        days,
      }
    }

    // personnel history
    const person = personnel.find((p) => p.id === personId)
    const recs = records
      .filter((r) => r.personnel_id === personId)
      .sort((a, b) => b.reporting_date.localeCompare(a.reporting_date))
    const rows = recs.map((r) => [
      formatDate(r.reporting_date),
      STATUS[r.submission_status].label,
      r.exemption_reason || '—',
      r.remarks || '—',
      r.profiles?.full_name || '—',
    ])
    return {
      title: 'Individual Personnel Submission History',
      meta: [
        `Personnel: ${person?.full_name || ''}`,
        `Section: ${person?.sections?.section_name || ''}`,
        `Period: ${formatDate(from)} to ${formatDate(to)}`,
        `Generated: ${generated}`,
        `Prepared by: ${evaluator}`,
      ],
      headers: ['Date', 'Status', 'Exemption Reason', 'Remarks', 'Verified By'],
      rows,
      filename: `CDRRMO_Personnel_History_${from}_to_${to}`,
      office,
    }
  }, [type, date, from, to, sections, sectionId, personnel, personId, records, settings, user])

  function certificateAllowed() {
    if (report.kind !== 'certificate') return true
    if (!report.sectionName) {
      toast('Select a section first.', 'err')
      return false
    }
    if (report.compliance < 99.95) {
      toast(`${report.sectionName} is at ${pct(report.compliance)} — certificates are issued at 100%.`, 'err')
      return false
    }
    return true
  }

  async function exportCertificatePDF() {
    if (!certificateAllowed()) return
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    const W = doc.internal.pageSize.getWidth()
    const H = doc.internal.pageSize.getHeight()

    // Decorative double border
    doc.setDrawColor(13, 42, 92)
    doc.setLineWidth(1.6)
    doc.rect(8, 8, W - 16, H - 16)
    doc.setLineWidth(0.4)
    doc.rect(11, 11, W - 22, H - 22)
    doc.setDrawColor(255, 122, 26)
    doc.setLineWidth(0.8)
    doc.line(11, 26, W - 11, 26)

    try {
      const [seal, cdrrmo] = await Promise.all([
        loadImageDataUrl('/assets/toledo-seal.png'),
        loadImageDataUrl('/assets/cdrrmo-logo-transparent.png'),
      ])
      doc.addImage(seal, 'PNG', 18, 12, 20, 20)
      doc.addImage(cdrrmo, 'PNG', W - 38, 12, 20, 20)
    } catch { /* text header still prints */ }

    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.text(HEADER_LINES[0], W / 2, 16, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10.5)
    doc.text(HEADER_LINES[1], W / 2, 21, { align: 'center' })
    doc.text(HEADER_LINES[2], W / 2, 25.5, { align: 'center' })
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11.5)
    doc.setTextColor(13, 42, 92)
    doc.text(HEADER_LINES[3], W / 2, 30.5, { align: 'center' })

    // Title
    doc.setTextColor(13, 42, 92)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(30)
    doc.text('CERTIFICATE', W / 2, 58, { align: 'center' })
    doc.setFontSize(15)
    doc.setTextColor(232, 93, 4)
    doc.text('OF COMPLIANCE', W / 2, 66, { align: 'center' })

    doc.setFont('helvetica', 'normal')
    doc.setTextColor(58, 74, 99)
    doc.setFontSize(11)
    doc.text('This certificate is proudly awarded to', W / 2, 80, { align: 'center' })

    doc.setFont('helvetica', 'bold')
    doc.setTextColor(11, 21, 38)
    doc.setFontSize(24)
    doc.text(report.sectionName.toUpperCase(), W / 2, 94, { align: 'center' })

    doc.setFont('helvetica', 'normal')
    doc.setTextColor(58, 74, 99)
    doc.setFontSize(10.5)
    const body = doc.splitTextToSize(
      `for achieving a 100% DARC (Daily Activity Report Card) submission compliance rate for the period ` +
      `${formatDate(report.periodFrom)} to ${formatDate(report.periodTo)} (${report.days} reporting day(s)). ` +
      `Given this ${new Date().toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })} at the ` +
      `City Disaster Risk Reduction and Management Office, City of Toledo, Cebu.`,
      W - 90
    )
    doc.text(body, W / 2, 104, { align: 'center' })

    // Signature blocks
    const y = H - 34
    doc.setDrawColor(15, 23, 42)
    doc.setLineWidth(0.4)
    doc.line(W / 2 - 105, y, W / 2 - 35, y)
    doc.line(W / 2 + 35, y, W / 2 + 105, y)
    doc.setFontSize(9.5)
    doc.setFont('helvetica', 'bold')
    doc.text(report.evaluator, W / 2 - 70, y + 5, { align: 'center' })
    doc.text('City DRRM Officer', W / 2 + 70, y + 5, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(107, 122, 144)
    doc.text('Section Evaluator', W / 2 - 70, y + 9.5, { align: 'center' })
    doc.text('Approving Authority', W / 2 + 70, y + 9.5, { align: 'center' })

    doc.save(`${report.filename}.pdf`)
    toast('Certificate downloaded.')
  }

  function printCertificate() {
    if (!certificateAllowed()) return
    const win = window.open('', '_blank')
    if (!win) return toast('Please allow popups to print.', 'err')
    win.document.write(`<html><head><title>${report.title}</title><style>
      @page{size:A4 landscape;margin:10mm}
      body{font-family:Georgia,'Times New Roman',serif;margin:0;color:#0f172a}
      .cert{border:6px double #0d2a5c;padding:10mm;min-height:170mm;position:relative}
      .hd{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #ff7a1a;padding-bottom:8px}
      .hd img{width:64px;height:64px;object-fit:contain}
      .hd .t{text-align:center;font-family:Arial,sans-serif;line-height:1.4}
      .l1{font-size:15px;font-weight:bold}.l2,.l3{font-size:12px}.l4{font-size:13px;font-weight:bold;color:#0d2a5c}
      h1{text-align:center;font-size:40px;letter-spacing:.08em;margin:26px 0 0;color:#0d2a5c}
      .of{text-align:center;letter-spacing:.4em;color:#e85d04;font-family:Arial,sans-serif;font-weight:bold;font-size:14px;margin-top:4px}
      .lead{text-align:center;color:#475569;margin-top:26px;font-size:14px}
      .name{text-align:center;font-size:34px;font-weight:bold;margin:14px 0;color:#0b1526}
      .body{text-align:center;color:#3a4a63;font-size:12.5px;line-height:1.7;max-width:210mm;margin:0 auto}
      .sigs{display:flex;justify-content:space-around;margin-top:34px;font-family:Arial,sans-serif}
      .sig{width:70mm;text-align:center;border-top:1px solid #0f172a;padding-top:6px;font-size:12px}
      .sig small{display:block;color:#64748b;font-size:10px;margin-top:2px}
    </style></head><body>
      <div class="cert">
        <div class="hd">
          <img src="/assets/toledo-seal.png" />
          <div class="t"><div class="l1">${HEADER_LINES[0]}</div><div class="l2">${HEADER_LINES[1]}</div>
          <div class="l3">${HEADER_LINES[2]}</div><div class="l4">${HEADER_LINES[3]}</div></div>
          <img src="/assets/cdrrmo-logo-transparent.png" />
        </div>
        <h1>CERTIFICATE</h1>
        <div class="of">OF COMPLIANCE</div>
        <div class="lead">This certificate is proudly awarded to</div>
        <div class="name">${report.sectionName.toUpperCase()}</div>
        <div class="body">for achieving a <b>100% DARC submission compliance rate</b> for the period
          ${formatDate(report.periodFrom)} to ${formatDate(report.periodTo)} (${report.days} reporting day(s)).
          Given this ${new Date().toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })} at the
          City Disaster Risk Reduction and Management Office, City of Toledo, Cebu.</div>
        <div class="sigs">
          <div class="sig">${report.evaluator}<small>Section Evaluator</small></div>
          <div class="sig">City DRRM Officer<small>Approving Authority</small></div>
        </div>
      </div>
    </body></html>`)
    win.document.close()
    setTimeout(() => { win.focus(); win.print() }, 450)
  }

  function exportExcel() {
    if (report.kind === 'certificate') return exportCertificatePDF()
    const ws = XLSX.utils.aoa_to_sheet([
      ...HEADER_LINES,
      [report.title],
      ...report.meta,
      [],
      report.headers,
      ...report.rows,
    ])
    ws['!cols'] = report.headers.map(() => ({ wch: 22 }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Report')
    XLSX.writeFile(wb, `${report.filename}.xlsx`)
    toast('Excel report downloaded.')
  }

  function exportCSV() {
    if (report.kind === 'certificate') return exportCertificatePDF()
    const csv = toCSV([
      ...HEADER_LINES,
      [report.title],
      ...report.meta,
      [],
      report.headers,
      ...report.rows,
    ])
    download(`${report.filename}.csv`, csv, 'text/csv')
    toast('CSV report downloaded.')
  }

  function printReport() {
    if (report.kind === 'certificate') return printCertificate()
    const win = window.open('', '_blank')
    if (!win) {
      toast('Please allow popups to print this report.', 'err')
      return
    }
    const headHtml = report.headers.map((h) => `<th>${h}</th>`).join('')
    const rowsHtml = report.rows
      .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
      .join('')
    const metaHtml = report.meta.map((m) => `<div>${m}</div>`).join('')
    win.document.write(
      `<html><head><title>${report.title}</title><style>
        body{font-family:Arial,sans-serif;margin:36px;color:#0f172a}
        .hd{display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #0d2a5c;padding-bottom:12px;margin-bottom:16px}
        .hd img{width:72px;height:72px;object-fit:contain}
        .hd .t{text-align:center}
        .hd .l1{font-size:16px;font-weight:bold}
        .hd .l2,.hd .l3{font-size:13px}
        .hd .l4{font-size:14px;font-weight:bold;color:#0d2a5c}
        h2{text-align:center;font-size:18px;margin:8px 0}
        .meta{text-align:center;font-size:12px;color:#475569;margin-bottom:16px}
        table{width:100%;border-collapse:collapse;font-size:12px}
        th{background:#0d2a5c;color:#fff;padding:8px;text-align:left}
        td{border:1px solid #cbd5e1;padding:7px 8px}
        tr:nth-child(even) td{background:#f8fafc}
      </style></head><body>
        <div class="hd">
          <img src="/assets/toledo-seal.png" alt="City of Toledo Seal" />
          <div class="t">
            <div class="l1">${HEADER_LINES[0]}</div>
            <div class="l2">${HEADER_LINES[1]}</div>
            <div class="l3">${HEADER_LINES[2]}</div>
            <div class="l4">${HEADER_LINES[3]}</div>
          </div>
          <img src="/assets/cdrrmo-logo-transparent.png" alt="CDRRMO Logo" />
        </div>
        <h2>${report.title}</h2>
        <div class="meta">${metaHtml}</div>
        <table><thead><tr>${headHtml}</tr></thead><tbody>${rowsHtml}</tbody></table>
      </body></html>`
    )
    win.document.close()
    setTimeout(() => {
      win.focus()
      win.print()
    }, 450)
  }

  async function exportPDF() {
    const doc = new jsPDF({ orientation: 'landscape' })
    const pageW = doc.internal.pageSize.getWidth()
    const margin = 14

    // --- Official header: logos + government text ---
    try {
      const [seal, cdrrmo] = await Promise.all([
        loadImageDataUrl('/assets/toledo-seal.png'),
        loadImageDataUrl('/assets/cdrrmo-logo-transparent.png'),
      ])
      const logoSize = 24
      doc.addImage(seal, 'PNG', margin, 8, logoSize, logoSize)
      doc.addImage(cdrrmo, 'PNG', pageW - margin - logoSize, 8, logoSize, logoSize)
    } catch {
      // If logos fail to load, the text header still renders.
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.text(HEADER_LINES[0], pageW / 2, 15, { align: 'center' })
    doc.setFontSize(11)
    doc.text(HEADER_LINES[1], pageW / 2, 21, { align: 'center' })
    doc.text(HEADER_LINES[2], pageW / 2, 27, { align: 'center' })
    doc.setFontSize(12)
    doc.text(HEADER_LINES[3], pageW / 2, 34, { align: 'center' })

    doc.setDrawColor(13, 42, 92)
    doc.setLineWidth(0.6)
    doc.line(margin, 38, pageW - margin, 38)

    // --- Report title + meta ---
    doc.setFontSize(14)
    doc.text(report.title, pageW / 2, 46, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    report.meta.forEach((m, i) => doc.text(m, pageW / 2, 52 + i * 5, { align: 'center' }))

    autoTable(doc, {
      startY: 52 + report.meta.length * 5 + 4,
      head: [report.headers],
      body: report.rows,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [13, 42, 92] },
    })
    doc.save(`${report.filename}.pdf`)
    toast('PDF report downloaded.')
  }

  const activeType = TYPES.find((t) => t.key === type)

  return (
    <div>
      <PageHeader
        eyebrow="Reports"
        title={activeType?.label || 'Reports'}
        subtitle="Every export carries the official CDRRMO report header with both logos."
        actions={
          <>
            {type === 'certificate' ? (
              <>
                <button className="btn btn-primary" onClick={exportCertificatePDF}>
                  <Icon name="download" size={15} /> Download Certificate (PDF)
                </button>
                <button className="btn btn-outline" onClick={printCertificate}>
                  <Icon name="printer" size={15} /> Print
                </button>
              </>
            ) : (
              <>
                <button className="btn btn-outline" onClick={exportExcel}><Icon name="download" size={15} /> Excel</button>
                <button className="btn btn-outline" onClick={exportPDF}><Icon name="download" size={15} /> PDF</button>
                <button className="btn btn-outline" onClick={exportCSV}><Icon name="download" size={15} /> CSV</button>
                <button className="btn btn-primary" onClick={printReport}><Icon name="printer" size={15} /> Print</button>
              </>
            )}
          </>
        }
      />

      {/* Report type picker */}
      <div className="card card-pad mb">
        <div className="row-flex spread mb" style={{ marginBottom: 12 }}>
          <div>
            <h3 className="card-title">Choose a report</h3>
            <div className="card-sub">Then set the date or range below and export.</div>
          </div>
        </div>
        <div className="type-grid" style={{ marginBottom: 16 }}>
          {TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`type-card ${type === t.key ? 'on' : ''}`}
              onClick={() => setType(t.key)}
            >
              <div className="row-flex" style={{ gap: 9 }}>
                <Icon name={t.icon} size={16} />
                <span className="tc-title">{t.label}</span>
              </div>
              <div className="tc-sub">{t.sub}</div>
            </button>
          ))}
        </div>

        <div className="toolbar" style={{ borderBottom: 'none', padding: '0' }}>
          <span className="muted small nowrap">Report parameters:</span>
          {(type === 'daily_overall' || type === 'daily_section') && (
            <input type="date" className="input" style={{ width: 'auto' }} value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          )}
          {(type === 'daily_section' || type === 'certificate') && (
            <select className="select" style={{ width: 'auto' }} value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.section_name}</option>
              ))}
            </select>
          )}
          {(type === 'weekly' || type === 'monthly' || type === 'personnel' || type === 'certificate') && (
            <>
              <input type="date" className="input" style={{ width: 'auto' }} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
              <span className="muted">to</span>
              <input type="date" className="input" style={{ width: 'auto' }} value={to} min={from} max={todayStr()} onChange={(e) => setTo(e.target.value)} />
            </>
          )}
          {type === 'personnel' && (
            <select className="select" style={{ width: 'auto', minWidth: 220 }} value={personId} onChange={(e) => setPersonId(e.target.value)}>
              {personnel.map((p) => (
                <option key={p.id} value={p.id}>{p.full_name} — {p.sections?.section_name || ''}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="card">
        <div className="official-head">
          <img src="/assets/toledo-seal.png" alt="City of Toledo Seal" />
          <div className="oh-text">
            <div className="oh-l1">Republic of the Philippines</div>
            <div className="oh-l2">Province of Cebu</div>
            <div className="oh-l3">City of Toledo</div>
            <div className="oh-l4">City Disaster Risk Reduction and Management Office</div>
          </div>
          <img src="/assets/cdrrmo-logo-transparent.png" alt="CDRRMO Logo" />
        </div>
        <div className="card-header">
          <div>
            <h3 className="card-title">{report.title}</h3>
            <div className="card-sub">{report.meta.join(' · ')}</div>
          </div>
        </div>
        {loading ? (
          <Spinner />
        ) : report.kind === 'certificate' ? (
          <div className="card-pad">
            {report.compliance < 99.95 ? (
              <div className="alert alert-warn">
                <Icon name="alert" size={18} />
                <span>
                  <b>{report.sectionName || 'This section'}</b> is at <b>{pct(report.compliance)}</b> for this period.
                  Certificates are issued only at 100% — adjust the period or keep monitoring.
                </span>
              </div>
            ) : (
              <div className="cert-preview">
                <div className="cert-frame">
                  <div className="cert-head">
                    <img src="/assets/toledo-seal.png" alt="City of Toledo Seal" />
                    <div className="oh-text">
                      <div className="oh-l1">Republic of the Philippines</div>
                      <div className="oh-l2">Province of Cebu</div>
                      <div className="oh-l3">City of Toledo</div>
                      <div className="oh-l4">City Disaster Risk Reduction and Management Office</div>
                    </div>
                    <img src="/assets/cdrrmo-logo-transparent.png" alt="CDRRMO" />
                  </div>
                  <div className="cert-title">CERTIFICATE</div>
                  <div className="cert-of">OF COMPLIANCE</div>
                  <div className="cert-lead">This certificate is proudly awarded to</div>
                  <div className="cert-name">{report.sectionName}</div>
                  <div className="cert-body">
                    for achieving a <b>100% DARC submission compliance rate</b> for the period{' '}
                    <b>{formatDate(report.periodFrom)}</b> to <b>{formatDate(report.periodTo)}</b>{' '}
                    ({report.days} reporting day(s)).
                  </div>
                  <div className="cert-sigs">
                    <div className="cert-sig">{report.evaluator}<small>Section Evaluator</small></div>
                    <div className="cert-sig">City DRRM Officer<small>Approving Authority</small></div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : report.rows.length === 0 ? (
          <EmptyState icon="file" title="No data for this report" message="Adjust the date range or section selection." />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>{report.headers.map((h) => <th key={h}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {report.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j} className={j === 0 ? 'bold' : 'small'}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
