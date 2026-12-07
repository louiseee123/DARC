import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchSections, fetchPersonnel, fetchAssignments, fetchProfiles,
  savePersonnel, setPersonnelStatus, transferPersonnel, fetchTransfers,
} from '../lib/api'
import { formatDate, initials, todayStr } from '../lib/utils'
import {
  StatusBadge, Spinner, EmptyState, Modal, Confirm, toast, PageHeader, FilterPills,
} from '../components/ui'
import { Icon } from '../components/icons'

function PersonnelForm({ initial, sections, onClose, onSaved, user }) {
  const [form, setForm] = useState({
    id: initial?.id || null,
    full_name: initial?.full_name || '',
    employee_id: initial?.employee_id || '',
    designation: initial?.designation || '',
    section_id: initial?.section_id || sections[0]?.id || '',
    employment_status: initial?.employment_status || 'active',
  })
  const [busy, setBusy] = useState(false)
  const [idOverride, setIdOverride] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!form.full_name.trim()) return toast('Full name is required.', 'err')
    if (!form.section_id) return toast('Please select a section.', 'err')
    setBusy(true)
    try {
      const saved = await savePersonnel(
        // Editing without touching the ID must not send it, so the existing
        // generated value is left untouched.
        initial && !idOverride ? { ...form, employee_id: '' } : form,
        user
      )
      toast(
        initial
          ? 'Personnel updated.'
          : `Personnel added${saved?.employee_id ? ` · ID ${saved.employee_id}` : ''}.`
      )
      onSaved()
      onClose()
    } catch (err) {
      toast(err.message || 'Failed to save personnel.', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="field">
        <label>Full Name *</label>
        <input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required placeholder="e.g. Juan Dela Cruz" />
      </div>
      <div className="grid grid-2" style={{ gap: 14 }}>
        <div className="field">
          <label>Employee ID</label>
          {form.id && !idOverride ? (
            <div className="auto-id">
              <span className="auto-id-value">{initial?.employee_id || '—'}</span>
              <button type="button" className="auto-id-link" onClick={() => setIdOverride(true)}>
                Override
              </button>
            </div>
          ) : (
            <input
              className="input"
              value={form.employee_id}
              onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
              placeholder={form.id ? initial?.employee_id || 'Manual ID' : 'Auto — CDRRMO-0001'}
            />
          )}
          <div className="hint">
            {form.id && !idOverride
              ? 'Generated automatically. Use Override only to correct a mistake.'
              : 'Leave blank to auto-generate the next number.'}
          </div>
        </div>
        <div className="field">
          <label>Designation / Position</label>
          <input className="input" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="Optional" />
        </div>
      </div>
      <div className="grid grid-2" style={{ gap: 14 }}>
        <div className="field">
          <label>Assigned Section *</label>
          <select className="select" value={form.section_id} onChange={(e) => setForm({ ...form, section_id: e.target.value })} required>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.section_name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Employment Status</label>
          <select className="select" value={form.employment_status} onChange={(e) => setForm({ ...form, employment_status: e.target.value })}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>
      <div className="modal-footer" style={{ border: 'none', padding: '10px 0 0', background: 'none' }}>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : initial ? 'Save Changes' : 'Add Personnel'}
        </button>
      </div>
    </form>
  )
}

function TransferForm({ person, sections, onClose, onSaved }) {
  const [toSection, setToSection] = useState('')
  const [effectiveDate, setEffectiveDate] = useState(todayStr())
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const options = sections.filter((s) => s.id !== person.section_id)

  async function submit(e) {
    e.preventDefault()
    if (!toSection) return toast('Choose the destination section.', 'err')
    setBusy(true)
    try {
      await transferPersonnel({
        personnelId: person.id,
        toSectionId: toSection,
        effectiveDate,
        note: note.trim() || null,
      })
      toast(`${person.full_name} transferred.`)
      onSaved()
      onClose()
    } catch (err) {
      toast(err.message || 'Transfer failed.', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="kv" style={{ marginBottom: 14 }}>
        <span className="k">Personnel</span>
        <span className="v">{person.full_name}</span>
      </div>
      <div className="kv" style={{ marginBottom: 14 }}>
        <span className="k">Current section</span>
        <span className="v">{person.sections?.section_name || '—'}</span>
      </div>

      <div className="field">
        <label>Transfer to *</label>
        <select className="select" value={toSection} onChange={(e) => setToSection(e.target.value)} required>
          <option value="">Select destination section…</option>
          {options.map((s) => (
            <option key={s.id} value={s.id}>{s.section_name}</option>
          ))}
        </select>
        {options.length === 0 && <div className="hint">There is no other section to transfer to.</div>}
      </div>

      <div className="field">
        <label>Effective date</label>
        <input
          type="date" className="input" style={{ width: 180 }}
          value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)}
        />
        <div className="hint">Past DARC records stay filed under the old section.</div>
      </div>

      <div className="field">
        <label>Reason / note</label>
        <input
          className="input" value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Reassignment per Office Order No. 12"
        />
      </div>

      <div className="modal-footer" style={{ border: 'none', padding: '10px 0 0', background: 'none' }}>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy || options.length === 0}>
          {busy ? 'Transferring…' : 'Confirm Transfer'}
        </button>
      </div>
    </form>
  )
}

