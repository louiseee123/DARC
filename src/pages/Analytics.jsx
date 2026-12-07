import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AreaChart, Area, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine,
} from 'recharts'
import {
  fetchSections, fetchPersonnel, fetchRecords, fetchAssignments, fetchSettings,
} from '../lib/api'
import { todayStr, addDays, formatDate, pct, toCSV, download } from '../lib/utils'
import {
  datesBetween, previousRange, reportingDatesFrom, buildDailySeries, bucketSeries,
  buildSectionStats, buildPersonnelStats, summarizePeriod, comparePeriods, sortRows, rateTone,
  buildStreaks, buildEvaluatorTimeliness, formatDelay,
} from '../lib/analytics'
import {
  StatCard, Spinner, EmptyState, toast, PageHeader, Tabs, FilterPills, ProgressBar, Switch,
} from '../components/ui'
import { Icon } from '../components/icons'

const PRESETS = [
  { key: '7', label: 'Last 7 days', days: 7 },
  { key: '30', label: 'Last 30 days', days: 30 },
  { key: '90', label: 'Last 90 days', days: 90 },
  { key: 'tm', label: 'This month' },
  { key: 'lm', label: 'Last month' },
]

function presetRange(key) {
  const today = todayStr()
  if (key === 'tm') {
    const d = new Date()
    const first = new Date(d.getFullYear(), d.getMonth(), 1)
    return { from: `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-01`, to: today }
  }
  if (key === 'lm') {
    const d = new Date()
    const first = new Date(d.getFullYear(), d.getMonth() - 1, 1)
    const last = new Date(d.getFullYear(), d.getMonth(), 0)
    const fmt = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
    return { from: fmt(first), to: fmt(last) }
  }
  const days = Number(key)
  return { from: addDays(today, -(days - 1)), to: today }
}

const TONE_COLOR = { green: '#15a34a', amber: '#f59e0b', red: '#dc2626' }

