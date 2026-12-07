import { Icon } from '../components/icons'

export function SetupRequired({ onRetry }) {
  return (
    <div className="setup-wrap">
      <div className="setup-card">
        <div className="setup-head">
          <img src="/assets/cdrrmo-logo.png" alt="CDRRMO Logo" />
          <div>
            <h2>Database Setup Required</h2>
            <p>CDRRMO DARC Monitoring System</p>
          </div>
        </div>
        <div className="setup-body">
          <div className="alert alert-warn mb">
            <Icon name="alert" size={18} />
            <span>
              The system is connected to Supabase, but the database tables have not been created yet.
              Run the setup script once to initialize the system.
            </span>
          </div>

          <div className="step">
            <div className="step-n">1</div>
            <p>
              Open your Supabase project, then go to <b>SQL Editor</b> → <b>New query</b>.
            </p>
          </div>
          <div className="step">
            <div className="step-n">2</div>
            <p>
              Open the file <code className="inline">supabase/schema.sql</code> from this project,
              copy its entire contents, paste it into the SQL Editor, and click <b>Run</b>.
            </p>
          </div>
          <div className="step">
            <div className="step-n">3</div>
            <p>
              Wait for the <b>Success</b> message. This creates all tables, security policies,
              the five sections, user accounts, and sample data.
            </p>
          </div>
          <div className="step">
            <div className="step-n">4</div>
            <p>
              Return here and click <b>Check Connection</b>, then sign in with the seeded
              Super Admin account: <code className="inline">admin@cdrrmo.toledo.local</code> /{' '}
              <code className="inline">Admin@123</code>
            </p>
          </div>

          <div className="alert alert-info mt">
            <Icon name="info" size={18} />
            <span>
              Also make sure <b>Confirm email</b> is turned OFF in Supabase Dashboard →
              Authentication → Providers → Email, so evaluator accounts created in the app can
              sign in immediately.
            </span>
          </div>

          <button className="btn btn-primary btn-block mt" onClick={onRetry}>
            <Icon name="refresh" size={16} /> Check Connection
          </button>
        </div>
      </div>
    </div>
  )
}
