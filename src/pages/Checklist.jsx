import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchSections, fetchPersonnel, fetchRecords, fetchAssignments, fetchSettings,
  saveRecord, deleteRecord,
} from '../lib/api'
import {
  todayStr, summarize, pct, formatDate, formatTime, EXEMPT_REASONS, initials,
} from '../lib/utils'
import {
  Spinner, EmptyState, Confirm, toast, PageHeader, FilterPills, ProgressBar,
} from '../components/ui'
import { Icon } from '../components/icons'
import { queueSave, flushQueue, subscribeQueue, isNetworkError } from '../lib/offline'

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ))
}

const STATUS_TONE = {
  submitted: 'st-green',
  not_submitted: 'st-red',
  exempt: 'st-gray',
  pending: 'st-amber',
}

function ChecklistRow({ index, person, record, sectionId, date, evaluator, isAdmin, onSaved, onDeleted }) {
  const [status, setStatus] = useState(record?.submission_status || 'pending')
  const [reason, setReason] = useState(record?.exemption_reason || '')
  const [remarks, setRemarks] = useState(record?.remarks || '')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    setStatus(record?.submission_status || 'pending')
    setReason(record?.exemption_reason || '')
    setRemarks(record?.remarks || '')
  }, [record])

  async function persist(newStatus, newReason, newRemarks) {
    const payload = {
      person,
      sectionId,
      date,
      status: newStatus,
      exemptionReason: newReason,
      remarks: newRemarks,
      evaluator,
    }
    setSaving(true)
    try {
      await saveRecord(payload)
      toast(`${person.full_name} — ${newStatus === 'not_submitted' ? 'Not Submitted' : newStatus}.`)
      onSaved()
    } catch (e) {
      if (isNetworkError(e)) {
        const n = queueSave(payload)
        toast(`${person.full_name} saved offline — ${n} change(s) will sync.`, 'warn')
        onSaved()
      } else {
        toast(e.message || 'Failed to save record.', 'err')
      }
    } finally {
      setSaving(false)
    }
  }

  function pickStatus(s) {
    if (s === 'pending') return
    setStatus(s)
    if (s === 'exempt') {
      if (reason) persist('exempt', reason, remarks)
      return
    }
    persist(s, '', remarks)
  }

  function saveRemarks() {
    if (status === 'pending') return
    if ((record?.remarks || '') === remarks) return
    persist(status, reason, remarks)
  }

  function changeReason(r) {
    setReason(r)
    if (status === 'exempt' && r) persist('exempt', r, remarks)
  }

  return (
    <tr className={person.employment_status !== 'active' ? 'row-muted' : ''}>
      <td>
        <div className="row-flex" style={{ gap: 12 }}>
          <div className={`avatar ${status === 'not_submitted' ? 'orange' : ''}`}>{initials(person.full_name)}</div>
          <div>
            <div className="person-name">{person.full_name}</div>
            <div className="muted small">{person.designation || '—'}</div>
          </div>
        </div>
      </td>
      <td>
        <div className="row-flex gap-8">
          <select
            className={`select status-select ${STATUS_TONE[status]}`}
            value={status}
            onChange={(e) => pickStatus(e.target.value)}
            disabled={saving}
          >
            <option value="pending">— Select status —</option>
            <option value="submitted">Submitted</option>
            <option value="not_submitted">Not Submitted</option>
            <option value="exempt">Exempt</option>
          </select>
          {saving && <span className="saving-dot" title="Saving…" />}
        </div>

        {status === 'exempt' && (
          <div style={{ marginTop: 8 }}>
            <select
              className="select"
              style={{ padding: '6px 30px 6px 10px', fontSize: 12.5 }}
              value={reason}
              onChange={(e) => changeReason(e.target.value)}
              disabled={saving}
            >
              <option value="">Select reason…</option>
              {EXEMPT_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        )}
      </td>
      <td>
        <input
          className="input"
          style={{ padding: '7px 10px', fontSize: 12.5 }}
          placeholder="Add remarks…"
          value={remarks}
          disabled={saving}
          onChange={(e) => setRemarks(e.target.value)}
          onBlur={saveRemarks}
        />
      </td>
      <td className="small">
        {record?.verified_at ? (
          <>
            <div className="bold" style={{ fontSize: 12.5 }}>{record.profiles?.full_name || '—'}</div>
            <div className="muted">
              {formatDate(record.reporting_date)} · {formatTime(record.verified_at)}
            </div>
          </>
        ) : (
          <span className="badge b-amber no-dot">Not verified</span>
        )}
        {isAdmin && record && (
          <button
            className="icon-btn"
            style={{ marginTop: 6 }}
            title="Delete record (admin correction)"
            onClick={() => setConfirmDelete(true)}
          >
            <Icon name="trash" size={14} />
          </button>
        )}
      </td>
      {confirmDelete && (
        <Confirm
          title="Delete DARC Record"
          message={`Delete the record for ${person.full_name} on ${formatDate(date)}? This cannot be undone.`}
          confirmLabel="Delete Record"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await deleteRecord(record, evaluator)
              toast('Record deleted.')
              setConfirmDelete(false)
              onDeleted()
            } catch (e) {
              toast(e.message || 'Failed to delete record.', 'err')
            }
          }}
        />
      )}
    </tr>
  )
}

