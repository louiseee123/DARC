// ============================================================
// Analytics engine — pure functions, no React, no network.
//
// Core rule (used everywhere):
//   Compliance = Submitted ÷ (Total − Exempt) × 100
//
// Period rule (analytics specific):
//   A "reporting day" is a calendar day inside the selected range on which
//   at least one DARC record exists (any section). Reporting days become the
//   denominator axis, so a day where a section recorded nothing still counts
//   against that section — but days with no records at all (weekends,
//   holidays, before the system was used) do not distort the rate.
// ============================================================

import { toDateStr, addDays } from './utils'

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** All calendar dates in [from, to], optionally skipping Saturdays/Sundays. */
export function datesBetween(from, to, { excludeWeekends = false } = {}) {
  const out = []
  if (!from || !to) return out
  let d = new Date(from + 'T00:00:00')
  const end = new Date(to + 'T00:00:00')
  while (d <= end) {
    const dow = d.getDay()
    if (!(excludeWeekends && (dow === 0 || dow === 6))) out.push(toDateStr(d))
    d.setDate(d.getDate() + 1)
  }
  return out
}

/** Number of calendar days in an inclusive range. */
export function rangeLength(from, to) {
  if (!from || !to) return 0
  const a = new Date(from + 'T00:00:00')
  const b = new Date(to + 'T00:00:00')
  return Math.max(0, Math.round((b - a) / 86400000) + 1)
}

/** The equivalent range immediately before [from, to], same length. */
export function previousRange(from, to) {
  const len = rangeLength(from, to)
  const prevTo = addDays(from, -1)
  const prevFrom = addDays(prevTo, -(len - 1))
  return { from: prevFrom, to: prevTo }
}

function rate(submitted, required) {
  return required > 0 ? (submitted / required) * 100 : 0
}

const isSub = (r) => r.submission_status === 'submitted'
const isNot = (r) => r.submission_status === 'not_submitted'
const isEx = (r) => r.submission_status === 'exempt'

/** ISO week key + human label for a date string. */
export function weekKey(dateStr) {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 3) // Thursday of that week
  const firstThu = new Date(d.getFullYear(), 0, 4)
  firstThu.setDate(firstThu.getDate() - ((firstThu.getDay() + 6) % 7) + 3)
  const week = 1 + Math.round((d - firstThu) / (7 * 86400000))
  return {
    key: `${d.getFullYear()}-W${String(week).padStart(2, '0')}`,
    label: `W${week} · ${d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}`,
    full: `Week ${week}, ${d.getFullYear()}`,
  }
}

/** Month key + label for a date string. */
export function monthKey(dateStr) {
  const d = new Date(dateStr + 'T00:00:00')
  return {
    key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    label: d.toLocaleDateString('en-PH', { month: 'short', year: '2-digit' }),
    full: d.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' }),
  }
}

/**
 * Dates that actually carry data for a given section scope.
 * Parameters of personnel are measured against these days.
 */
export function reportingDatesFrom(records) {
  const set = new Set(records.map((r) => r.reporting_date))
  return [...set].sort()
}

/**
 * Per-day series. Only reporting days are returned, so empty stretches
 * (weekends / pre-deployment) never appear as fake 0% days.
 */
export function buildDailySeries(records, totalPersonnel, dates) {
  const byDate = new Map()
  records.forEach((r) => {
    if (!byDate.has(r.reporting_date)) byDate.set(r.reporting_date, [])
    byDate.get(r.reporting_date).push(r)
  })

  return dates
    .filter((d) => byDate.has(d))
    .map((d) => {
      const recs = byDate.get(d)
      const submitted = recs.filter(isSub).length
      const notSubmitted = recs.filter(isNot).length
      const exempt = recs.filter(isEx).length
      const marked = recs.length
      const required = totalPersonnel - exempt
      const dow = new Date(d + 'T00:00:00').getDay()
      return {
        date: d,
        short: d.slice(5),
        weekday: WEEKDAY_NAMES[dow],
        label: new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }),
        submitted,
        notSubmitted,
        exempt,
        pending: Math.max(totalPersonnel - marked, 0),
        marked,
        required,
        rate: rate(submitted, required),
      }
    })
}

/**
 * Roll daily rows up into weeks or months. Rates are recomputed from the
 * summed counts — never averaged — so large days don't get equal weight
 * to small ones.
 */
