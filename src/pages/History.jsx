import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchSections, fetchPersonnel, fetchRecords, fetchAssignments,
} from '../lib/api'
import { todayStr, addDays, formatDate, pct, STATUS } from '../lib/utils'
import {
  StatusBadge, Spinner, EmptyState, toast, PageHeader, Tabs, StatCard,
} from '../components/ui'
import { Icon } from '../components/icons'

function isoWeekKey(dateStr) {
  const d = new Date(dateStr + 'T00:00:00')
  const day = (d.getDay() + 6) % 7 // Mon=0
  d.setDate(d.getDate() - day + 3) // Thursday
  const firstThu = new Date(d.getFullYear(), 0, 4)
  const fday = (firstThu.getDay() + 6) % 7
  firstThu.setDate(firstThu.getDate() - fday + 3)
  const week = 1 + Math.round((d - firstThu) / (7 * 24 * 3600 * 1000))
  return { key: `${d.getFullYear()}-W${String(week).padStart(2, '0')}`, label: `Week ${week}, ${d.getFullYear()}` }
}

function monthKey(dateStr) {
  const d = new Date(dateStr + 'T00:00:00')
  const label = d.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
  return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label }
}

// Period aggregation: the denominator scales with the number of days in the
// bucket (personnel x days - exempt). Without the x days factor, a week with
// 5 reporting days could report over 100% compliance.
function aggregate(records, totalPersonnel) {
  const submitted = records.filter((r) => r.submission_status === 'submitted').length
  const notSubmitted = records.filter((r) => r.submission_status === 'not_submitted').length
  const exempt = records.filter((r) => r.submission_status === 'exempt').length
  const days = new Set(records.map((r) => r.reporting_date)).size
  const expected = totalPersonnel * days
  const required = expected - exempt
  const rate = required > 0 ? (submitted / required) * 100 : 0
  const pending = Math.max(expected - records.length, 0)
  return { total: totalPersonnel, days, submitted, notSubmitted, exempt, pending, required, rate }
}

const TABS = [
  { key: 'daily', label: 'Daily Summary', icon: 'calendar' },
  { key: 'weekly', label: 'Weekly Summary', icon: 'history' },
  { key: 'monthly', label: 'Monthly Summary', icon: 'chart' },
  { key: 'personnel', label: 'Personnel History', icon: 'user' },
  { key: 'missed', label: 'Repeated Missed', icon: 'alert' },
]

