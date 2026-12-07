import { useCallback, useEffect, useState } from 'react'
import { fetchSettings, updateSetting } from '../lib/api'
import { Spinner, toast, PageHeader, Switch } from '../components/ui'
import { Icon } from '../components/icons'

export function Settings({ user }) {
  const [values, setValues] = useState({
    office_name: '',
    submission_deadline: '17:00',
    late_submission_allowed: 'true',
    reporting_period: 'daily',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const s = await fetchSettings()
      setValues((v) => ({ ...v, ...s }))
    } catch (e) {
      toast(e.message || 'Failed to load settings.', 'err')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function save(e) {
    e?.preventDefault()
    setSaving(true)
    try {
      await updateSetting('office_name', values.office_name, user)
      await updateSetting('submission_deadline', values.submission_deadline, user)
      await updateSetting('late_submission_allowed', values.late_submission_allowed, user)
      await updateSetting('reporting_period', values.reporting_period, user)
      toast('Settings saved.')
    } catch (err) {
      toast(err.message || 'Failed to save settings.', 'err')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Spinner />

  return (
    <div>
      <PageHeader
        eyebrow="Configuration"
        title="System Settings"
        subtitle="Global defaults used by the checklist, analytics, and generated reports."
        actions={
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            <Icon name="check" size={16} /> {saving ? 'Saving…' : 'Save Settings'}
          </button>
        }
      />

      <div className="grid grid-2-1" style={{ alignItems: 'start' }}>
        <form className="stack" onSubmit={save}>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Office Identity</h3>
                <div className="card-sub">Appears on report headers and exports</div>
              </div>
            </div>
            <div className="card-pad">
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Office Name</label>
                <input
                  className="input"
                  value={values.office_name}
                  onChange={(e) => setValues({ ...values, office_name: e.target.value })}
                  placeholder="City Disaster Risk Reduction and Management Office"
                />
                <div className="hint">Printed under “City of Toledo” on every report.</div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Submission Rules</h3>
                <div className="card-sub">How the daily DARC checklist behaves</div>
              </div>
            </div>
            <div className="card-pad">
              <div className="field">
                <label>Daily Submission Deadline</label>
                <input
                  className="input"
                  type="time"
                  style={{ width: 180 }}
                  value={values.submission_deadline}
                  onChange={(e) => setValues({ ...values, submission_deadline: e.target.value })}
                />
                <div className="hint">The checklist warns when this time passes with personnel still pending.</div>
              </div>

              <div className="field">
                <label>Late Submissions</label>
                <div className="row-flex spread" style={{ gap: 16 }}>
                  <span className="small muted" style={{ flex: 1 }}>
                    Allow evaluators to mark records after the deadline has passed.
                  </span>
                  <Switch
                    checked={values.late_submission_allowed === 'true'}
                    onChange={(v) => setValues({ ...values, late_submission_allowed: v ? 'true' : 'false' })}
                  />
                </div>
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label>Reporting Period</label>
                <select
                  className="select"
                  style={{ width: 220 }}
                  value={values.reporting_period}
                  onChange={(e) => setValues({ ...values, reporting_period: e.target.value })}
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
                <div className="hint">Default period used when opening reports.</div>
              </div>
            </div>
          </div>

          <div className="card card-pad">
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </form>

        <div className="stack">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">About This System</h3>
            </div>
            <div className="card-pad">
              <div className="kv"><span className="k">System</span><span className="v">CDRRMO DARC Monitoring</span></div>
              <div className="kv"><span className="k">Database</span><span className="v">Supabase (PostgreSQL)</span></div>
              <div className="kv"><span className="k">Authentication</span><span className="v">Supabase Auth + RLS</span></div>
              <div className="kv"><span className="k">Compliance Formula</span><span className="v">Submitted ÷ (Total − Exempt)</span></div>
              <div className="kv"><span className="k">Signed in as</span><span className="v">{user.full_name}</span></div>
              <div className="kv"><span className="k">Role</span><span className="v">{user.role === 'admin' ? 'Super Admin' : 'Section Evaluator'}</span></div>
            </div>
          </div>

          <div className="card card-pad">
            <div className="alert alert-info" style={{ marginBottom: 0 }}>
              <Icon name="shield" size={18} />
              <span>
                Permissions are enforced by database row-level security, not just the interface.
                Evaluators can only read and write records in their assigned sections and cannot
                change global settings.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