export function bucketSeries(daily, granularity, totalPersonnel) {
  if (granularity === 'day') {
    return daily.map((d) => ({
      key: d.date,
      label: d.label,
      short: d.short,
      full: d.date,
      days: 1,
      submitted: d.submitted,
      notSubmitted: d.notSubmitted,
      exempt: d.exempt,
      pending: d.pending,
      required: d.required,
      rate: d.rate,
    }))
  }

  const buckets = new Map()
  daily.forEach((d) => {
    const meta = granularity === 'week' ? weekKey(d.date) : monthKey(d.date)
    if (!buckets.has(meta.key)) {
      buckets.set(meta.key, {
        key: meta.key,
        label: meta.label,
        short: meta.label,
        full: meta.full,
        days: 0,
        submitted: 0,
        notSubmitted: 0,
        exempt: 0,
        pending: 0,
      })
    }
    const b = buckets.get(meta.key)
    b.days += 1
    b.submitted += d.submitted
    b.notSubmitted += d.notSubmitted
    b.exempt += d.exempt
    b.pending += d.pending
  })

  return [...buckets.values()].map((b) => {
    const required = totalPersonnel * b.days - b.exempt
    return { ...b, required, rate: rate(b.submitted, required) }
  })
}

/** Section-by-section performance across the reporting days. */
export function buildSectionStats({ sections, personnel, records, reportingDates }) {
  const days = reportingDates.length
  return sections.map((s) => {
    const pers = personnel.filter((p) => p.section_id === s.id)
    const recs = records.filter((r) => r.section_id === s.id)
    const submitted = recs.filter(isSub).length
    const notSubmitted = recs.filter(isNot).length
    const exempt = recs.filter(isEx).length
    const marked = recs.length
    const expected = pers.length * days
    const required = expected - exempt
    return {
      id: s.id,
      name: s.section_name,
      personnel: pers.length,
      days,
      submitted,
      notSubmitted,
      exempt,
      marked,
      expected,
      pending: Math.max(expected - marked, 0),
      required,
      rate: rate(submitted, required),
      coverage: expected > 0 ? (marked / expected) * 100 : 0,
      activeDays: new Set(recs.map((r) => r.reporting_date)).size,
    }
  })
}

/**
 * Per-person performance. Personnel with zero records are included (all
 * pending) so nobody silently disappears from the analytics.
 */
export function buildPersonnelStats({ personnel, records, reportingDates }) {
  const days = reportingDates.length
  const byPerson = new Map()
  records.forEach((r) => {
    if (!byPerson.has(r.personnel_id)) byPerson.set(r.personnel_id, [])
    byPerson.get(r.personnel_id).push(r)
  })

  return personnel.map((p) => {
    const recs = byPerson.get(p.id) || []
    const submitted = recs.filter(isSub).length
    const missed = recs.filter(isNot).length
    const exempt = recs.filter(isEx).length
    const required = days - exempt
    return {
      id: p.id,
      name: p.full_name,
      sectionId: p.section_id,
      section: p.sections?.section_name || '',
      designation: p.designation || '',
      days,
      submitted,
      missed,
      exempt,
      pending: Math.max(days - recs.length, 0),
      required,
      rate: rate(submitted, required),
      activity: recs.length,
    }
  })
}

/** Period-level totals for the KPI strip. */
export function summarizePeriod(records, totalPersonnel, reportingDates) {
  const days = reportingDates.length
  const submitted = records.filter(isSub).length
  const notSubmitted = records.filter(isNot).length
  const exempt = records.filter(isEx).length
  const marked = records.length
  const expected = totalPersonnel * days
  const required = expected - exempt
  return {
    days,
    personnel: totalPersonnel,
    submitted,
    notSubmitted,
    exempt,
    marked,
    expected,
    pending: Math.max(expected - marked, 0),
    required,
    rate: rate(submitted, required),
    coverage: expected > 0 ? (marked / expected) * 100 : 0,
  }
}

/** Difference between two period summaries, formatted for a KPI card. */
export function comparePeriods(current, previous) {
  if (!previous || !previous.required) {
    return { dir: 'flat', text: 'No previous period data', points: 0 }
  }
  const points = current.rate - previous.rate
  if (Math.abs(points) < 0.05) return { dir: 'flat', text: 'No change vs. previous', points: 0 }
  return {
    dir: points > 0 ? 'up' : 'down',
    text: `${Math.abs(points).toFixed(1)} pts vs. previous`,
    points,
  }
}

/** Sort helper: numeric or string, ascending or descending. */
export function sortRows(rows, key, dir = 'desc') {
  const factor = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const av = a[key]
    const bv = b[key]
    if (typeof av === 'string' || typeof bv === 'string') {
      return String(av ?? '').localeCompare(String(bv ?? '')) * factor
    }
    return ((av ?? 0) - (bv ?? 0)) * factor
  })
}