export function Checklist({ user }) {
  const [date, setDate] = useState(todayStr())
  const [sections, setSections] = useState([])
  const [sectionId, setSectionId] = useState('')
  const [personnel, setPersonnel] = useState([])
  const [records, setRecords] = useState([])
  const [settings, setSettings] = useState({})
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [queued, setQueued] = useState(0)

  const loadMeta = useCallback(async () => {
    try {
      const [secs, assigns, sett] = await Promise.all([
        fetchSections(),
        fetchAssignments(),
        fetchSettings(),
      ])
      setSettings(sett)
      let visible = secs
      if (user.role !== 'admin') {
        const mine = assigns.filter((a) => a.evaluator_id === user.id).map((a) => a.section_id)
        visible = secs.filter((s) => mine.includes(s.id))
      }
      setSections(visible)
      if (!sectionId && visible.length) setSectionId(visible[0].id)
      else if (sectionId && !visible.some((s) => s.id === sectionId) && visible.length) {
        setSectionId(visible[0].id)
      }
    } catch (e) {
      toast(e.message || 'Failed to load sections.', 'err')
    }
  }, [user, sectionId])

  const loadData = useCallback(async () => {
    if (!sectionId) return
    setLoading(true)
    try {
      const [pers, recs] = await Promise.all([
        fetchPersonnel({ sectionId, status: 'active' }),
        fetchRecords({ date, sectionId }),
      ])
      setPersonnel(pers)
      setRecords(recs)
    } catch (e) {
      toast(e.message || 'Failed to load checklist.', 'err')
    } finally {
      setLoading(false)
    }
  }, [sectionId, date])

  useEffect(() => { loadMeta() }, [loadMeta])
  useEffect(() => { loadData() }, [loadData])

  // Offline queue: watch length, replay when back online or refocused.
  useEffect(() => subscribeQueue(setQueued), [])

  useEffect(() => {
    async function sync() {
      const { synced } = await flushQueue((item) => saveRecord(item))
      if (synced > 0) {
        toast(`${synced} offline change(s) synced.`)
        loadData()
      }
    }
    const onOnline = () => sync()
    const onFocus = () => { if (navigator.onLine) sync() }
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onFocus)
    if (navigator.onLine) sync()
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onFocus)
    }
  }, [loadData])

  const rows = useMemo(() => {
    const byPerson = {}
    records.forEach((r) => (byPerson[r.personnel_id] = r))
    return personnel.map((p) => ({ person: p, record: byPerson[p.id] || null }))
  }, [personnel, records])

  const summary = useMemo(() => summarize(records, personnel.length), [records, personnel])

  const counts = useMemo(() => {
    const c = { all: rows.length, submitted: 0, not_submitted: 0, exempt: 0, pending: 0 }
    rows.forEach(({ record }) => {
      const st = record?.submission_status || 'pending'
      c[st] = (c[st] || 0) + 1
    })
    return c
  }, [rows])

  const filtered = useMemo(() => {
    return rows.filter(({ person, record }) => {
      const st = record?.submission_status || 'pending'
      if (statusFilter !== 'all' && st !== statusFilter) return false
      if (search && !person.full_name.toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
  }, [rows, search, statusFilter])

  const unmarked = useMemo(() => rows.filter(({ record }) => !record), [rows])

  async function markAllSubmitted() {
    if (unmarked.length === 0) return
    setBulkBusy(true)
    try {
      for (const { person } of unmarked) {
        await saveRecord({
          person,
          sectionId,
          date,
          status: 'submitted',
          exemptionReason: '',
          remarks: '',
          evaluator: user,
        })
      }
      toast(`${unmarked.length} personnel marked as Submitted.`)
      loadData()
    } catch (e) {
      toast(e.message || 'Bulk update failed.', 'err')
    } finally {
      setBulkBusy(false)
    }
  }

  // Paper fallback: a blank form with the official header, for field use when
  // there is no connectivity for the digital checklist.
  function printBlankChecklist() {
    if (personnel.length === 0) return toast('No personnel in this section to print.', 'err')
    const win = window.open('', '_blank')
    if (!win) return toast('Please allow popups to print.', 'err')
    const rows = personnel
      .map(
        (p, i) => `<tr>
          <td class="c">${i + 1}</td>
          <td><b>${escapeHtml(p.full_name)}</b><div class="d">${escapeHtml(p.designation || '')}</div></td>
          <td class="c">&#9744;</td><td class="c">&#9744;</td><td class="c">&#9744;</td>
          <td></td>
        </tr>`
      )
      .join('')
    const blanks = Array.from({ length: 4 })
      .map(
        (_, i) => `<tr><td class="c">${personnel.length + i + 1}</td><td></td>
        <td class="c">&#9744;</td><td class="c">&#9744;</td><td class="c">&#9744;</td><td></td></tr>`
      )
      .join('')

    win.document.write(`<html><head><title>DARC Checklist — ${escapeHtml(sectionName)}</title><style>
      body{font-family:Arial,sans-serif;margin:30px;color:#0f172a;font-size:12px}
      .hd{display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #0d2a5c;padding-bottom:10px}
      .hd img{width:62px;height:62px;object-fit:contain}
      .hd .t{text-align:center;line-height:1.35}
      .l1{font-size:14px;font-weight:bold}.l2,.l3{font-size:12px}.l4{font-size:12.5px;font-weight:bold;color:#0d2a5c}
      h2{text-align:center;font-size:15px;margin:14px 0 2px}
      .meta{text-align:center;color:#475569;margin-bottom:12px;font-size:11.5px}
      table{width:100%;border-collapse:collapse}
      th{background:#0d2a5c;color:#fff;padding:7px;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em}
      td{border:1px solid #cbd5e1;padding:8px 7px;height:26px}
      td.c{text-align:center}
      .d{font-size:9.5px;color:#64748b;margin-top:2px}
      .foot{display:flex;justify-content:space-between;margin-top:26px;font-size:11px}
      .sig{border-top:1px solid #0f172a;padding-top:4px;width:200px;text-align:center}
      .legend{margin-top:10px;font-size:10.5px;color:#475569}
    </style></head><body>
      <div class="hd">
        <img src="/assets/toledo-seal.png" />
        <div class="t"><div class="l1">Republic of the Philippines</div><div class="l2">Province of Cebu</div>
        <div class="l3">City of Toledo</div><div class="l4">City Disaster Risk Reduction and Management Office</div></div>
        <img src="/assets/cdrrmo-logo-transparent.png" />
      </div>
      <h2>DAILY DARC SUBMISSION CHECKLIST</h2>
      <div class="meta">${escapeHtml(sectionName)} &nbsp;·&nbsp; ${escapeHtml(formatDate(date))} &nbsp;·&nbsp; Deadline ${escapeHtml(deadline)}</div>
      <table>
        <thead><tr>
          <th style="width:36px">No.</th><th>Personnel / Designation</th>
          <th style="width:70px">Submitted</th><th style="width:80px">Not Submitted</th>
          <th style="width:60px">Exempt</th><th style="width:180px">Remarks</th>
        </tr></thead>
        <tbody>${rows}${blanks}</tbody>
      </table>
      <div class="legend">Legend: tick the applicable box per personnel. Exempt personnel are excluded from the compliance denominator.</div>
      <div class="foot">
        <div>Prepared by: <span class="sig" style="display:inline-block;border:none;border-bottom:1px solid #0f172a;width:180px"></span></div>
        <div class="sig">Evaluator — Signature over Printed Name</div>
      </div>
      <div class="foot" style="margin-top:26px">
        <div></div><div class="sig">City DRRM Officer</div>
      </div>
    </body></html>`)
    win.document.close()
    setTimeout(() => { win.focus(); win.print() }, 400)
  }

  const deadline = settings.submission_deadline || '17:00'
  const now = new Date()
  const [dh, dm] = deadline.split(':').map(Number)
  const pastDeadline =
    date === todayStr() && (now.getHours() > dh || (now.getHours() === dh && now.getMinutes() > dm))

  const sectionName = sections.find((s) => s.id === sectionId)?.section_name || ''

  return (
    <div>
      <PageHeader
        eyebrow="Daily Monitoring"
        title="Daily DARC Checklist"
        subtitle={`${formatDate(date)}${sectionName ? ` · ${sectionName}` : ''} · Deadline ${deadline}. Changes save automatically.`}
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
            <select className="select" style={{ width: 'auto' }} value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
              {sections.length === 0 && <option value="">No sections</option>}
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.section_name}</option>
              ))}
            </select>
            <button className="btn btn-outline" onClick={printBlankChecklist} title="Print a blank paper form">
              <Icon name="printer" size={15} /> Blank form
            </button>
          </>
        }
      />

      {/* Sticky progress / bulk action bar */}
      {personnel.length > 0 && (
        <div className="action-bar">
          <div className="ab-progress">
            <div className="row-flex spread" style={{ marginBottom: 6 }}>
              <span className="bold small">
                {summary.submitted} of {summary.required} required submitted
              </span>
              <span className="ab-meta">{pct(summary.rate)} compliance</span>
            </div>
            <ProgressBar
              value={summary.rate}
              color={summary.rate >= 90 ? 'green' : summary.rate >= 60 ? 'amber' : 'red'}
              height={9}
            />
          </div>
          <div className="row-flex gap-8">
            <span className="chip"><span className="badge b-green no-dot">Submitted</span> {summary.submitted}</span>
            <span className="chip"><span className="badge b-red no-dot">Missed</span> {summary.notSubmitted}</span>
            <span className="chip"><span className="badge b-amber no-dot">Pending</span> {summary.pending}</span>
            <span className="chip"><span className="badge b-gray no-dot">Exempt</span> {summary.exempt}</span>
          </div>
          {queued > 0 && (
            <span className="badge b-amber no-dot" title="Changes waiting to sync">
              {queued} queued offline
            </span>
          )}
          {unmarked.length > 0 && (
            <button className="btn btn-primary btn-sm" onClick={markAllSubmitted} disabled={bulkBusy}>
              <Icon name="check" size={15} />
              {bulkBusy ? 'Applying…' : `Mark ${unmarked.length} remaining as Submitted`}
            </button>
          )}
        </div>
      )}

      {pastDeadline && summary.pending > 0 && (
        <div className="alert alert-warn mb">
          <Icon name="clock" size={18} />
          <span>
            The submission deadline ({deadline}) has passed. {summary.pending} personnel are still
            pending verification for today.
          </span>
        </div>
      )}

      {/* Filters */}
      <div className="card mb">
        <div className="toolbar" style={{ borderBottom: 'none' }}>
          <FilterPills
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { key: 'all', label: 'All', count: counts.all },
              { key: 'submitted', label: 'Submitted', count: counts.submitted, tone: 'green' },
              { key: 'not_submitted', label: 'Not Submitted', count: counts.not_submitted, tone: 'red' },
              { key: 'pending', label: 'Pending', count: counts.pending, tone: 'amber' },
              { key: 'exempt', label: 'Exempt', count: counts.exempt, tone: 'gray' },
            ]}
          />
          <div className="grow" />
          <div className="row-flex gap-8 input-icon-wrap">
            <Icon name="search" size={16} />
            <input
              className="input search"
              placeholder="Search personnel…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Checklist table */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Personnel — {sectionName || 'No section'}</h3>
            <div className="card-sub">
              {personnel.length} active personnel · {formatDate(date)}
            </div>
          </div>
        </div>
        {loading ? (
          <Spinner />
        ) : personnel.length === 0 ? (
          <EmptyState
            icon="users"
            title="No active personnel in this section"
            message="Add personnel from Personnel Management so they appear in the daily checklist."
          />
        ) : filtered.length === 0 ? (
          <EmptyState icon="search" title="No matching personnel" message="Try a different search or status filter." />
        ) : (
          <div className="table-wrap">
            <table className="tbl checklist-tbl">
              <thead>
                <tr>
                  <th>Personnel</th>
                  <th>Status</th>
                  <th>Remarks</th>
                  <th>Verified</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ person, record }, i) => (
                  <ChecklistRow
                    key={person.id}
                    index={i}
                    person={person}
                    record={record}
                    sectionId={sectionId}
                    date={date}
                    evaluator={user}
                    isAdmin={user.role === 'admin'}
                    onSaved={loadData}
                    onDeleted={loadData}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
