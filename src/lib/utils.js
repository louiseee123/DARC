// ---------- Date helpers (browser-local, Asia/Manila friendly) ----------

export function toDateStr(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayStr() {
  return toDateStr(new Date())
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

export function formatDate(dateStr) {
  if (!dateStr) return '—'
  const d = new Date(dateStr + 'T00:00:00')
  return d.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function formatDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
  })
}

// ---------- Status metadata ----------

export const STATUS = {
  submitted: { label: 'Submitted', short: 'Submitted' },
  not_submitted: { label: 'Not Submitted', short: 'Not Submitted' },
  exempt: { label: 'Exempt', short: 'Exempt' },
  pending: { label: 'Pending', short: 'Pending' },
}

export const EXEMPT_REASONS = [
  'Official Leave',
  'Sick Leave',
  'Official Business',
  'Rest Day',
  'Other approved reason',
]

// ---------- Compliance calculations ----------
// Compliance Rate = (Submitted / (Total - Exempt)) x 100
// Exempt personnel are excluded from the required-submission count.

export function summarize(records, totalPersonnel) {
  const submitted = records.filter((r) => r.submission_status === 'submitted').length
  const notSubmitted = records.filter((r) => r.submission_status === 'not_submitted').length
  const exempt = records.filter((r) => r.submission_status === 'exempt').length
  const pending = Math.max(totalPersonnel - records.length, 0)
  const required = totalPersonnel - exempt
  const rate = required > 0 ? (submitted / required) * 100 : 0
  return { total: totalPersonnel, submitted, notSubmitted, exempt, pending, required, rate }
}

export function pct(n) {
  return `${(Math.round(n * 10) / 10).toFixed(1)}%`
}

// ---------- Misc ----------

export function initials(name) {
  if (!name) return '?'
  return name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export function download(filename, content, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function toCSV(rows) {
  const esc = (v) => {
    if (v === null || v === undefined) return ''
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return rows.map((r) => r.map(esc).join(',')).join('\n')
}