function TransferHistory({ person, onClose }) {
  const [rows, setRows] = useState(null)

  useEffect(() => {
    fetchTransfers(person.id)
      .then(setRows)
      .catch((e) => { toast(e.message || 'Failed to load transfer history.', 'err'); setRows([]) })
  }, [person.id])

  return (
    <div>
      {rows === null ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState icon="history" title="No transfers yet" message="This personnel has stayed in their original section." />
      ) : (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Effective</th><th>From</th><th>To</th><th>Note</th><th>Moved by</th></tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td className="bold">{formatDate(t.effective_date)}</td>
                  <td className="small">{t.from_section?.section_name || '—'}</td>
                  <td className="small">{t.to_section?.section_name || '—'}</td>
                  <td className="small muted">{t.note || '—'}</td>
                  <td className="small">{t.profiles?.full_name || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="modal-footer" style={{ border: 'none', padding: '14px 0 0', background: 'none' }}>
        <button className="btn btn-outline" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

export function Personnel({ user }) {
  const [sections, setSections] = useState([])
  const [personnel, setPersonnel] = useState([])
  const [assignments, setAssignments] = useState([])
  const [profiles, setProfiles] = useState([])
  const [search, setSearch] = useState('')
  const [sectionFilter, setSectionFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [toggling, setToggling] = useState(null)
  const [transferring, setTransferring] = useState(null)
  const [historyFor, setHistoryFor] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [secs, pers, assigns, profs] = await Promise.all([
        fetchSections(), fetchPersonnel(), fetchAssignments(), fetchProfiles(),
      ])
      setSections(secs)
      setPersonnel(pers)
      setAssignments(assigns)
      setProfiles(profs)
    } catch (e) {
      toast(e.message || 'Failed to load personnel.', 'err')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const evaluatorFor = (sectionId) =>
    assignments
      .filter((a) => a.section_id === sectionId)
      .map((a) => profiles.find((p) => p.id === a.evaluator_id)?.full_name)
      .filter(Boolean) || []

  // Evaluators may only manage personnel in their assigned sections.
  const mySectionIds = useMemo(() => {
    if (user.role === 'admin') return null
    return assignments.filter((a) => a.evaluator_id === user.id).map((a) => a.section_id)
  }, [assignments, user])

  const visibleSections = useMemo(
    () => (mySectionIds ? sections.filter((s) => mySectionIds.includes(s.id)) : sections),
    [sections, mySectionIds]
  )

  const scope = useMemo(
    () => (mySectionIds ? personnel.filter((p) => mySectionIds.includes(p.section_id)) : personnel),
    [personnel, mySectionIds]
  )

  const counts = useMemo(() => ({
    all: scope.length,
    active: scope.filter((p) => p.employment_status === 'active').length,
    inactive: scope.filter((p) => p.employment_status !== 'active').length,
  }), [scope])

  const filtered = useMemo(
    () =>
      scope.filter((p) => {
        if (sectionFilter !== 'all' && p.section_id !== sectionFilter) return false
        if (statusFilter === 'active' && p.employment_status !== 'active') return false
        if (statusFilter === 'inactive' && p.employment_status === 'active') return false
        if (search && !p.full_name.toLowerCase().includes(search.toLowerCase())) return false
        return true
      }),
    [scope, search, sectionFilter, statusFilter]
  )

  return (
    <div>
      <PageHeader
        eyebrow="Roster"
        title="Personnel Management"
        subtitle="Personnel in each section appear automatically in the daily DARC checklist."
        actions={
          <button className="btn btn-primary" onClick={() => { setEditing(null); setFormOpen(true) }}>
            <Icon name="plus" size={16} /> Add Personnel
          </button>
        }
      />

      <div className="grid grid-3 mb">
        <div className="card stat-card">
          <div className="stat-ico navy"><Icon name="users" size={22} /></div>
          <div className="stat-main">
            <div className="stat-value">{counts.all}</div>
            <div className="stat-label">Total Personnel</div>
            <div className="stat-sub">Across {visibleSections.length} section(s)</div>
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-ico green"><Icon name="check" size={22} /></div>
          <div className="stat-main">
            <div className="stat-value">{counts.active}</div>
            <div className="stat-label">Active</div>
            <div className="stat-sub">Appear in daily checklist</div>
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-ico gray"><Icon name="ban" size={22} /></div>
          <div className="stat-main">
            <div className="stat-value">{counts.inactive}</div>
            <div className="stat-label">Inactive</div>
            <div className="stat-sub">Excluded from monitoring</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <FilterPills
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { key: 'all', label: 'All', count: counts.all },
              { key: 'active', label: 'Active', count: counts.active, tone: 'green' },
              { key: 'inactive', label: 'Inactive', count: counts.inactive, tone: 'gray' },
            ]}
          />
          <div className="grow" />
          <div className="row-flex gap-8 input-icon-wrap">
            <Icon name="search" size={16} />
            <input className="input" placeholder="Search by name…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select" value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
            <option value="all">All sections</option>
            {visibleSections.map((s) => (
              <option key={s.id} value={s.id}>{s.section_name}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="users"
            title="No personnel found"
            message="Add personnel to start monitoring daily DARC submissions."
            action={
              <button className="btn btn-primary btn-sm" onClick={() => { setEditing(null); setFormOpen(true) }}>
                <Icon name="plus" size={15} /> Add Personnel
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Personnel</th>
                  <th>Employee ID</th>
                  <th>Section</th>
                  <th>Evaluator</th>
                  <th>Status</th>
                  <th>Date Added</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id} className={p.employment_status !== 'active' ? 'row-muted' : ''}>
                    <td>
                      <div className="row-flex" style={{ gap: 11 }}>
                        <div className="avatar sm">{initials(p.full_name)}</div>
                        <div>
                          <div className="person-name" style={{ fontSize: 13.5 }}>{p.full_name}</div>
                          <div className="muted small">{p.designation || '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      {p.employee_id
                        ? <span className="emp-id">{p.employee_id}</span>
                        : <span className="muted small">—</span>}
                    </td>
                    <td>
                      <button
                        className="chip chip-btn"
                        onClick={() => setHistoryFor(p)}
                        title="View transfer history"
                      >
                        {p.sections?.section_name || '—'}
                      </button>
                    </td>
                    <td className="small">
                      {evaluatorFor(p.section_id).length
                        ? evaluatorFor(p.section_id).join(', ')
                        : <span className="muted">Unassigned</span>}
                    </td>
                    <td><StatusBadge status={p.employment_status} /></td>
                    <td className="small muted">{formatDate(p.created_at?.slice(0, 10))}</td>
                    <td>
                      <div className="row-flex" style={{ justifyContent: 'flex-end' }}>
                        <button className="btn btn-outline btn-sm" onClick={() => { setEditing(p); setFormOpen(true) }}>
                          <Icon name="pencil" size={14} /> Edit
                        </button>
                        {user.role === 'admin' && (
                          <button
                            className="btn btn-outline btn-sm"
                            title="Transfer to another section"
                            onClick={() => setTransferring(p)}
                          >
                            <Icon name="refresh" size={14} /> Transfer
                          </button>
                        )}
                        <button
                          className={`btn btn-sm ${p.employment_status === 'active' ? 'btn-danger' : 'btn-outline'}`}
                          onClick={() => setToggling(p)}
                        >
                          {p.employment_status === 'active' ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen && (
        <Modal title={editing ? 'Edit Personnel' : 'Add Personnel'} onClose={() => setFormOpen(false)}>
          <PersonnelForm
            initial={editing}
            sections={visibleSections}
            user={user}
            onClose={() => setFormOpen(false)}
            onSaved={load}
          />
        </Modal>
      )}

      {transferring && (
        <Modal title={`Transfer — ${transferring.full_name}`} onClose={() => setTransferring(null)}>
          <TransferForm
            person={transferring}
            sections={visibleSections}
            onClose={() => setTransferring(null)}
            onSaved={load}
          />
        </Modal>
      )}

      {historyFor && (
        <Modal title={`Transfer History — ${historyFor.full_name}`} onClose={() => setHistoryFor(null)} wide>
          <TransferHistory person={historyFor} onClose={() => setHistoryFor(null)} />
        </Modal>
      )}

      {toggling && (
        <Confirm
          title={toggling.employment_status === 'active' ? 'Deactivate Personnel' : 'Reactivate Personnel'}
          message={
            toggling.employment_status === 'active'
              ? `${toggling.full_name} will no longer appear in future daily checklists. Historical records are preserved.`
              : `${toggling.full_name} will appear again in future daily checklists.`
          }
          confirmLabel={toggling.employment_status === 'active' ? 'Deactivate' : 'Reactivate'}
          danger={toggling.employment_status === 'active'}
          onCancel={() => setToggling(null)}
          onConfirm={async () => {
            try {
              await setPersonnelStatus(toggling, toggling.employment_status === 'active' ? 'inactive' : 'active', user)
              toast('Personnel status updated.')
              setToggling(null)
              load()
            } catch (e) {
              toast(e.message || 'Failed to update status.', 'err')
            }
          }}
        />
      )}
    </div>
  )
}