export function Analytics({ user }) {
  const [from, setFrom] = useState(addDays(todayStr(), -29))
  const [to, setTo] = useState(todayStr())
  const [preset, setPreset] = useState('30')
  const [sectionId, setSectionId] = useState('all')
  const [excludeWeekends, setExcludeWeekends] = useState(false)
  const [granularity, setGranularity] = useState('day')
  const [sections, setSections] = useState([])
  const [personnel, setPersonnel] = useState([])
  const [records, setRecords] = useState([])
  const [prevRecords, setPrevRecords] = useState([])
  const [settings, setSettings] = useState({})
  const [loading, setLoading] = useState(true)

  // Table controls
  const [sectionSort, setSectionSort] = useState({ key: 'rate', dir: 'desc' })
  const [personSort, setPersonSort] = useState({ key: 'missed', dir: 'desc' })
  const [personFilter, setPersonFilter] = useState('all')
  const [personSearch, setPersonSearch] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [secs, assigns, sett] = await Promise.all([fetchSections(), fetchAssignments(), fetchSettings()])
      setSettings(sett)
      let visible = secs.filter((s) => s.status === 'active')
      if (user.role !== 'admin') {
        const mine = assigns.filter((a) => a.evaluator_id === user.id).map((a) => a.section_id)
        visible = visible.filter((s) => mine.includes(s.id))
      }
      setSections(visible)
      const visibleIds = visible.map((s) => s.id)

      const pers = await fetchPersonnel({ status: 'active' })
      setPersonnel(user.role === 'admin' ? pers : pers.filter((p) => visibleIds.includes(p.section_id)))

      const prev = previousRange(from, to)
      const [recs, prevs] = await Promise.all([
        fetchRecords({ from, to }),
        fetchRecords({ from: prev.from, to: prev.to }),
      ])
      // Defensive: clamp to sections this user may see (RLS already does this).
      const scope = (list) => (user.role === 'admin' ? list : list.filter((r) => visibleIds.includes(r.section_id)))
      setRecords(scope(recs))
      setPrevRecords(scope(prevs))
    } catch (e) {
      toast(e.message || 'Failed to load analytics.', 'err')
    } finally {
      setLoading(false)
    }
  }, [from, to, user])

  useEffect(() => { load() }, [load])

  // ---------- Date axis ----------
  const rangeDates = useMemo(() => datesBetween(from, to, { excludeWeekends }), [from, to, excludeWeekends])

  const scopedRecords = useMemo(
    () =>
      records.filter((r) => {
        if (sectionId !== 'all' && r.section_id !== sectionId) return false
        return rangeDates.includes(r.reporting_date)
      }),
    [records, sectionId, rangeDates]
  )

  const scopedPersonnel = useMemo(
    () => (sectionId === 'all' ? personnel : personnel.filter((p) => p.section_id === sectionId)),
    [personnel, sectionId]
  )

  const totalPersonnel = scopedPersonnel.length

  // ---------- Core computations ----------
  const reportingDates = useMemo(() => reportingDatesFrom(scopedRecords), [scopedRecords])
  const daily = useMemo(
    () => buildDailySeries(scopedRecords, totalPersonnel, reportingDates),
    [scopedRecords, totalPersonnel, reportingDates]
  )
  const series = useMemo(
    () => bucketSeries(daily, granularity, totalPersonnel),
    [daily, granularity, totalPersonnel]
  )
  const summary = useMemo(
    () => summarizePeriod(scopedRecords, totalPersonnel, reportingDates),
    [scopedRecords, totalPersonnel, reportingDates]
  )

  const sectionStats = useMemo(
    () => buildSectionStats({
      sections: sections.filter((s) => sectionId === 'all' || s.id === sectionId),
      personnel: sectionId === 'all' ? personnel : scopedPersonnel,
      records: scopedRecords,
      reportingDates,
    }),
    [sections, personnel, scopedPersonnel, scopedRecords, reportingDates, sectionId]
  )

  const personnelStats = useMemo(
    () => buildPersonnelStats({ personnel: scopedPersonnel, records: scopedRecords, reportingDates }),
    [scopedPersonnel, scopedRecords, reportingDates]
  )

  const streaks = useMemo(
    () => buildStreaks(scopedPersonnel, scopedRecords, reportingDates, 7),
    [scopedPersonnel, scopedRecords, reportingDates]
  )

  const timeliness = useMemo(
    () => buildEvaluatorTimeliness(scopedRecords, settings.submission_deadline || '17:00'),
    [scopedRecords, settings]
  )

  // ---------- Previous period comparison ----------
  const prevScoped = useMemo(() => {
    const prev = previousRange(from, to)
    const prevDates = datesBetween(prev.from, prev.to, { excludeWeekends })
    return prevRecords.filter(
      (r) => (sectionId === 'all' || r.section_id === sectionId) && prevDates.includes(r.reporting_date)
    )
  }, [prevRecords, from, to, excludeWeekends, sectionId])

  const prevSummary = useMemo(
    () => summarizePeriod(prevScoped, totalPersonnel, reportingDatesFrom(prevScoped)),
    [prevScoped, totalPersonnel]
  )

  const prevSectionRates = useMemo(() => {
    const map = {}
    const prevDates = reportingDatesFrom(prevScoped)
    buildSectionStats({
      sections: sections.filter((s) => sectionId === 'all' || s.id === sectionId),
      personnel: sectionId === 'all' ? personnel : scopedPersonnel,
      records: prevScoped,
      reportingDates: prevDates,
    }).forEach((s) => { map[s.id] = s.rate })
    return map
  }, [prevScoped, sections, personnel, scopedPersonnel, sectionId])

  const trend = useMemo(() => comparePeriods(summary, prevSummary), [summary, prevSummary])

  // ---------- Sorting ----------
  const sortedSections = useMemo(
    () => sortRows(sectionStats, sectionSort.key, sectionSort.dir),
    [sectionStats, sectionSort]
  )

  const filteredPersonnel = useMemo(() => {
    let rows = personnelStats
    if (personFilter === 'missed') rows = rows.filter((p) => p.missed > 0)
    if (personFilter === 'perfect') rows = rows.filter((p) => p.required > 0 && p.rate >= 100)
    if (personFilter === 'nodata') rows = rows.filter((p) => p.activity === 0)
    if (personFilter === 'risk') rows = rows.filter((p) => streaks.get(p.id)?.atRisk)
    if (personSearch) rows = rows.filter((p) => p.name.toLowerCase().includes(personSearch.toLowerCase()))
    return sortRows(rows, personSort.key, personSort.dir)
  }, [personnelStats, personFilter, personSearch, personSort, streaks])

  const personCounts = useMemo(() => ({
    all: personnelStats.length,
    missed: personnelStats.filter((p) => p.missed > 0).length,
    perfect: personnelStats.filter((p) => p.required > 0 && p.rate >= 100).length,
    nodata: personnelStats.filter((p) => p.activity === 0).length,
    risk: personnelStats.filter((p) => streaks.get(p.id)?.atRisk).length,
  }), [personnelStats, streaks])

  function applyPreset(key) {
    setPreset(key)
    const r = presetRange(key)
    setFrom(r.from)
    setTo(r.to)
  }

  function toggleSort(setter, current, key) {
    setter({ key, dir: current.key === key && current.dir === 'desc' ? 'asc' : 'desc' })
  }

  function exportCSV() {
    const rows = [
      ['CDRRMO DARC — Compliance Analytics'],
      [`Period: ${formatDate(from)} to ${formatDate(to)}`],
      [`Section: ${sectionId === 'all' ? 'All sections' : sections.find((s) => s.id === sectionId)?.section_name || ''}`],
      [`Weekends: ${excludeWeekends ? 'Excluded' : 'Included'}`],
      [`Reporting days: ${summary.days}`],
      [`Compliance: ${pct(summary.rate)}`],
      [],
      ['SECTION', 'PERSONNEL', 'DAYS', 'SUBMITTED', 'NOT SUBMITTED', 'EXEMPT', 'PENDING', 'COVERAGE %', 'COMPLIANCE %'],
      ...sortedSections.map((s) => [
        s.name, s.personnel, s.days, s.submitted, s.notSubmitted, s.exempt, s.pending,
        (Math.round(s.coverage * 10) / 10).toFixed(1), (Math.round(s.rate * 10) / 10).toFixed(1),
      ]),
      [],
      ['PERSONNEL', 'SECTION', 'SUBMITTED', 'MISSED', 'EXEMPT', 'PENDING', 'COMPLIANCE %'],
      ...filteredPersonnel.map((p) => [
        p.name, p.section, p.submitted, p.missed, p.exempt, p.pending,
        (Math.round(p.rate * 10) / 10).toFixed(1),
      ]),
    ]
    download(`CDRRMO_Analytics_${from}_to_${to}.csv`, toCSV(rows), 'text/csv')
    toast('Analytics exported to CSV.')
  }

  if (loading) return <Spinner />

  const hasData = daily.length > 0

  return (
    <div>
      <PageHeader
        eyebrow="Analytics"
        title="Compliance Analytics"
        subtitle={
          hasData
            ? `${summary.days} reporting day(s) · ${summary.marked} record(s) · ${totalPersonnel} personnel in scope`
            : 'No reporting days in the selected period yet.'
        }
        actions={
          <>
            <button className="btn btn-outline" onClick={exportCSV} disabled={!hasData}>
              <Icon name="download" size={15} /> Export CSV
            </button>
            <button className="btn btn-primary" onClick={load}>
              <Icon name="refresh" size={15} /> Refresh
            </button>
          </>
        }
      />

      {/* ---------- Filters ---------- */}
      <div className="card card-pad mb">
        <div className="row-flex wrap spread" style={{ gap: 14 }}>
          <FilterPills
            value={preset}
            onChange={applyPreset}
            options={PRESETS.map((p) => ({ key: p.key, label: p.label }))}
          />
          <div className="row-flex wrap" style={{ gap: 10 }}>
            <div className="row-flex gap-8">
              <Icon name="calendar" size={16} />
              <input
                type="date" className="input" style={{ width: 'auto' }} value={from} max={to}
                onChange={(e) => { setFrom(e.target.value); setPreset('custom') }}
              />
              <span className="muted">to</span>
              <input
                type="date" className="input" style={{ width: 'auto' }} value={to} min={from} max={todayStr()}
                onChange={(e) => { setTo(e.target.value); setPreset('custom') }}
              />
            </div>
            <select
              className="select" style={{ width: 'auto' }}
              value={sectionId} onChange={(e) => setSectionId(e.target.value)}
            >
              <option value="all">All sections</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.section_name}</option>
              ))}
            </select>
            <label className="row-flex gap-8 nowrap" style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--ink-2)' }}>
              <Switch checked={excludeWeekends} onChange={setExcludeWeekends} label="Exclude weekends" />
              Exclude weekends
            </label>
          </div>
        </div>
        {preset === 'custom' && (
          <div className="muted small" style={{ marginTop: 10 }}>
            Custom range: {formatDate(from)} – {formatDate(to)} ({summary.days} reporting day(s) inside a {rangeDays(from, to)}-day span)
          </div>
        )}
      </div>

      {/* ---------- KPIs ---------- */}
      <div className="grid grid-5 mb">
        <StatCard
          icon="target" iconClass="orange" value={pct(summary.rate)} label="Compliance Rate"
          sub={`${summary.submitted} of ${summary.required} required`} trend={trend}
        />
        <StatCard icon="check" iconClass="green" value={summary.submitted} label="Total Submitted" sub="DARC received" />
        <StatCard icon="x" iconClass="red" value={summary.notSubmitted} label="Not Submitted" sub="Missed reports" />
        <StatCard icon="ban" iconClass="gray" value={summary.exempt} label="Exempt" sub="Excluded from rate" />
        <StatCard
          icon="clock" iconClass="amber" value={summary.days} label="Reporting Days"
          sub={`${pct(summary.coverage)} verified · ${summary.pending} pending`}
        />
      </div>

      {!hasData ? (
        <div className="card">
          <EmptyState
            icon="chart"
            title="No data in this period"
            message="No DARC records were found for the selected dates and section. Try a wider range or turn off “Exclude weekends”."
          />
        </div>
      ) : (
        <>
          {/* ---------- Trend ---------- */}
          <div className="card mb">
            <div className="card-header">
              <div>
                <h3 className="card-title">Compliance Trend</h3>
                <div className="card-sub">
                  {granularity === 'day' ? 'Daily' : granularity === 'week' ? 'Weekly' : 'Monthly'} compliance —
                  counts are summed, then the rate is recomputed (never averaged)
                </div>
              </div>
              <div className="grow" />
              <Tabs
                value={granularity}
                onChange={setGranularity}
                items={[
                  { key: 'day', label: 'Daily' },
                  { key: 'week', label: 'Weekly' },
                  { key: 'month', label: 'Monthly' },
                ]}
              />
            </div>
            <div className="card-pad">
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={series} margin={{ top: 8, right: 14, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="rateFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2e6be6" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#2e6be6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf2" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6b7a90' }} axisLine={false} tickLine={false} />
                  <YAxis
                    domain={[0, 100]} tick={{ fontSize: 11, fill: '#6b7a90' }}
                    tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: '1px solid #e4eaf2', fontSize: 12.5 }}
                    formatter={(v, n, p) => [`${v}%  (${p.payload.submitted}/${p.payload.required})`, 'Compliance']}
                    labelFormatter={(l, p) => (p && p[0] ? p[0].payload.full || l : l)}
                  />
                  <ReferenceLine y={90} stroke="#15a34a" strokeDasharray="4 4" label={{ value: '90% target', fontSize: 10, fill: '#15a34a', position: 'insideTopRight' }} />
                  <Area
                    type="monotone" dataKey="rate" name="Compliance %"
                    stroke="#2e6be6" fill="url(#rateFill)" strokeWidth={2.5}
                    dot={{ r: 2.5, fill: '#2e6be6', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ---------- Volume ---------- */}
          <div className="grid grid-2 mb">
            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">Daily Submission Volume</h3>
                  <div className="card-sub">Submitted, missed, exempt and pending per reporting day</div>
                </div>
              </div>
              <div className="card-pad">
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={daily} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf2" vertical={false} />
                    <XAxis dataKey="short" tick={{ fontSize: 10.5, fill: '#6b7a90' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10.5, fill: '#6b7a90' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e4eaf2', fontSize: 12.5 }} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 11.5 }} />
                    <Bar dataKey="submitted" name="Submitted" stackId="a" fill="#15a34a" />
                    <Bar dataKey="notSubmitted" name="Not Submitted" stackId="a" fill="#dc2626" />
                    <Bar dataKey="exempt" name="Exempt" stackId="a" fill="#94a3b8" />
                    <Bar dataKey="pending" name="Pending" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">Section Comparison</h3>
                  <div className="card-sub">Compliance rate per section across the period</div>
                </div>
              </div>
              <div className="card-pad">
                {sectionStats.length === 0 ? (
                  <EmptyState icon="layers" title="No sections in scope" message="Assign sections to this account to compare performance." />
                ) : (
                  <ResponsiveContainer width="100%" height={Math.max(220, sectionStats.length * 46)}>
                    <BarChart
                      data={[...sectionStats].sort((a, b) => b.rate - a.rate)}
                      layout="vertical"
                      margin={{ top: 4, right: 34, left: 4, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf2" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10.5, fill: '#6b7a90' }} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={124} tick={{ fontSize: 11, fill: '#3a4a63' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{ borderRadius: 12, border: '1px solid #e4eaf2', fontSize: 12.5 }}
                        formatter={(v, n, p) => [`${v.toFixed(1)}%  (${p.payload.submitted}/${p.payload.required})`, 'Compliance']}
                      />
                      <ReferenceLine x={90} stroke="#15a34a" strokeDasharray="4 4" />
                      <Bar dataKey="rate" name="Compliance %" radius={[0, 6, 6, 0]} maxBarSize={26}>
                        {[...sectionStats].sort((a, b) => b.rate - a.rate).map((s) => (
                          <Cell key={s.id} fill={TONE_COLOR[rateTone(s.rate)]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* ---------- Section table ---------- */}
          <div className="card mb">
            <div className="card-header">
              <div>
                <h3 className="card-title">Section Performance</h3>
                <div className="card-sub">
                  Click a column header to sort · click a section to filter the whole page
                </div>
              </div>
            </div>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <SortTh label="Section" k="name" sort={sectionSort} onSort={() => toggleSort(setSectionSort, sectionSort, 'name')} />
                    <SortTh label="Personnel" k="personnel" sort={sectionSort} onSort={() => toggleSort(setSectionSort, sectionSort, 'personnel')} align="right" />
                    <SortTh label="Submitted" k="submitted" sort={sectionSort} onSort={() => toggleSort(setSectionSort, sectionSort, 'submitted')} align="right" />
                    <SortTh label="Missed" k="notSubmitted" sort={sectionSort} onSort={() => toggleSort(setSectionSort, sectionSort, 'notSubmitted')} align="right" />
                    <SortTh label="Exempt" k="exempt" sort={sectionSort} onSort={() => toggleSort(setSectionSort, sectionSort, 'exempt')} align="right" />
                    <SortTh label="Pending" k="pending" sort={sectionSort} onSort={() => toggleSort(setSectionSort, sectionSort, 'pending')} align="right" />
                    <SortTh label="Coverage" k="coverage" sort={sectionSort} onSort={() => toggleSort(setSectionSort, sectionSort, 'coverage')} align="right" />
                    <SortTh label="Compliance" k="rate" sort={sectionSort} onSort={() => toggleSort(setSectionSort, sectionSort, 'rate')} align="right" />
                    <th style={{ textAlign: 'right' }}>Trend</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedSections.map((s) => {
                    const prevRate = prevSectionRates[s.id]
                    const d = prevRate === undefined ? null : s.rate - prevRate
                    return (
                      <tr
                        key={s.id}
                        className={sectionId === s.id ? 'row-selected' : ''}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setSectionId(sectionId === s.id ? 'all' : s.id)}
                      >
                        <td className="bold">{s.name}</td>
                        <td className="tnum" style={{ textAlign: 'right' }}>{s.personnel}</td>
                        <td className="tnum" style={{ textAlign: 'right', color: 'var(--green-dark)', fontWeight: 700 }}>{s.submitted}</td>
                        <td className="tnum" style={{ textAlign: 'right', color: 'var(--red-dark)', fontWeight: 700 }}>{s.notSubmitted}</td>
                        <td className="tnum" style={{ textAlign: 'right' }}>{s.exempt}</td>
                        <td className="tnum" style={{ textAlign: 'right', color: s.pending ? '#b45309' : 'var(--ink-3)', fontWeight: s.pending ? 700 : 400 }}>{s.pending}</td>
                        <td style={{ textAlign: 'right', minWidth: 96 }}>
                          <span className="small muted">{Math.round(s.coverage)}%</span>
                        </td>
                        <td style={{ textAlign: 'right', minWidth: 150 }}>
                          <div className="row-flex" style={{ justifyContent: 'flex-end', gap: 8 }}>
                            <div style={{ width: 64 }}>
                              <ProgressBar value={s.rate} color={rateTone(s.rate)} height={7} />
                            </div>
                            <span className={`badge b-${rateTone(s.rate)} no-dot`}>{pct(s.rate)}</span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {d === null ? (
                            <span className="muted small">—</span>
                          ) : Math.abs(d) < 0.05 ? (
                            <span className="muted small">flat</span>
                          ) : (
                            <span className={`stat-trend ${d > 0 ? 'up' : 'down'}`} style={{ marginTop: 0 }}>
                              {d > 0 ? '▲' : '▼'} {Math.abs(d).toFixed(1)}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                  {sortedSections.length === 0 && (
                    <tr><td colSpan={9} className="muted small">No sections in scope for this period.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* ---------- Personnel table ---------- */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Personnel Performance</h3>
                <div className="card-sub">
                  Everyone on the active roster — including those with no records at all
                </div>
              </div>
            </div>
            <div className="toolbar">
              <FilterPills
                value={personFilter}
                onChange={setPersonFilter}
                options={[
                  { key: 'all', label: 'All', count: personCounts.all },
                  { key: 'missed', label: 'With misses', count: personCounts.missed, tone: 'red' },
                  { key: 'perfect', label: '100%', count: personCounts.perfect, tone: 'green' },
                  { key: 'nodata', label: 'No records', count: personCounts.nodata, tone: 'amber' },
                  { key: 'risk', label: 'At risk', count: personCounts.risk, tone: 'red' },
                ]}
              />
              <div className="grow" />
              <div className="row-flex gap-8 input-icon-wrap">
                <Icon name="search" size={16} />
                <input
                  className="input" placeholder="Search personnel…"
                  value={personSearch} onChange={(e) => setPersonSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="table-wrap table-scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <SortTh label="Personnel" k="name" sort={personSort} onSort={() => toggleSort(setPersonSort, personSort, 'name')} />
                    <th>Section</th>
                    <SortTh label="Submitted" k="submitted" sort={personSort} onSort={() => toggleSort(setPersonSort, personSort, 'submitted')} align="right" />
                    <SortTh label="Missed" k="missed" sort={personSort} onSort={() => toggleSort(setPersonSort, personSort, 'missed')} align="right" />
                    <SortTh label="Exempt" k="exempt" sort={personSort} onSort={() => toggleSort(setPersonSort, personSort, 'exempt')} align="right" />
                    <SortTh label="Pending" k="pending" sort={personSort} onSort={() => toggleSort(setPersonSort, personSort, 'pending')} align="right" />
                    <SortTh label="Compliance" k="rate" sort={personSort} onSort={() => toggleSort(setPersonSort, personSort, 'rate')} align="right" />
                    <th style={{ textAlign: 'right' }}>Streak</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPersonnel.slice(0, 200).map((p) => {
                    const st = streaks.get(p.id)
                    return (
                    <tr key={p.id} className={st?.atRisk ? 'row-risk' : ''}>
                      <td>
                        <div className="bold" style={{ fontSize: 13.5 }}>{p.name}</div>
                        <div className="muted small">{p.designation || '—'}</div>
                      </td>
                      <td className="small muted">{p.section || '—'}</td>
                      <td className="tnum" style={{ textAlign: 'right', color: 'var(--green-dark)', fontWeight: 700 }}>{p.submitted}</td>
                      <td className="tnum" style={{ textAlign: 'right' }}>
                        {p.missed > 0 ? <span className="badge b-red no-dot">{p.missed}</span> : <span className="muted">0</span>}
                      </td>
                      <td className="tnum" style={{ textAlign: 'right' }}>{p.exempt}</td>
                      <td className="tnum" style={{ textAlign: 'right' }}>
                        {p.pending > 0 ? <span className="badge b-amber no-dot">{p.pending}</span> : <span className="muted">0</span>}
                      </td>
                      <td style={{ textAlign: 'right', minWidth: 130 }}>
                        {p.required === 0 ? (
                          <span className="muted small">—</span>
                        ) : (
                          <div className="row-flex" style={{ justifyContent: 'flex-end', gap: 8 }}>
                            <div style={{ width: 54 }}>
                              <ProgressBar value={p.rate} color={rateTone(p.rate)} height={6} />
                            </div>
                            <span className="small bold tnum">{pct(p.rate)}</span>
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <span className={`streak ${st?.current >= 5 ? 'hot' : ''}`}>
                          {st?.current ? `${st.current}d` : '—'}
                        </span>
                      </td>
                    </tr>
                    )
                  })}
                  {filteredPersonnel.length === 0 && (
                    <tr><td colSpan={8} className="muted small">No personnel match this filter.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {filteredPersonnel.length > 200 && (
              <div className="card-pad muted small" style={{ borderTop: '1px solid var(--line-soft)' }}>
                Showing the first 200 of {filteredPersonnel.length}. Export to CSV for the full list.
              </div>
            )}
          </div>

          {/* ---------- Evaluator timeliness ---------- */}
          <div className="card mb" style={{ marginTop: 18 }}>
            <div className="card-header">
              <div>
                <h3 className="card-title">Evaluator Timeliness</h3>
                <div className="card-sub">
                  How promptly records were verified against the {settings.submission_deadline || '17:00'} deadline —
                  separates “personnel missed” from “evaluator marked late”
                </div>
              </div>
            </div>
            {timeliness.length === 0 ? (
              <EmptyState icon="clock" title="No verification timestamps" message="Records in this period have no verified-at timestamps yet." />
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Evaluator</th>
                      <th style={{ textAlign: 'right' }}>Records Marked</th>
                      <th style={{ textAlign: 'right' }}>On Time</th>
                      <th style={{ textAlign: 'right' }}>Median vs Deadline</th>
                      <th style={{ textAlign: 'right' }}>On-Time Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {timeliness.map((t) => (
                      <tr key={t.id}>
                        <td className="bold">{t.name}</td>
                        <td className="tnum" style={{ textAlign: 'right' }}>{t.marked}</td>
                        <td className="tnum" style={{ textAlign: 'right' }}>{t.onTime}</td>
                        <td style={{ textAlign: 'right' }}>
                          <span className={`badge ${t.medianDelay <= 0 ? 'b-green' : t.medianDelay <= 120 ? 'b-amber' : 'b-red'} no-dot`}>
                            {formatDelay(t.medianDelay)}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', minWidth: 140 }}>
                          <div className="row-flex" style={{ justifyContent: 'flex-end', gap: 8 }}>
                            <div style={{ width: 60 }}>
                              <ProgressBar value={t.onTimePct} color={rateTone(t.onTimePct)} height={6} />
                            </div>
                            <span className="small bold tnum">{Math.round(t.onTimePct)}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ---------- Method note ---------- */}
          <div className="alert alert-info mt">
            <Icon name="info" size={18} />
            <span>
              <b>How this is computed.</b> Compliance = Submitted ÷ (Total − Exempt) × 100. A period's
              denominator is <i>personnel × reporting days − exempt</i>, where a reporting day is any day in the
              range that has at least one record. Days with no records at all are ignored rather than counted
              as 0%, and totals are summed before dividing — never averaged — so busy days weigh more than quiet ones.
            </span>
          </div>
        </>
      )}
    </div>
  )
}

function SortTh({ label, k, sort, onSort, align = 'left' }) {
  const active = sort.key === k
  return (
    <th style={{ textAlign: align, cursor: 'pointer', userSelect: 'none' }} onClick={onSort}>
      <span className="th-sort" style={{ justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>
        {label}
        <span className={`sort-caret ${active ? 'on' : ''}`}>
          {active ? (sort.dir === 'desc' ? '▼' : '▲') : '⇅'}
        </span>
      </span>
    </th>
  )
}

function rangeDays(from, to) {
  const a = new Date(from + 'T00:00:00')
  const b = new Date(to + 'T00:00:00')
  return Math.max(0, Math.round((b - a) / 86400000) + 1)
}
