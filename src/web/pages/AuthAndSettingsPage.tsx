import React, { useEffect, useState } from 'react';
import { api, setSessionToken } from '../api.ts';

type AuthProps = {
  initialMode?: 'login' | 'register';
  navigate: (to: string) => void;
  onAuthed: () => void;
};

export function LoginWall({ initialMode = 'login', navigate, onAuthed }: AuthProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [email, setEmail] = useState('demo@scrollcraft.app');
  const [password, setPassword] = useState('demo-password-123');
  const [name, setName] = useState('Creator');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = mode === 'login' ? await api.login(email, password) : await api.register(email, name, password);
      setSessionToken(res.token);
      onAuthed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
    navigate(next === 'register' ? '/auth/register' : '/auth/login');
  };

  return (
    <div className="auth-wall">
      <div className="auth-brand" onClick={() => navigate('/')}>
        <span style={{ width: 40, height: 40, borderRadius: 999, background: 'linear-gradient(135deg, #a5f3fc 0%, #e9d5ff 100%)', boxShadow: '0 8px 24px rgba(0, 62, 160, 0.25), inset 0 0 0 2px rgba(255,255,255,0.65)', display: 'inline-grid', placeItems: 'center' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3.5C12.4 8.7 15.3 11.6 20.5 12C15.3 12.4 12.4 15.3 12 20.5C11.6 15.3 8.7 12.4 3.5 12C8.7 11.6 11.6 8.7 12 3.5Z" fill="#0f172a" />
            <circle cx="17.3" cy="17.3" r="1.6" fill="#0f172a" />
          </svg>
        </span>
        <span>SCROLLCRAFT</span>
      </div>

      <div className="auth-card">
        <h1 style={{ margin: '0 0 0.35rem', fontSize: '1.35rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
          {mode === 'login' ? (
            <>WELCOME BACK TO <span className="brand-gradient-text">SCROLLCRAFT</span></>
          ) : (
            <>CREATE YOUR <span className="brand-gradient-text">SCROLLCRAFT</span> ACCOUNT</>
          )}
        </h1>
        <p style={{ margin: '0 0 1.4rem', fontSize: '0.84rem', color: 'var(--muted)' }}>
          {mode === 'login'
            ? 'Sign in to continue to your workspace.'
            : 'Start free with 50 one-time credits.'}
        </p>

        {error && <div className="err-box" style={{ marginBottom: '1rem', textAlign: 'left' }}>{error}</div>}

        <button
          type="button"
          className="auth-btn-google"
          onClick={async () => {
            const res = await api.googleAuth(email, name);
            setSessionToken(res.token);
            onAuthed();
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
            <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="auth-divider">OR</div>

        {!showEmailForm ? (
          <button
            type="button"
            className="auth-btn-email"
            onClick={() => setShowEmailForm(true)}
          >
            {mode === 'login' ? 'Sign in with email' : 'Sign up with email'}
          </button>
        ) : (
          <form onSubmit={submit} style={{ display: 'grid', gap: '0.75rem', textAlign: 'left' }}>
            {mode === 'register' && (
              <div>
                <label className="label">Name</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
            )}
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <label className="label">Password</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <button type="submit" className="auth-btn-email">
              {mode === 'login' ? 'Log in' : 'Create Free Account'}
            </button>
          </form>
        )}

        <p style={{ margin: '1.35rem 0 0', fontSize: '0.82rem', color: 'var(--muted)' }}>
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <button
            type="button"
            onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
            style={{
              background: 'none',
              border: 0,
              padding: 0,
              color: '#0077ff',
              fontWeight: 700,
              font: 'inherit',
              cursor: 'pointer',
            }}
          >
            {mode === 'login' ? 'Register' : 'Sign in'}
          </button>
        </p>
      </div>

      <div className="auth-footer">
        <div>&copy; 2026 ScrollCraft. All rights reserved.</div>
        <button
          type="button"
          onClick={() => navigate('/')}
          style={{
            marginTop: '0.45rem',
            background: 'none',
            border: 0,
            color: 'rgba(255,255,255,0.9)',
            font: 'inherit',
            cursor: 'pointer',
            textDecoration: 'underline',
          }}
        >
          Back to widgets &amp; templates
        </button>
      </div>
    </div>
  );
}

export function SettingsPage({ onBalanceChange }: { onBalanceChange: (b: number) => void }) {
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab') || 'preferences';
  const mappedTab =
    rawTab === 'billing' ? 'billing'
    : rawTab === 'integrations' ? 'integrations'
    : rawTab === 'workspace' || rawTab === 'team' || rawTab === 'domains' || rawTab === 'audit' ? 'workspace'
    : 'preferences';

  const [tab, setTab] = useState<'preferences' | 'billing' | 'workspace' | 'integrations'>(mappedTab);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [formNotify, setFormNotify] = useState(true);
  const [lang, setLang] = useState('auto');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('yearly');
  const [selectedProTier, setSelectedProTier] = useState<'pro_250' | 'pro_1000' | 'pro_3000'>('pro_250');
  const [wsName, setWsName] = useState('');
  const [newKeyName, setNewKeyName] = useState('WordPress');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [newDomain, setNewDomain] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<'editor' | 'viewer' | 'admin'>('editor');
  const [channel, setChannel] = useState<'stripe' | 'shopify'>('stripe');
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    api.getSettings().then((d) => {
      setData(d);
      const u = d.user as { name: string };
      const w = d.workspace as { name: string };
      setDisplayName(u.name);
      setWsName(w.name);
      if (typeof d.balance === 'number') onBalanceChange(d.balance);
    });
  };

  useEffect(() => {
    load();
  }, []);

  if (!data) return <div className="container">Loading settings...</div>;

  const user = data.user as { email: string; name: string; id: string; createdAt?: string };
  const workspace = data.workspace as { name: string; planId: string; billingInterval: string; billingChannel: string };
  const balance = data.balance as number;
  const ledger = (data.ledger as Array<{ id: string; reason: string; amount: number; balanceAfter: number; createdAt: string }>) || [];
  const rec = data.reconciliation as { sumAmount: number; latestBalanceAfter: number; matched: boolean };
  const domains = (data.domains as Array<{ id: string; hostname: string; cnameTarget: string; txtRecordName: string; txtRecordValue: string; status: string }>) || [];
  const members = (data.members as Array<{ userId: string; email: string; name: string; role: string }>) || [];
  const apiKeys = (data.apiKeys as Array<{ id: string; name: string; prefix: string; scopes: string[]; revokedAt?: string }>) || [];
  const mcpConns = (data.mcpConnections as Array<{ id: string; clientName: string; scopes: string[]; revokedAt?: string }>) || [];
  const auditLogs = (data.auditLogs as Array<{ id: string; action: string; actorVia: string; targetId: string; createdAt: string }>) || [];

  const mcpCliCmd = `claude mcp add --transport http scrollcraft ${window.location.origin}/mcp`;

  return (
    <div className="container" style={{ display: 'grid', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <span className="pill">Plan: {workspace.planId} · {balance} credits · Channel: {workspace.billingChannel}</span>
          <h1 style={{ margin: '0.35rem 0 0' }}>Settings</h1>
        </div>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {([
            ['preferences', 'Preferences'],
            ['billing', 'Billing'],
            ['workspace', 'Workspace'],
            ['integrations', 'Integrations'],
          ] as const).map(([key, label]) => (
            <button key={key} className={`btn btn-sm ${tab === key ? 'btn-primary' : ''}`} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {msg && <div className="warn-box">{msg}</div>}

      {/* TAB 1: PREFERENCES */}
      {tab === 'preferences' && (
        <div style={{ display: 'grid', gap: '1.25rem', maxWidth: 760 }}>
          <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ margin: 0 }}>Profile</h2>
            <div>
              <label className="label">Display Name</label>
              <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div>
              <label className="label">Email</label>
              <input className="input" value={user.email} disabled />
            </div>
            <div>
              <button className="btn btn-primary" onClick={() => setMsg(`Saved preferences for ${displayName}.`)}>Save Changes</button>
            </div>
          </div>

          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
            <div>
              <h3 style={{ margin: 0 }}>Form submission notifications</h3>
              <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.84rem' }}>Receive an email when a viewer submits a form on your story.</p>
            </div>
            <button className={`btn btn-sm ${formNotify ? 'btn-primary' : ''}`} onClick={() => setFormNotify(!formNotify)}>
              {formNotify ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="card" style={{ display: 'grid', gap: '0.65rem' }}>
            <h3 style={{ margin: 0 }}>Language</h3>
            <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>The language of the app and of the emails we send you.</p>
            <select className="select" style={{ maxWidth: 300 }} value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="auto">Automatic (browser language)</option>
              <option value="en">English</option>
              <option value="de">Deutsch</option>
            </select>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Account info</h3>
            <div className="muted" style={{ fontSize: '0.86rem' }}>
              <div><strong>Plan:</strong> {workspace.planId}</div>
              <div><strong>User ID:</strong> <code>{user.id}</code></div>
              {user.createdAt && <div><strong>Member since:</strong> {user.createdAt.slice(0, 10)}</div>}
            </div>
          </div>

          <div className="card" style={{ borderColor: 'rgba(220,38,38,0.35)' }}>
            <h3 style={{ marginTop: 0, color: '#dc2626' }}>Danger Zone</h3>
            <p className="muted" style={{ fontSize: '0.84rem' }}>Permanently delete your login, stories, media, and subscriptions.</p>
            <button className="btn btn-sm btn-danger" disabled>Delete Account (contact support)</button>
          </div>
        </div>
      )}

      {/* TAB 2: BILLING */}
      {tab === 'billing' && (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button className={`btn btn-sm ${billingCycle === 'monthly' ? 'btn-primary' : ''}`} onClick={() => setBillingCycle('monthly')}>Monthly</button>
              <button className={`btn btn-sm ${billingCycle === 'yearly' ? 'btn-primary' : ''}`} onClick={() => setBillingCycle('yearly')}>Yearly (Save 17%)</button>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              <label className="muted" style={{ fontSize: '0.82rem' }}>Billing channel:</label>
              <select className="select" style={{ width: 'auto' }} value={channel} onChange={(e) => setChannel(e.target.value as 'stripe' | 'shopify')}>
                <option value="stripe">Direct (Stripe)</option>
                <option value="shopify">Shopify App Invoice</option>
              </select>
            </div>
          </div>

          <div className="grid-3">
            {/* Free */}
            <div className="card" style={{ display: 'grid', gap: '0.75rem', alignContent: 'start' }}>
              <span className="pill">Free</span>
              <div style={{ fontSize: '2rem', fontWeight: 800 }}>$0<span className="muted" style={{ fontSize: '0.9rem' }}>/mo</span></div>
              <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>50 one-time credits · 1 published story on subdomain · All templates &amp; widgets.</p>
            </div>

            {/* Pro */}
            <div className="card" style={{ borderColor: 'var(--accent)', display: 'grid', gap: '0.75rem' }}>
              <span className="pill">Pro · All Features Included</span>
              <div style={{ display: 'grid', gap: '0.45rem' }}>
                {([
                  ['pro_250', '250 credits / mo', 12, 10],
                  ['pro_1000', '1,000 credits / mo (Most popular)', 29, 24],
                  ['pro_3000', '3,000 credits / mo', 59, 49],
                ] as const).map(([pid, label, mo, yr]) => (
                  <label key={pid} className="recon-row" style={{ cursor: 'pointer' }}>
                    <span style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <input type="radio" name="pro-tier" checked={selectedProTier === pid} onChange={() => setSelectedProTier(pid)} />
                      <span>{label}</span>
                    </span>
                    <strong style={{ color: 'var(--accent)' }}>${billingCycle === 'yearly' ? yr : mo}/mo</strong>
                  </label>
                ))}
              </div>
              <button
                className="btn btn-primary"
                onClick={async () => {
                  await api.upgradePlan(selectedProTier, billingCycle, channel);
                  setMsg(`Upgraded to ${selectedProTier} (${billingCycle}, ${channel}) and granted monthly credits.`);
                  load();
                }}
              >
                Activate {selectedProTier.replace('_', ' ')} ({billingCycle})
              </button>
            </div>

            {/* Hosting */}
            <div className="card" style={{ display: 'grid', gap: '0.75rem', alignContent: 'start' }}>
              <span className="pill">Hosting</span>
              <div style={{ fontSize: '2rem', fontWeight: 800 }}>$49<span className="muted" style={{ fontSize: '0.9rem' }}>/year</span></div>
              <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>Keep published stories live with custom domains &amp; no watermark without monthly AI credits.</p>
            </div>
          </div>

          {/* Credit Usage & Boosters */}
          <div className="grid-2">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Credit Usage Rates</h3>
              <div style={{ display: 'grid', gap: '0.45rem', fontSize: '0.84rem' }}>
                <div className="recon-row"><span>Full story generation</span><strong>48–72 credits</strong></div>
                <div className="recon-row"><span>Hero video / clip</span><strong>20 credits</strong></div>
                <div className="recon-row"><span>AI image generation</span><strong>4 credits</strong></div>
                <div className="recon-row"><span>Depth Parallax / AI Spotlight</span><strong>25 credits</strong></div>
                <div className="recon-row"><span>AI chat edit / rewrite</span><strong>2–4 credits</strong></div>
                <div className="recon-row"><span>Manual edits, Playground, MCP read/render</span><strong style={{ color: 'var(--accent)' }}>0 credits</strong></div>
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>On-Demand Credit Boosters</h3>
              <p className="muted" style={{ fontSize: '0.82rem', marginTop: 0 }}>Credits never expire and stack on top of your plan.</p>
              <div style={{ display: 'grid', gap: '0.45rem', fontSize: '0.84rem' }}>
                <div className="recon-row"><span>The Spark · 100 credits</span><strong>$10</strong></div>
                <div className="recon-row"><span>The Scene · 250 credits</span><strong>$20</strong></div>
                <div className="recon-row"><span>The Sequel · 500 credits</span><strong>$35</strong></div>
                <div className="recon-row"><span>The Epic · 1,000 credits</span><strong>$60</strong></div>
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <h3 style={{ margin: 0 }}>Immutable Credit Ledger ({balance} remaining)</h3>
              <span className="pill">reconciled: {String(rec.matched)} (sum={rec.sumAmount})</span>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                  <th style={{ padding: '0.45rem' }}>Reason</th>
                  <th style={{ padding: '0.45rem' }}>Amount</th>
                  <th style={{ padding: '0.45rem' }}>Balance After</th>
                  <th style={{ padding: '0.45rem' }}>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((l) => (
                  <tr key={l.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.45rem' }}>{l.reason}</td>
                    <td style={{ padding: '0.45rem', color: l.amount >= 0 ? 'var(--success)' : 'var(--warn)' }}>{l.amount >= 0 ? `+${l.amount}` : l.amount}</td>
                    <td style={{ padding: '0.45rem' }}>{l.balanceAfter}</td>
                    <td style={{ padding: '0.45rem', color: 'var(--muted)' }}>{l.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: WORKSPACE (General, Members, Custom Domains, Audit) */}
      {tab === 'workspace' && (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <div className="card" style={{ display: 'grid', gap: '0.75rem', maxWidth: 640 }}>
            <h2 style={{ margin: 0 }}>General</h2>
            <div>
              <label className="label">Workspace Name</label>
              <input className="input" value={wsName} onChange={(e) => setWsName(e.target.value)} />
            </div>
            <div>
              <button className="btn btn-sm btn-primary" onClick={() => setMsg(`Updated workspace name to "${wsName}".`)}>Save Changes</button>
            </div>
          </div>

          <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ margin: 0 }}>Members ({members.length})</h2>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input className="input" style={{ flex: 1 }} value={memberName} onChange={(e) => setMemberName(e.target.value)} placeholder="Teammate name" />
              <input className="input" style={{ flex: 1 }} value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} placeholder="colleague@example.com" />
              <select className="select" style={{ width: 'auto' }} value={memberRole} onChange={(e) => setMemberRole(e.target.value as 'editor' | 'viewer' | 'admin')}>
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
                <option value="admin">Admin</option>
              </select>
              <button
                className="btn btn-primary"
                disabled={!memberEmail.trim()}
                onClick={async () => {
                  try {
                    await api.addMember(memberEmail, memberName || memberEmail.split('@')[0], memberRole);
                    setMemberEmail('');
                    setMemberName('');
                    load();
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : 'Error');
                  }
                }}
              >
                Send
              </button>
            </div>
            {members.map((m) => (
              <div key={m.userId} className="recon-row">
                <span>{m.name} ({m.email}) · <span className="pill">{m.role}</span></span>
                {m.role !== 'owner' && (
                  <button className="btn btn-sm btn-danger" onClick={async () => { await api.removeMember(m.userId); load(); }}>Remove</button>
                )}
              </div>
            ))}
          </div>

          <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ margin: 0 }}>Custom Domains (Pro)</h2>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input className="input" value={newDomain} onChange={(e) => setNewDomain(e.target.value)} placeholder="stories.yourdomain.com" />
              <button
                className="btn btn-primary"
                onClick={async () => {
                  try {
                    await api.addDomain(newDomain);
                    setNewDomain('');
                    load();
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : 'Error');
                  }
                }}
              >
                Add Domain
              </button>
            </div>
            {domains.map((d) => (
              <div key={d.id} className="recon-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{d.hostname} <span className="pill">{d.status}</span></strong>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button className="btn btn-sm btn-primary" onClick={async () => { await api.verifyDomain(d.id); load(); }}>Verify DNS</button>
                    <button className="btn btn-sm btn-danger" onClick={async () => { await api.removeDomain(d.id); load(); }}>Rollback</button>
                  </div>
                </div>
                <div className="muted" style={{ fontSize: '0.78rem' }}>
                  CNAME &rarr; <code>{d.cnameTarget}</code> | TXT <code>{d.txtRecordName}</code> = <code>{d.txtRecordValue}</code>
                </div>
              </div>
            ))}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Audit Log</h3>
            {auditLogs.map((a) => (
              <div key={a.id} style={{ borderBottom: '1px solid var(--border)', padding: '0.45rem 0', fontSize: '0.8rem' }}>
                <strong>{a.action}</strong> via <code>{a.actorVia}</code> on <code>{a.targetId}</code> <span className="muted">({a.createdAt})</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: INTEGRATIONS (Shopify, WordPress, MCP Coding Agents) */}
      {tab === 'integrations' && (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <span className="pill">Storefront</span>
              <h2 style={{ margin: '0.35rem 0 0.2rem' }}>Shopify</h2>
              <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                Connect your store from the Shopify App Store to build shoppable stories as pages, blog articles, or OS 2.0 theme app blocks.
              </p>
            </div>
            <button className="btn btn-primary" onClick={() => setMsg('Shopify storefront channel selected in Billing tab.')}>Get the Shopify app</button>
          </div>

          <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
            <span className="pill" style={{ width: 'fit-content' }}>WordPress 6.6+ / PHP 7.4+</span>
            <h2 style={{ margin: 0 }}>Connect WordPress</h2>
            <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
              1. Create an API key (<code>stl_...</code>) · 2. Install the official Scrollytelling WordPress plugin and paste your key under <strong>Settings &rarr; Scrollytelling</strong>.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input className="input" value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} placeholder="Key name (e.g. WordPress)" />
              <button
                className="btn btn-primary"
                onClick={async () => {
                  const res = await api.createApiKey(newKeyName);
                  setRevealedKey(res.rawKey);
                  load();
                }}
              >
                Create key
              </button>
            </div>
            {revealedKey && (
              <div className="warn-box">
                <strong>Copy now (shown once):</strong> <code>{revealedKey}</code>
              </div>
            )}
            {apiKeys.length === 0 ? (
              <div className="muted" style={{ fontSize: '0.82rem' }}>No keys yet.</div>
            ) : (
              apiKeys.map((k) => (
                <div key={k.id} className="recon-row">
                  <div>
                    <strong>{k.name}</strong> (<code>{k.prefix}...</code>) · {k.scopes.join(', ')} {k.revokedAt ? '· REVOKED' : ''}
                  </div>
                  {!k.revokedAt && (
                    <button className="btn btn-sm btn-danger" onClick={async () => { await api.revokeApiKey(k.id); load(); }}>Revoke</button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="card" style={{ display: 'grid', gap: '0.75rem' }}>
            <span className="pill" style={{ width: 'fit-content' }}>No AI credits are used for read/render tools</span>
            <h2 style={{ margin: 0 }}>Coding agents (MCP)</h2>
            <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
              Connect Claude Code, Cursor, or VS Code to search all widgets, render paste-ready HTML, and publish stories over Streamable HTTP + OAuth 2.1.
            </p>
            <div className="recon-row">
              <code style={{ fontSize: '0.8rem', overflowX: 'auto' }}>{mcpCliCmd}</code>
              <button className="btn btn-sm" onClick={() => { navigator.clipboard?.writeText(mcpCliCmd); setMsg('Copied Claude Code MCP command.'); }}>Copy</button>
            </div>
            <pre style={{ background: '#0f172a', color: '#e2e8f0', padding: '0.85rem', borderRadius: 10, border: '1px solid var(--border)', overflowX: 'auto', fontSize: '0.78rem', margin: 0 }}>
{JSON.stringify({
  mcpServers: {
    scrollcraft: {
      type: 'http',
      url: `${window.location.origin}/mcp`,
      headers: { Authorization: 'Bearer stl_YOUR_API_KEY' },
    },
  },
}, null, 2)}
            </pre>
            <h4 style={{ margin: '0.5rem 0 0' }}>Connected agents</h4>
            {mcpConns.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>No agents connected yet.</p>
            ) : (
              mcpConns.map((c) => (
                <div key={c.id} className="recon-row">
                  <span>{c.clientName} ({c.scopes.join(', ')}) {c.revokedAt ? '· REVOKED' : ''}</span>
                  {!c.revokedAt && <button className="btn btn-sm btn-danger" onClick={async () => { await api.revokeMcp(c.id); load(); }}>Disconnect</button>}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
