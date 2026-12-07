import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchSections, fetchPersonnel, fetchAssignments, fetchProfiles } from '../lib/api'
import { initials } from '../lib/utils'
import { StatusBadge, Spinner, EmptyState, Modal, Confirm, toast, PageHeader } from '../components/ui'
import { Icon } from '../components/icons'

function SectionForm({ initial, onClose, onSaved }) {
  const [form, setForm] = useState({
    id: initial?.id || null,
    section_name: initial?.section_name || '',
    description: initial?.description || '',
    status: initial?.status || 'active',
  })
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!form.section_name.trim()) return toast('Section name is required.', 'err')
    setBusy(true)
    try {
      const payload = {
        section_name: form.section_name.trim(),
        description: form.description || null,
        status: form.status,
      }
      if (form.id) {
        const { error } = await supabase.from('sections').update(payload).eq('id', form.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('sections').insert(payload)
        if (error) throw error
      }
      toast(form.id ? 'Section updated.' : 'Section added.')
      onSaved()
      onClose()
    } catch (err) {
      toast(err.message || 'Failed to save section.', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="field">
        <label>Section Name *</label>
        <input className="input" value={form.section_name} onChange={(e) => setForm({ ...form, section_name: e.target.value })} required placeholder="e.g. Research and Planning" />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Brief description of the section's responsibilities" />
      </div>
      <div className="field">
        <label>Status</label>
        <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>
      <div className="modal-footer" style={{ border: 'none', padding: '10px 0 0', background: 'none' }}>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : form.id ? 'Save Changes' : 'Add Section'}
        </button>
      </div>
    </form>
  )
}

export function Sections() {
  const [sections, setSections] = useState([])
  const [personnel, setPersonnel] = useState([])
  const [assignments, setAssignments] = useState([])
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [toggling, setToggling] = useState(null)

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
      toast(e.message || 'Failed to load sections.', 'err')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const evaluatorsFor = (sectionId) =>
    assignments
      .filter((a) => a.section_id === sectionId)
      .map((a) => profiles.find((p) => p.id === a.evaluator_id))
      .filter(Boolean)

  const stats = useMemo(() => ({
    total: sections.length,
    active: sections.filter((s) => s.status === 'active').length,
    personnel: personnel.filter((p) => p.employment_status === 'active').length,
    unassigned: sections.filter((s) => evaluatorsFor(s.id).length === 0).length,
  }), [sections, personnel, assignments, profiles])

  return (
    <div>
      <PageHeader
        eyebrow="Organization"
        title="CDRRMO Sections"
        subtitle="Organizational sections monitored for daily DARC submission compliance."
        actions={
          <button className="btn btn-primary" onClick={() => { setEditing(null); setFormOpen(true) }}>
            <Icon name="plus" size={16} /> Add Section
          </button>
        }
      />

      <div className="grid grid-5 mb">
        <SectionStat icon="layers" tone="navy" value={stats.total} label="Sections" />
        <SectionStat icon="check" tone="green" value={stats.active} label="Active" />
        <SectionStat icon="users" tone="navy" value={stats.personnel} label="Active Personnel" />
        <SectionStat icon="shield" tone={stats.unassigned ? 'amber' : 'green'} value={stats.unassigned} label="No Evaluator" />
        <SectionStat icon="user" tone="orange" value={profiles.filter((p) => p.role === 'evaluator').length} label="Evaluators" />
      </div>

      {loading ? (
        <div className="card"><Spinner /></div>
      ) : sections.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="layers"
            title="No sections yet"
            message="Add the office sections to begin monitoring."
            action={
              <button className="btn btn-primary btn-sm" onClick={() => { setEditing(null); setFormOpen(true) }}>
                <Icon name="plus" size={15} /> Add Section
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-2">
          {sections.map((s) => {
            const count = personnel.filter((p) => p.section_id === s.id && p.employment_status === 'active').length
            const evs = evaluatorsFor(s.id)
            return (
              <div key={s.id} className={`card section-card ${s.status !== 'active' ? 'is-inactive' : ''}`}>
                <div className="sc-top">
                  <div className="row-flex" style={{ gap: 12, minWidth: 0 }}>
                    <div className="section-tile">{initials(s.section_name)}</div>
                    <div style={{ minWidth: 0 }}>
                      <h4>{s.section_name}</h4>
                      <div className="muted small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.description || 'No description added'}
                      </div>
                    </div>
                  </div>
                  <StatusBadge status={s.status} />
                </div>

                <div className="sc-meta">
                  <div>
                    <div className="sc-label">Personnel</div>
                    <div className="sc-value">
                      <Icon name="users" size={15} /> {count} active
                    </div>
                  </div>
                  <div>
                    <div className="sc-label">Assigned Evaluator</div>
                    <div className="sc-value">
                      {evs.length ? (
                        <div className="row-flex wrap" style={{ gap: 6 }}>
                          {evs.map((e) => (
                            <span key={e.id} className="chip">{e.full_name}</span>
                          ))}
                        </div>
                      ) : (
                        <span className="badge b-amber no-dot">Not assigned</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="sc-actions">
                  <button className="btn btn-outline btn-sm" onClick={() => { setEditing(s); setFormOpen(true) }}>
                    <Icon name="pencil" size={14} /> Edit
                  </button>
                  <button
                    className={`btn btn-sm ${s.status === 'active' ? 'btn-danger' : 'btn-outline'}`}
                    onClick={() => setToggling(s)}
                  >
                    {s.status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {formOpen && (
        <Modal title={editing ? 'Edit Section' : 'Add Section'} onClose={() => setFormOpen(false)}>
          <SectionForm initial={editing} onClose={() => setFormOpen(false)} onSaved={load} />
        </Modal>
      )}

      {toggling && (
        <Confirm
          title={toggling.status === 'active' ? 'Deactivate Section' : 'Activate Section'}
          message={
            toggling.status === 'active'
              ? `${toggling.section_name} will be hidden from monitoring views. Existing records are preserved.`
              : `${toggling.section_name} will be available for monitoring again.`
          }
          confirmLabel={toggling.status === 'active' ? 'Deactivate' : 'Activate'}
          danger={toggling.status === 'active'}
          onCancel={() => setToggling(null)}
          onConfirm={async () => {
            try {
              const { error } = await supabase
                .from('sections')
                .update({ status: toggling.status === 'active' ? 'inactive' : 'active' })
                .eq('id', toggling.id)
              if (error) throw error
              toast('Section status updated.')
              setToggling(null)
              load()
            } catch (e) {
              toast(e.message || 'Failed to update section.', 'err')
            }
          }}
        />
      )}
    </div>
  )
}

function SectionStat({ icon, tone, value, label }) {
  return (
    <div className="card stat-card">
      <div className={`stat-ico ${tone}`}><Icon name={icon} size={20} /></div>
      <div className="stat-main">
        <div className="stat-value" style={{ fontSize: 24 }}>{value}</div>
        <div className="stat-label">{label}</div>
      </div>
    </div>
  )
}
