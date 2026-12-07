import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchSections, fetchProfiles, fetchAssignments,
  createEvaluator, setEvaluatorSections, setEvaluatorStatus,
} from '../lib/api'
import { initials } from '../lib/utils'
import {
  StatusBadge, Spinner, EmptyState, Modal, Confirm, toast, PageHeader, FilterPills,
} from '../components/ui'
import { Icon } from '../components/icons'

function SectionPicker({ sections, selected, onChange }) {
  function toggle(id) {
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id])
  }
  return (
    <div className="pick-list">
      {sections.map((s) => (
        <label key={s.id} className={`pick-row ${selected.includes(s.id) ? 'on' : ''}`}>
          <input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggle(s.id)} />
          <span className="pick-name">{s.section_name}</span>
          {selected.includes(s.id) && <Icon name="check" size={15} />}
        </label>
      ))}
      {sections.length === 0 && <p className="muted small">No sections available.</p>}
    </div>
  )
}

function CreateEvaluatorForm({ sections, user, onClose, onSaved }) {
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [sectionIds, setSectionIds] = useState([])
  const [busy, setBusy] = useState(false)
  const [showPw, setShowPw] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (form.password.length < 6) return toast('Password must be at least 6 characters.', 'err')
    setBusy(true)
    try {
      await createEvaluator({ ...form, sectionIds }, user)
      toast('Evaluator account created.')
      onSaved()
      onClose()
    } catch (err) {
      toast(err.message || 'Failed to create evaluator.', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="alert alert-info mb">
        <Icon name="info" size={18} />
        <span>
          Accounts are created through Supabase Auth. Make sure
          <b> Confirm email</b> is OFF in Supabase → Authentication → Providers → Email.
        </span>
      </div>
      <div className="field">
        <label>Full Name *</label>
        <input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required placeholder="e.g. Maria Clara Santos" />
      </div>
      <div className="field">
        <label>Email Address *</label>
        <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required placeholder="evaluator@cdrrmo.toledo.local" />
      </div>
      <div className="field">
        <label>Password *</label>
        <div className="input-wrap">
          <input
            className="input"
            type={showPw ? 'text' : 'password'}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
            placeholder="Minimum 6 characters"
            autoComplete="new-password"
          />
          <button type="button" className="input-eye" onClick={() => setShowPw(!showPw)} aria-label="Toggle password">
            <Icon name={showPw ? 'eyeOff' : 'eye'} size={18} />
          </button>
        </div>
        <div className="hint">Share this password with the evaluator. They can change it after signing in.</div>
      </div>
      <div className="field">
        <label>Assigned Sections</label>
        <SectionPicker sections={sections} selected={sectionIds} onChange={setSectionIds} />
        <div className="hint">One evaluator may cover multiple sections (e.g. EOC + Administration).</div>
      </div>
      <div className="modal-footer" style={{ border: 'none', padding: '10px 0 0', background: 'none' }}>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create Evaluator'}
        </button>
      </div>
    </form>
  )
}

export function Evaluators({ user }) {
  const [sections, setSections] = useState([])
  const [profiles, setProfiles] = useState([])
  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [managing, setManaging] = useState(null)
  const [manageSel, setManageSel] = useState([])
  const [toggling, setToggling] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [secs, profs, assigns] = await Promise.all([
        fetchSections(), fetchProfiles(), fetchAssignments(),
      ])
      setSections(secs)
      setProfiles(profs.filter((p) => p.role === 'evaluator'))
      setAssignments(assigns)
    } catch (e) {
      toast(e.message || 'Failed to load evaluators.', 'err')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const sectionsFor = (evaluatorId) =>
    assignments
      .filter((a) => a.evaluator_id === evaluatorId)
      .map((a) => sections.find((s) => s.id === a.section_id)?.section_name)
      .filter(Boolean)

  const counts = useMemo(() => ({
    all: profiles.length,
    active: profiles.filter((p) => p.account_status === 'active').length,
    disabled: profiles.filter((p) => p.account_status !== 'active').length,
  }), [profiles])

  const filtered = useMemo(
    () => profiles.filter((p) => {
      if (statusFilter === 'active') return p.account_status === 'active'
      if (statusFilter === 'disabled') return p.account_status !== 'active'
      return true
    }),
    [profiles, statusFilter]
  )

  const unassignedCount = useMemo(
    () => profiles.filter((p) => sectionsFor(p.id).length === 0).length,
    [profiles, assignments, sections]
  )

  function openManage(ev) {
    setManaging(ev)
    setManageSel(assignments.filter((a) => a.evaluator_id === ev.id).map((a) => a.section_id))
  }

  async function saveManage() {
    try {
      await setEvaluatorSections(managing.id, manageSel, user)
      toast('Section assignments updated.')
      setManaging(null)
      load()
    } catch (e) {
      toast(e.message || 'Failed to update assignments.', 'err')
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Access Control"
        title="Evaluator Management"
        subtitle="Evaluators can only view and mark DARC records for the sections they are assigned to. Permissions are enforced by database policies."
        actions={
          <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Icon name="plus" size={16} /> Create Evaluator
          </button>
        }
      />

      <div className="grid grid-3 mb">
        <div className="card stat-card">
          <div className="stat-ico navy"><Icon name="shield" size={22} /></div>
          <div className="stat-main">
            <div className="stat-value">{counts.all}</div>
            <div className="stat-label">Evaluator Accounts</div>
            <div className="stat-sub">Issued by the Super Admin</div>
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-ico green"><Icon name="check" size={22} /></div>
          <div className="stat-main">
            <div className="stat-value">{counts.active}</div>
            <div className="stat-label">Active</div>
            <div className="stat-sub">Can sign in</div>
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-ico amber"><Icon name="alert" size={22} /></div>
          <div className="stat-main">
            <div className="stat-value">{unassignedCount}</div>
            <div className="stat-label">Without Sections</div>
            <div className="stat-sub">Cannot monitor anything yet</div>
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
              { key: 'disabled', label: 'Disabled', count: counts.disabled, tone: 'gray' },
            ]}
          />
        </div>

        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="shield"
            title="No evaluator accounts"
            message="Create evaluator accounts and assign them to sections."
            action={
              <button className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
                <Icon name="plus" size={15} /> Create Evaluator
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Evaluator</th>
                  <th>Email</th>
                  <th>Assigned Sections</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ev) => {
                  const secs = sectionsFor(ev.id)
                  return (
                    <tr key={ev.id} className={ev.account_status !== 'active' ? 'row-muted' : ''}>
                      <td>
                        <div className="row-flex" style={{ gap: 11 }}>
                          <div className="avatar sm">{initials(ev.full_name)}</div>
                          <div>
                            <div className="person-name" style={{ fontSize: 13.5 }}>{ev.full_name}</div>
                            <div className="muted small">Section Evaluator</div>
                          </div>
                        </div>
                      </td>
                      <td className="small muted">{ev.email}</td>
                      <td>
                        <div className="row-flex wrap" style={{ gap: 6 }}>
                          {secs.length === 0 && (
                            <span className="badge b-amber no-dot">No sections assigned</span>
                          )}
                          {secs.map((s) => (
                            <span key={s} className="chip">{s}</span>
                          ))}
                        </div>
                      </td>
                      <td><StatusBadge status={ev.account_status} /></td>
                      <td>
                        <div className="row-flex" style={{ justifyContent: 'flex-end' }}>
                          <button className="btn btn-outline btn-sm" onClick={() => openManage(ev)}>
                            <Icon name="layers" size={14} /> Sections
                          </button>
                          <button
                            className={`btn btn-sm ${ev.account_status === 'active' ? 'btn-danger' : 'btn-outline'}`}
                            onClick={() => setToggling(ev)}
                          >
                            {ev.account_status === 'active' ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {createOpen && (
        <Modal title="Create Evaluator Account" onClose={() => setCreateOpen(false)}>
          <CreateEvaluatorForm sections={sections} user={user} onClose={() => setCreateOpen(false)} onSaved={load} />
        </Modal>
      )}

      {managing && (
        <Modal
          title={`Manage Sections — ${managing.full_name}`}
          onClose={() => setManaging(null)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setManaging(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveManage}>Save Assignments</button>
            </>
          }
        >
          <SectionPicker sections={sections} selected={manageSel} onChange={setManageSel} />
          <p className="muted small mt-sm">
            An evaluator may be assigned to one or multiple sections (e.g. EOC + Administration).
          </p>
        </Modal>
      )}

      {toggling && (
        <Confirm
          title={toggling.account_status === 'active' ? 'Disable Evaluator' : 'Enable Evaluator'}
          message={
            toggling.account_status === 'active'
              ? `${toggling.full_name} will no longer be able to sign in. Historical DARC records they verified are preserved.`
              : `${toggling.full_name} will be able to sign in again.`
          }
          confirmLabel={toggling.account_status === 'active' ? 'Disable' : 'Enable'}
          danger={toggling.account_status === 'active'}
          onCancel={() => setToggling(null)}
          onConfirm={async () => {
            try {
              await setEvaluatorStatus(toggling, toggling.account_status === 'active' ? 'disabled' : 'active', user)
              toast('Account status updated.')
              setToggling(null)
              load()
            } catch (e) {
              toast(e.message || 'Failed to update account.', 'err')
            }
          }}
        />
      )}
    </div>
  )
}
