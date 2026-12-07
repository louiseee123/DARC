import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import {
  fetchSections, fetchPersonnel, fetchRecords, fetchAssignments, fetchProfiles,
} from '../lib/api'
import { todayStr, addDays, summarize, pct, formatDate, initials } from '../lib/utils'
import { StatCard, RingGauge, ProgressBar, Spinner, EmptyState, PageHeader, toast } from '../components/ui'
import { buildStreaks, atRiskList } from '../lib/analytics'
import { Icon } from '../components/icons'

function shortName(name) {
  const map = {
    'Research and Planning': 'Research & Planning',
    Operations: 'Operations',
    'Monitoring and Evaluation': 'M&E',
    'Emergency Operations Center': 'EOC',
    Administration: 'Administration',
  }
  return map[name] || name
}

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export function Dashboard({ user, go }) {
  const [date, setDate] = useState(todayStr())
  const [sections, setSections] = useState([])
  const [personnel, setPersonnel] = useState([])
  const [records, setRecords] = useState([])
  const [prevRecords, setPrevRecords] = useState([])
  const [windowRecords, setWindowRecords] = useState([])
  const [assignments, setAssignments] = useState([])
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      // One window fetch covers today, yesterday (trend) and the streak window.
      const [secs, pers, win, assigns, profs] = await Promise.all([
        fetchSections(),
        fetchPersonnel({ status: 'active' }),
        fetchRecords({ from: addDays(date, -20), to: date }),
        fetchAssignments(),
        fetchProfiles(),
      ])
      const recs = win.filter((r) => r.reporting_date === date)
      const prevs = win.filter((r) => r.reporting_date === addDays(date, -1))
      setSections(secs)
      setPersonnel(pers)
      setRecords(recs)
      setPrevRecords(prevs)
      setWindowRecords(win)
      setAssignments(assigns)
      setProfiles(profs)
    } catch (e) {
      toast(e.message || 'Failed to load dashboard data.', 'err')
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => { load() }, [load])

  const mySectionIds = useMemo(() => {
    if (user.role === 'admin') return null
    return assignments.filter((a) => a.evaluator_id === user.id).map((a) => a.section_id)
  }, [assignments, user])

  const visibleSections = useMemo(
    () => (mySectionIds ? sections.filter((s) => mySectionIds.includes(s.id)) : sections),
    [sections, mySectionIds]
  )

  const scopePersonnel = useMemo(
    () => (mySectionIds ? personnel.filter((p) => mySectionIds.includes(p.section_id)) : personnel),
    [personnel, mySectionIds]
  )
  const scopeRecords = useMemo(
    () => (mySectionIds ? records.filter((r) => mySectionIds.includes(r.section_id)) : records),
    [records, mySectionIds]
  )
  const scopePrev = useMemo(
    () => (mySectionIds ? prevRecords.filter((r) => mySectionIds.includes(r.section_id)) : prevRecords),
    [prevRecords, mySectionIds]
  )

  const overall = useMemo(() => summarize(scopeRecords, scopePersonnel.length), [scopeRecords, scopePersonnel])
  const prevOverall = useMemo(() => summarize(scopePrev, scopePersonnel.length), [scopePrev, scopePersonnel])

  const sectionStats = useMemo(
    () =>
      visibleSections.map((s) => {
        const pers = scopePersonnel.filter((p) => p.section_id === s.id)
        const recs = scopeRecords.filter((r) => r.section_id === s.id)
        const sum = summarize(recs, pers.length)
        const evaluators = assignments
          .filter((a) => a.section_id === s.id)
          .map((a) => profiles.find((p) => p.id === a.evaluator_id)?.full_name)
          .filter(Boolean)
        return { section: s, ...sum, evaluators }
      }),
    [visibleSections, scopePersonnel, scopeRecords, assignments, profiles]
  )

  const ranked = useMemo(() => [...sectionStats].sort((a, b) => b.rate - a.rate), [sectionStats])

  const chartData = sectionStats.map((s) => ({
    name: shortName(s.section.section_name),
    Submitted: s.submitted,
    'Not Submitted': s.notSubmitted,
    Exempt: s.exempt,
    Pending: s.pending,
  }))

  // Personnel who did not submit on the selected date.
  const nonSubmitters = useMemo(
    () =>
      scopeRecords
        .filter((r) => r.submission_status === 'not_submitted')
        .map((r) => ({
          name: r.personnel?.full_name || 'Unknown',
          section: r.sections?.section_name || '',
          designation: r.personnel?.designation || '',
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [scopeRecords]
  )

  const pendingPeople = useMemo(
    () =>
      scopePersonnel
        .filter((p) => !scopeRecords.some((r) => r.personnel_id === p.id))
        .map((p) => ({ name: p.full_name, section: p.sections?.section_name || '', designation: p.designation || '' })),
    [scopePersonnel, scopeRecords]
  )

  const windowScoped = useMemo(
    () => (mySectionIds ? windowRecords.filter((r) => mySectionIds.includes(r.section_id)) : windowRecords),
    [windowRecords, mySectionIds]
  )

  const streaks = useMemo(() => {
    const dates = [...new Set(windowScoped.map((r) => r.reporting_date))].sort()
    return buildStreaks(scopePersonnel, windowScoped, dates, 7)
  }, [windowScoped, scopePersonnel])

  const atRisk = useMemo(() => atRiskList(streaks), [streaks])

  const delta = useMemo(() => {
    if (!prevOverall.required && !prevOverall.total) return null
    const d = overall.rate - prevOverall.rate
    if (Math.abs(d) < 0.05) return { dir: 'flat', text: 'No change vs. previous day' }
    return {
      dir: d > 0 ? 'up' : 'down',
      text: `${Math.abs(d).toFixed(1)} pts vs. previous day`,
    }
  }, [overall, prevOverall])

  if (loading) return <Spinner />

  const firstName = (user.full_name || '').split(' ')[0]

  return (
    <div>
      <PageHeader
        eyebrow={new Date().toLocaleDateString('en-PH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        title={`${greeting()}, ${firstName}`}
        subtitle="Daily DARC submission compliance across CDRRMO sections. Compliance = Submitted ÷ (Total − Exempt)."
        actions={
          <>
            <div className="row-flex gap-8">
              <Icon name="calendar" size={17} />
              <input
                type="date"
                className="input"
                style={{ width: 'auto' }}
                value={date}
                max={todayStr()}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <button className="btn btn-outline" onClick={load}>
              <Icon name="refresh" size={16} /> Refresh
            </button>
            <button className="btn btn-primary" onClick={() => go('checklist')}>
              <Icon name="clipboard" size={16} /> Open Checklist
            </button>
          </>
        }
      />

      {/* Summary cards */}
      <div className="grid grid-5 mb">
        <StatCard icon="users" iconClass="navy" value={overall.total} label="Total Personnel" sub="Active roster" />
        <StatCard icon="check" iconClass="green" value={overall.submitted} label="Submitted" sub="DARC received" />
        <StatCard
          icon="x" iconClass="red" value={overall.notSubmitted} label="Not Submitted" sub="No DARC received"
        />
        <StatCard icon="ban" iconClass="gray" value={overall.exempt} label="Exempt" sub="Excluded from rate" />
        <StatCard
          icon="target" iconClass="orange" value={pct(overall.rate)} label="Compliance Rate"
          sub={`${overall.submitted} of ${overall.required} required`} trend={delta}
        />
      </div>

      {/* Gauge + section leaderboard */}
      <div className="grid grid-1-2 mb" style={{ alignItems: 'stretch' }}>
        <div className="card card-pad">
          <div className="row-flex spread" style={{ marginBottom: 14 }}>
            <div>
              <h3 className="card-title">Overall Compliance</h3>
              <div className="card-sub">{formatDate(date)}</div>
            </div>
          </div>
          <div style={{ display: 'grid', placeItems: 'center', padding: '8px 0 16px' }}>
            <RingGauge
              value={overall.rate}
              size={168}
              stroke={14}
              label={pct(overall.rate)}
              sub="Compliance"
            />
          </div>
          <div className="stack gap-8">
            <div className="row-flex spread">
              <span className="badge b-green">Submitted</span>
              <span className="bold tnum">{overall.submitted}</span>
            </div>
            <div className="row-flex spread">
              <span className="badge b-red">Not Submitted</span>
              <span className="bold tnum">{overall.notSubmitted}</span>
            </div>
            <div className="row-flex spread">
              <span className="badge b-amber">Pending</span>
              <span className="bold tnum">{overall.pending}</span>
            </div>
            <div className="row-flex spread">
              <span className="badge b-gray">Exempt</span>
              <span className="bold tnum">{overall.exempt}</span>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Section Compliance</h3>
              <div className="card-sub">Ranked from highest to lowest compliance today</div>
            </div>
            <div className="grow" />
            <button className="btn btn-ghost btn-sm" onClick={() => go('analytics')}>
              Analytics <Icon name="chart" size={14} />
            </button>
          </div>
          {ranked.length === 0 ? (
            <EmptyState
              icon="layers"
              title="No sections assigned"
              message="Ask the City DRRM Officer to assign sections to your account."
            />
          ) : (
            <div className="card-pad mini-bars">
              {ranked.map((s, i) => (
                <div key={s.section.id} className="mini-bar-row">
                  <div className="row-flex gap-8" style={{ minWidth: 0 }}>
                    <span className={`lr-rank ${i === 0 ? 'top' : ''}`}>{i + 1}</span>
                    <span className="mbr-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.section.section_name}
                    </span>
                  </div>
                  <span className="mbr-val" style={{ color: s.rate >= 90 ? 'var(--green-dark)' : s.rate >= 60 ? '#b45309' : 'var(--red-dark)' }}>
                    {pct(s.rate)}
                  </span>
                  <div className="mbr-track">
                    <ProgressBar value={s.rate} color={s.rate >= 90 ? 'green' : s.rate >= 60 ? 'amber' : 'red'} height={8} />
                    <div className="row-flex gap-8" style={{ marginTop: 6 }}>
                      <span className="small muted">
                        {s.submitted}/{s.required} submitted · {s.total} personnel
                      </span>
                      {s.evaluators.length > 0 && (
                        <span className="small muted" style={{ marginLeft: 'auto' }}>
                          {s.evaluators.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Chart */}
      <div className="card mb">
        <div className="card-header">
          <div>
            <h3 className="card-title">Daily Status by Section</h3>
            <div className="card-sub">Submitted vs. not submitted DARC reports per section</div>
          </div>
        </div>
        <div className="card-pad">
          {chartData.length === 0 ? (
            <EmptyState icon="chart" title="No sections to display" message="No sections are assigned to your account." />
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4eaf2" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6b7a90' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#6b7a90' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: '1px solid #e4eaf2', boxShadow: '0 12px 28px -14px rgba(10,27,64,.28)', fontSize: 12.5 }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12.5 }} />
                <Bar dataKey="Submitted" stackId="a" fill="#15a34a" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Not Submitted" stackId="a" fill="#dc2626" />
                <Bar dataKey="Exempt" stackId="a" fill="#94a3b8" />
                <Bar dataKey="Pending" stackId="a" fill="#f59e0b" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Who did not submit + pending + at risk */}
      <div className="grid grid-3">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Personnel Who Did Not Submit</h3>
              <div className="card-sub">{formatDate(date)}</div>
            </div>
            <div className="grow" />
            <span className="badge b-red no-dot">{nonSubmitters.length}</span>
          </div>
          {nonSubmitters.length === 0 ? (
            <EmptyState icon="check" title="Everyone submitted" message="No personnel are marked as not submitted for this date." />
          ) : (
            <div className="panel-scroll">
              {nonSubmitters.map((p, i) => (
                <div className="list-row" key={`${p.name}-${i}`}>
                  <div className="avatar sm orange">{initials(p.name)}</div>
                  <div className="lr-main">
                    <div className="lr-name">{p.name}</div>
                    <div className="lr-sub">{p.designation || p.section}</div>
                  </div>
                  <span className="chip">{p.section}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">At-Risk Personnel</h3>
              <div className="card-sub">3 or more misses in the last 7 reporting days</div>
            </div>
            <div className="grow" />
            <span className={`badge ${atRisk.length ? 'b-red' : 'b-green'} no-dot`}>{atRisk.length}</span>
          </div>
          {atRisk.length === 0 ? (
            <EmptyState icon="shield" title="No one at risk" message="Nobody has 3+ missed submissions in the recent window." />
          ) : (
            <div className="panel-scroll">
              {atRisk.map((p) => (
                <div className="list-row" key={p.id}>
                  <div className="avatar sm orange">{initials(p.name)}</div>
                  <div className="lr-main">
                    <div className="lr-name">{p.name}</div>
                    <div className="lr-sub">{p.section}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="badge b-red no-dot">{p.recentMisses} missed</div>
                    <div className="lr-sub" style={{ marginTop: 3 }}>streak {p.current}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Awaiting Verification</h3>
              <div className="card-sub">Not yet marked by an evaluator</div>
            </div>
            <div className="grow" />
            <span className="badge b-amber no-dot">{pendingPeople.length}</span>
          </div>
          {pendingPeople.length === 0 ? (
            <EmptyState icon="check" title="Nothing pending" message="All personnel have a recorded status for this date." />
          ) : (
            <div className="panel-scroll">
              {pendingPeople.map((p, i) => (
                <div className="list-row" key={`${p.name}-${i}`}>
                  <div className="avatar sm">{initials(p.name)}</div>
                  <div className="lr-main">
                    <div className="lr-name">{p.name}</div>
                    <div className="lr-sub">{p.designation || p.section}</div>
                  </div>
                  <span className="badge b-amber no-dot">Pending</span>
                </div>
              ))}
            </div>
          )}
          <div className="card-pad" style={{ borderTop: '1px solid var(--line-soft)', marginTop: 'auto' }}>
            <button className="btn btn-outline btn-block" onClick={() => go('checklist')}>
              <Icon name="clipboard" size={15} /> Go to Daily Checklist
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