export function History({ user }) {
  const [tab, setTab] = useState('daily')
  const [from, setFrom] = useState(addDays(todayStr(), -29))
  const [to, setTo] = useState(todayStr())
  const [sections, setSections] = useState([])
  const [sectionId, setSectionId] = useState('all')
  const [personnel, setPersonnel] = useState([])
  const [records, setRecords] = useState([])
  const [personId, setPersonId] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [secs, assigns] = await Promise.all([fetchSections(), fetchAssignments()])
      let visible = secs.filter((s) => s.status === 'active')
      if (user.role !== 'admin') {
        const mine = assigns.filter((a) => a.evaluator_id === user.id).map((a) => a.section_id)
        visible = visible.filter((s) => mine.includes(s.id))
      }
      setSections(visible)

      const pers = await fetchPersonnel({ status: 'active' })
      const scopedPers = user.role === 'admin' ? pers : pers.filter((p) => visible.some((s) => s.id === p.section_id))
      setPersonnel(scopedPers)
      if (!personId && scopedPers.length) setPersonId(scopedPers[0].id)

      const recs = await fetchRecords({ from, to })
      setRecords(recs)
    } catch (e) {
      toast(e.message || 'Failed to load history.', 'err')
    } finally {
      setLoading(false)
    }
  }, [from, to, user, personId])

  useEffect(() => { load() }, [load])

  const scopedRecords = useMemo(() => {
    if (sectionId === 'all') return records
    return records.filter((r) => r.section_id === sectionId)
  }, [records, sectionId])

  const totalPersonnel = useMemo(() => {
    if (sectionId === 'all') return personnel.length
    return personnel.filter((p) => p.section_id === sectionId).length
  }, [personnel, sectionId])

  const dailyRows = useMemo(() => {
    const byDate = {}
    scopedRecords.forEach((r) => {
      ;(byDate[r.reporting_date] = byDate[r.reporting_date] || []).push(r)
    })
    return Object.keys(byDate)
      .sort()
      .reverse()
      .map((d) => ({ date: d, ...aggregate(byDate[d], totalPersonnel) }))
  }, [scopedRecords, totalPersonnel])

  const weeklyRows = useMemo(() => {
    const byWeek = {}
    scopedRecords.forEach((r) => {
      const w = isoWeekKey(r.reporting_date)
      ;(byWeek[w.key] = byWeek[w.key] || { label: w.label, recs: [] }).recs.push(r)
    })
    return Object.values(byWeek)
      .map((w) => ({ label: w.label, ...aggregate(w.recs, totalPersonnel) }))
      .reverse()
  }, [scopedRecords, totalPersonnel])

  const monthlyRows = useMemo(() => {
    const byMonth = {}
    scopedRecords.forEach((r) => {
      const m = monthKey(r.reporting_date)
      ;(byMonth[m.key] = byMonth[m.key] || { label: m.label, recs: [] }).recs.push(r)
    })
    return Object.values(byMonth)
      .map((m) => ({ label: m.label, ...aggregate(m.recs, totalPersonnel) }))
      .reverse()
  }, [scopedRecords, totalPersonnel])

  const personRecords = useMemo(
    () => scopedRecords.filter((r) => r.personnel_id === personId).sort((a, b) => b.reporting_date.localeCompare(a.reporting_date)),
    [scopedRecords, personId]
  )

  const missedRows = useMemo(() => {
    const byPerson = {}
    scopedRecords.forEach((r) => {
      if (r.submission_status !== 'not_submitted') return
      const name = r.personnel?.full_name || 'Unknown'
      const section = r.sections?.section_name || ''
      byPerson[r.personnel_id] = byPerson[r.personnel_id] || { name, section, count: 0, dates: [] }
      byPerson[r.personnel_id].count++
      byPerson[r.personnel_id].dates.push(r.reporting_date)
    })
    return Object.values(byPerson).sort((a, b) => b.count - a.count)
  }, [scopedRecords])

  function SummaryTable({ rows, firstCol }) {
    if (rows.length === 0) {
      return <EmptyState icon="history" title="No records in range" message="No DARC records found for the selected period." />
    }
    return (
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>{firstCol}</th><th>Days</th><th>Personnel</th><th>Submitted</th><th>Not Submitted</th>
              <th>Exempt</th><th>Pending</th><th>Compliance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="bold">{r.label || formatDate(r.date)}</td>
                <td className="tnum">{r.days}</td>
                <td className="tnum">{r.total}</td>
                <td className="tnum" style={{ color: 'var(--green-dark)', fontWeight: 700 }}>{r.submitted}</td>
                <td className="tnum" style={{ color: 'var(--red-dark)', fontWeight: 700 }}>{r.notSubmitted}</td>
                <td className="tnum">{r.exempt}</td>
                <td className="tnum" style={{ color: r.pending ? '#b45309' : 'var(--ink-3)', fontWeight: r.pending ? 700 : 400 }}>{r.pending}</td>
                <td>
                  <span className={`badge ${r.rate >= 90 ? 'b-green' : r.rate >= 60 ? 'b-amber' : 'b-red'}`}>
                    {pct(r.rate)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  const period = useMemo(() => aggregate(scopedRecords, totalPersonnel), [scopedRecords, totalPersonnel])

  return (
    <div>
      <PageHeader
        eyebrow="Historical Records"
        title={TABS.find((t) => t.key === tab)?.label || 'History'}
        subtitle="Review past DARC submissions by day, week, month, or per personnel."
        actions={
          <>
            <div className="row-flex gap-8">
              <Icon name="calendar" size={16} />
              <input type="date" className="input" style={{ width: 'auto' }} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
              <span className="muted">to</span>
              <input type="date" className="input" style={{ width: 'auto' }} value={to} min={from} max={todayStr()} onChange={(e) => setTo(e.target.value)} />
            </div>
            <select className="select" style={{ width: 'auto' }} value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
              <option value="all">All sections</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.section_name}</option>
              ))}
            </select>
          </>
        }
      />

      <div className="grid grid-5 mb">
        <StatCard icon="users" iconClass="navy" value={period.total} label="Personnel" sub="In scope" />
        <StatCard icon="check" iconClass="green" value={period.submitted} label="Submitted" sub="DARC received" />
        <StatCard icon="x" iconClass="red" value={period.notSubmitted} label="Not Submitted" sub="Missed reports" />
        <StatCard icon="ban" iconClass="gray" value={period.exempt} label="Exempt" sub="Excluded" />
        <StatCard icon="target" iconClass="orange" value={pct(period.rate)} label="Compliance" sub={`${scopedRecords.length} records`} />
      </div>

      <div className="card mb">
        <div className="toolbar" style={{ borderBottom: 'none' }}>
          <Tabs items={TABS} value={tab} onChange={setTab} />
          <div className="grow" />
          <span className="muted small nowrap">{records.length} record(s) in range</span>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <Spinner />
        ) : tab === 'daily' ? (
          <SummaryTable rows={dailyRows} firstCol="Reporting Date" />
        ) : tab === 'weekly' ? (
          <SummaryTable rows={weeklyRows} firstCol="Week" />
        ) : tab === 'monthly' ? (
          <SummaryTable rows={monthlyRows} firstCol="Month" />
        ) : tab === 'personnel' ? (
          <div>
            <div className="toolbar">
              <div className="row-flex grow">
                <Icon name="user" size={16} />
                <select className="select" style={{ flex: 1 }} value={personId} onChange={(e) => setPersonId(e.target.value)}>
                  {personnel.map((p) => (
                    <option key={p.id} value={p.id}>{p.full_name} — {p.sections?.section_name || ''}</option>
                  ))}
                </select>
              </div>
            </div>
            {personRecords.length === 0 ? (
              <EmptyState icon="user" title="No records for this person" message="No DARC records found in the selected period." />
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr><th>Date</th><th>Status</th><th>Exemption Reason</th><th>Remarks</th><th>Verified By</th><th>Verified At</th></tr>
                  </thead>
                  <tbody>
                    {personRecords.map((r) => (
                      <tr key={r.id}>
                        <td className="bold">{formatDate(r.reporting_date)}</td>
                        <td><StatusBadge status={r.submission_status} /></td>
                        <td className="small">{r.exemption_reason || '—'}</td>
                        <td className="small">{r.remarks || '—'}</td>
                        <td className="small">{r.profiles?.full_name || '—'}</td>
                        <td className="small">{r.verified_at ? new Date(r.verified_at).toLocaleString('en-PH') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div>
            {missedRows.length === 0 ? (
              <EmptyState icon="check" title="No missed submissions" message="Nobody has a 'Not Submitted' record in the selected period." />
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr><th>Personnel</th><th>Section</th><th>Missed Count</th><th>Missed Dates</th></tr>
                  </thead>
                  <tbody>
                    {missedRows.map((m, i) => (
                      <tr key={i}>
                        <td className="bold">{m.name}</td>
                        <td className="small">{m.section}</td>
                        <td><span className="badge b-red">{m.count} missed</span></td>
                        <td className="small muted">{m.dates.sort().map(formatDate).join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
