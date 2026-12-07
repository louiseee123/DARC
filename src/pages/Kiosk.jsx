import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchSections, fetchPersonnel, fetchRecords, fetchAssignments } from '../lib/api'
import { todayStr, formatDate, pct, initials, summarize } from '../lib/utils'
import { Icon } from '../components/icons'
import { RingGauge } from '../components/ui'
import { rateTone } from '../lib/analytics'

const REFRESH_MS = 30000

export function Kiosk({ user, onExit }) {
  const [now, setNow] = useState(new Date())
  const [sections, setSections] = useState([])
  const [personnel, setPersonnel] = useState([])
  const [records, setRecords] = useState([])
  const [deadline, setDeadline] = useState('17:00')
  const [lastSync, setLastSync] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [secs, pers, recs, assigns, settings] = await Promise.all([
        fetchSections(),
        fetchPersonnel({ status: 'active' }),
        fetchRecords({ date: todayStr() }),
        fetchAssignments(),
        supabase.from('system_settings').select('setting_key, setting_value'),
      ])
      let visible = secs.filter((s) => s.status === 'active')
      if (user.role !== 'admin') {
        const mine = (assigns || []).filter((a) => a.evaluator_id === user.id).map((a) => a.section_id)
        visible = visible.filter((s) => mine.includes(s.id))
      }
      const ids = visible.map((s) => s.id)
      setSections(visible)
      setPersonnel(pers.filter((p) => ids.includes(p.section_id)))
      setRecords(recs.filter((r) => ids.includes(r.section_id)))

      const dl = (settings.data || []).find((s) => s.setting_key === 'submission_deadline')
      if (dl?.setting_value) setDeadline(dl.setting_value)
      setLastSync(new Date())
      setError('')
    } catch (e) {
      setError(e.message || 'Connection lost — retrying…')
    }
  }, [user])

  useEffect(() => {
    load()
    const t = setInterval(load, REFRESH_MS)
    return () => clearInterval(t)
  }, [load])

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const overall = useMemo(() => summarize(records, personnel.length), [records, personnel])

  const cards = useMemo(
    () =>
      sections
        .map((s) => {
          const pers = personnel.filter((p) => p.section_id === s.id)
          const recs = records.filter((r) => r.section_id === s.id)
          return { section: s, ...summarize(recs, pers.length) }
        })
        .sort((a, b) => b.rate - a.rate),
    [sections, personnel, records]
  )

  const missing = useMemo(
    () =>
      records
        .filter((r) => r.submission_status === 'not_submitted')
        .map((r) => ({ name: r.personnel?.full_name || 'Unknown', section: r.sections?.section_name || '' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [records]
  )

  const pending = useMemo(() => {
    const marked = new Set(records.map((r) => r.personnel_id))
    return personnel
      .filter((p) => !marked.has(p.id))
      .map((p) => ({ name: p.full_name, section: p.sections?.section_name || '' }))
  }, [personnel, records])

  const [dh, dm] = String(deadline).split(':').map(Number)
  const deadlinePassed = now.getHours() > dh || (now.getHours() === dh && now.getMinutes() >= dm)

  return (
    <div className="kiosk">
      <header className="kiosk-head">
        <div className="row-flex" style={{ gap: 16 }}>
          <img src="/assets/toledo-seal.png" alt="City of Toledo" className="kiosk-logo" />
          <img src="/assets/cdrrmo-logo-transparent.png" alt="CDRRMO" className="kiosk-logo" />
          <div>
            <div className="kiosk-eyebrow">City Disaster Risk Reduction and Management Office</div>
            <div className="kiosk-title">Daily DARC Submission Board</div>
          </div>
        </div>
        <div className="kiosk-right">
          <div className="kiosk-clock">
            {now.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })}
            <span className="kiosk-sec">{String(now.getSeconds()).padStart(2, '0')}</span>
          </div>
          <div className="kiosk-date">{formatDate(todayStr())} · Deadline {deadline}</div>
          <div className={`kiosk-live ${error ? 'err' : ''}`}>
            <span className="pulse-dot" />
            {error ? 'Reconnecting…' : deadlinePassed ? 'Deadline passed' : 'Live'}
            {lastSync && !error && <span className="kiosk-sync">synced {lastSync.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })}</span>}
          </div>
        </div>
      </header>

      <div className="kiosk-hero">
        <RingGauge value={overall.rate} size={230} stroke={18} label={pct(overall.rate)} sub="Overall compliance" />
        <div className="kiosk-tiles">
          <div className="ktile">
            <div className="ktile-n">{overall.total}</div>
            <div className="ktile-l">Personnel</div>
          </div>
          <div className="ktile ok">
            <div className="ktile-n">{overall.submitted}</div>
            <div className="ktile-l">Submitted</div>
          </div>
          <div className="ktile bad">
            <div className="ktile-n">{overall.notSubmitted}</div>
            <div className="ktile-l">Not Submitted</div>
          </div>
          <div className="ktile warn">
            <div className="ktile-n">{overall.pending}</div>
            <div className="ktile-l">Pending</div>
          </div>
          <div className="ktile mute">
            <div className="ktile-n">{overall.exempt}</div>
            <div className="ktile-l">Exempt</div>
          </div>
        </div>
      </div>

      <div className="kiosk-grid">
        <div className="kiosk-sections">
          {cards.length === 0 && <div className="kiosk-empty">No active sections to display.</div>}
          {cards.map((c) => (
            <div key={c.section.id} className={`kiosk-section t-${rateTone(c.rate)}`}>
              <div className="ks-top">
                <div className="ks-name">{c.section.section_name}</div>
                <div className="ks-rate">{pct(c.rate)}</div>
              </div>
              <div className="ks-bar">
                <span style={{ width: `${Math.min(100, c.rate)}%` }} />
              </div>
              <div className="ks-meta">
                <span>{c.submitted}/{c.required} submitted</span>
                <span>{c.notSubmitted} missed</span>
                <span>{c.pending} pending</span>
              </div>
            </div>
          ))}
        </div>

        <aside className="kiosk-side">
          <div className="kiosk-panel">
            <div className="kp-head bad">Not Submitted ({missing.length})</div>
            <div className="kp-list">
              {missing.length === 0 && <div className="kp-empty">None — everyone submitted.</div>}
              {missing.map((m, i) => (
                <div className="kp-row" key={`${m.name}-${i}`}>
                  <span className="avatar sm orange">{initials(m.name)}</span>
                  <div>
                    <div className="kp-name">{m.name}</div>
                    <div className="kp-sub">{m.section}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="kiosk-panel">
            <div className="kp-head warn">Awaiting Verification ({pending.length})</div>
            <div className="kp-list">
              {pending.length === 0 && <div className="kp-empty">All records are marked.</div>}
              {pending.map((m, i) => (
                <div className="kp-row" key={`${m.name}-${i}`}>
                  <span className="avatar sm">{initials(m.name)}</span>
                  <div>
                    <div className="kp-name">{m.name}</div>
                    <div className="kp-sub">{m.section}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      <button className="kiosk-exit" onClick={onExit} title="Exit kiosk mode">
        <Icon name="x" size={16} /> Exit
      </button>
    </div>
  )
}