/** Compliance tone used by badges and progress bars. */
export function rateTone(value) {
  if (value >= 90) return 'green'
  if (value >= 60) return 'amber'
  return 'red'
}

// ============================================================
// Behavioral intelligence: streaks, at-risk flags, timeliness.
// ============================================================

/**
 * Submission streaks per person.
 *   current — consecutive reporting days ending on the latest reporting day
 *   best    — longest submitted run inside the window
 *   recentMisses — "not_submitted" marks in the last `window` reporting days
 *   atRisk  — 3 or more misses inside that window
 * Exempt days are neutral: they neither extend nor break a streak.
 */
export function buildStreaks(personnel, records, reportingDates, window = 7) {
  const dates = [...reportingDates].sort()
  const byPerson = new Map()
  records.forEach((r) => {
    if (!byPerson.has(r.personnel_id)) byPerson.set(r.personnel_id, new Map())
    byPerson.get(r.personnel_id).set(r.reporting_date, r.submission_status)
  })

  const out = new Map()
  personnel.forEach((p) => {
    const status = byPerson.get(p.id) || new Map()
    let best = 0
    let run = 0
    dates.forEach((d) => {
      const s = status.get(d)
      if (s === 'submitted') {
        run += 1
        if (run > best) best = run
      } else if (s === 'exempt') {
        // neutral
      } else {
        run = 0
      }
    })

    // Current streak: walk backwards from the most recent reporting day.
    let current = 0
    for (let i = dates.length - 1; i >= 0; i--) {
      const s = status.get(dates[i])
      if (s === 'submitted') current += 1
      else if (s === 'exempt') continue
      else break
    }

    const recent = dates.slice(-window)
    const recentMisses = recent.filter((d) => status.get(d) === 'not_submitted').length
    const recentPending = recent.filter((d) => !status.has(d)).length

    out.set(p.id, {
      id: p.id,
      name: p.full_name,
      section: p.sections?.section_name || '',
      sectionId: p.section_id,
      current,
      best,
      recentMisses,
      recentPending,
      window: recent.length,
      atRisk: recentMisses >= 3 && recent.length > 0,
    })
  })
  return out
}

/** The at-risk roster, worst first. */
export function atRiskList(streaks) {
  return [...streaks.values()]
    .filter((s) => s.atRisk)
    .sort((a, b) => b.recentMisses - a.recentMisses || a.name.localeCompare(b.name))
}

/**
 * How promptly evaluators mark their records relative to the daily deadline.
 * delayMinutes is positive when the record was verified after the deadline.
 */
export function buildEvaluatorTimeliness(records, deadline = '17:00') {
  const [dh, dm] = String(deadline).split(':').map(Number)
  const buckets = new Map()

  records.forEach((r) => {
    if (!r.verified_at || !r.evaluator_id) return
    const day = new Date(r.reporting_date + 'T00:00:00')
    day.setHours(dh || 17, dm || 0, 0, 0)
    const delay = (new Date(r.verified_at).getTime() - day.getTime()) / 60000
    if (!buckets.has(r.evaluator_id)) {
      buckets.set(r.evaluator_id, {
        id: r.evaluator_id,
        name: r.profiles?.full_name || 'Unknown evaluator',
        marked: 0,
        onTime: 0,
        delays: [],
      })
    }
    const b = buckets.get(r.evaluator_id)
    b.marked += 1
    b.delays.push(delay)
    if (delay <= 0) b.onTime += 1
  })

  return [...buckets.values()]
    .map((b) => {
      const sorted = [...b.delays].sort((x, y) => x - y)
      const mid = Math.floor(sorted.length / 2)
      const median = sorted.length
        ? sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
        : 0
      const avg = b.delays.reduce((a, v) => a + v, 0) / (b.delays.length || 1)
      return {
        id: b.id,
        name: b.name,
        marked: b.marked,
        onTime: b.onTime,
        onTimePct: b.marked ? (b.onTime / b.marked) * 100 : 0,
        medianDelay: median,
        avgDelay: avg,
      }
    })
    .sort((a, b) => b.medianDelay - a.medianDelay)
}

/** "-1h 20m" / "+35m" / "on time" formatting for a minutes value. */
export function formatDelay(minutes) {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '—'
  const abs = Math.abs(Math.round(minutes))
  const h = Math.floor(abs / 60)
  const m = abs % 60
  const body = h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`
  if (abs < 1) return 'on time'
  return minutes < 0 ? `${body} early` : `${body} late`
}
