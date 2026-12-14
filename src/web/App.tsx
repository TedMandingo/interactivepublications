import React, { useEffect, useState } from 'react';
import { api, getSessionToken, setSessionToken } from './api.ts';
import { MarketingPage } from './pages/MarketingPage.tsx';
import { PlaygroundPage } from './pages/PlaygroundPage.tsx';
import { EditorPage } from './pages/EditorPage.tsx';
import { LoginWall, SettingsPage } from './pages/AuthAndSettingsPage.tsx';
import { AnalyticsPage, HelpCenterPage, MediaLibraryPage } from './pages/DashboardExtrasPage.tsx';

export function App() {
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');
  const [isAuthed, setIsAuthed] = useState<boolean>(() => Boolean(getSessionToken()));
  const [balance, setBalance] = useState<number>(0);
  const [userName, setUserName] = useState<string>('Creator');
  const [planName, setPlanName] = useState<string>('Free Plan');
  const [wsName, setWsName] = useState<string>('Workspace');
  const [showCreateMenu, setShowCreateMenu] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);

  const navigate = (to: string) => {
    const [pathOnly] = to.split('#');
    window.history.pushState(null, '', to);
    setRoute(pathOnly.split('?')[0] || '/');
    setShowCreateMenu(false);
  };

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshMe = () => {
    if (!getSessionToken()) {
      setIsAuthed(false);
      return;
    }
    api
      .me()
      .then((d) => {
        setIsAuthed(true);
        setBalance(d.balance);
        setUserName(d.user.name);
        setPlanName(d.plan.name);
        setWsName(d.workspace.name);
      })
      .catch(() => {
        setSessionToken(null);
        setIsAuthed(false);
      });
  };

  useEffect(() => {
    refreshMe();
  }, []);

  const handleUseTemplate = async (templateId: string) => {
    if (!isAuthed) {
      localStorage.setItem('scrollcraft_pending_template', templateId);
      navigate('/auth/login');
      return;
    }
    const res = await api.createStory({ templateId });
    navigate(`/editor/${res.story.id}`);
  };

  const handleTryWcfgInEditor = async (wcfg: string) => {
    if (!isAuthed) {
      localStorage.setItem('scrollcraft_pending_wcfg', wcfg);
      navigate('/auth/login');
      return;
    }
    const res = await api.createStory({ wcfg });
    navigate(`/editor/${res.story.id}`);
  };

  const handleAuthed = async () => {
    refreshMe();
    const pendingTpl = localStorage.getItem('scrollcraft_pending_template');
    const pendingWcfg = localStorage.getItem('scrollcraft_pending_wcfg');
    if (pendingTpl) {
      localStorage.removeItem('scrollcraft_pending_template');
      const res = await api.createStory({ templateId: pendingTpl });
      navigate(`/editor/${res.story.id}`);
      return;
    }
    if (pendingWcfg) {
      localStorage.removeItem('scrollcraft_pending_wcfg');
      const res = await api.createStory({ wcfg: pendingWcfg });
      navigate(`/editor/${res.story.id}`);
      return;
    }
    navigate('/app');
  };

  const isInsideCanvasIframe =
    typeof window !== 'undefined' &&
    window.frameElement &&
    window.frameElement.getAttribute('data-sc-canvas') === 'true';
  if (isInsideCanvasIframe) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', fontFamily: 'system-ui' }}>
        Canvas preview paused to prevent nested editor frames.
      </div>
    );
  }

  const isAuthRoute = route === '/login' || route === '/auth/login' || route === '/auth/register';
  const isEditorCanvasRoute = route.startsWith('/editor/');
  const isProtectedRoute = isEditorCanvasRoute || route === '/app' || route === '/settings' || route === '/analytics';

  if (isAuthRoute || (isProtectedRoute && !isAuthed)) {
    return (
      <LoginWall
        initialMode={route === '/auth/register' ? 'register' : 'login'}
        navigate={navigate}
        onAuthed={handleAuthed}
      />
    );
  }

  // Dedicated full-bleed 2-pane Editor
  if (isEditorCanvasRoute) {
    return (
      <EditorPage
        storyId={route.slice('/editor/'.length)}
        navigate={navigate}
        balance={balance}
        onBalanceChange={setBalance}
      />
    );
  }

  return (
    <div className="app-layout" style={!sidebarOpen ? { gridTemplateColumns: '64px 1fr' } : undefined}>
      {/* Original Left Sidebar Layout (matched to app.scrollytelling.ai) */}
      <aside className="app-sidebar">
        <div>
          <div className="brand">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }} onClick={() => navigate('/')}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="sc-aurora-mark" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#d8b4fe" />
                    <stop offset="50%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#0077ff" />
                  </linearGradient>
                </defs>
                <circle cx="12" cy="12" r="11" fill="url(#sc-aurora-mark)" />
                <path d="M12 5.5C12.3 9.2 14.8 11.7 18.5 12C14.8 12.3 12.3 14.8 12 18.5C11.7 14.8 9.2 12.3 5.5 12C9.2 11.7 11.7 9.2 12 5.5Z" fill="#0f172a" />
                <circle cx="16.2" cy="16.2" r="1.35" fill="#0f172a" />
              </svg>
              {sidebarOpen && <span className="brand-gradient-text">scrollcraft</span>}
            </span>
            <button
              className="btn btn-sm"
              style={{ padding: '0.2rem 0.45rem' }}
              onClick={() => setSidebarOpen(!sidebarOpen)}
              title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            >
              {sidebarOpen ? '«' : '»'}
            </button>
          </div>

          {sidebarOpen && (
            <>
              {/* Workspace Switcher Card */}
              <div className="ws-card">
                <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{isAuthed ? wsName : 'Guest Workspace'}</div>
                <div className="muted" style={{ fontSize: '0.73rem' }}>
                  {isAuthed ? `${planName} · ${balance} credits remaining` : '50 free credits on signup'}
                </div>
                {isAuthed && (
                  <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.25rem' }}>
                    <button className="btn btn-sm" style={{ fontSize: '0.7rem', padding: '0.2rem 0.45rem' }} onClick={() => navigate('/settings?tab=workspace')}>Workspace</button>
                    <button className="btn btn-sm" style={{ fontSize: '0.7rem', padding: '0.2rem 0.45rem' }} onClick={() => navigate('/settings?tab=workspace')}>Invite</button>
                  </div>
                )}
              </div>

              {/* Create Split Button + More Ways to Create */}
              <div style={{ position: 'relative', marginTop: '0.75rem', display: 'flex', gap: '0.25rem' }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => navigate(isAuthed ? '/app' : '/auth/login')}
                >
                  + Create
                </button>
                <button
                  className="btn"
                  style={{ padding: '0.45rem 0.6rem' }}
                  onClick={() => setShowCreateMenu(!showCreateMenu)}
                  title="More ways to create"
                >
                  &#9662;
                </button>

                {showCreateMenu && (
                  <div className="card" style={{ position: 'absolute', top: '105%', left: 0, right: 0, zIndex: 60, padding: '0.65rem', display: 'grid', gap: '0.35rem' }}>
                    <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0 0.3rem' }}>CREATE WITH AI</div>
                    <button className="nav-btn" onClick={() => navigate(isAuthed ? '/app' : '/auth/login')}>Page</button>
                    <button className="nav-btn" onClick={() => navigate('/widgets/scroll-video')}>Widget</button>
                    <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.25rem 0.3rem 0' }}>START WITHOUT AI</div>
                    <button
                      className="nav-btn"
                      onClick={async () => {
                        if (!isAuthed) return navigate('/auth/login');
                        const res = await api.createStory({ templateId: 'data-storytelling-flagship' });
                        navigate(`/editor/${res.story.id}`);
                      }}
                    >
                      Blank page
                    </button>
                    <button className="nav-btn" onClick={() => navigate('/templates')}>From a template</button>
                  </div>
                )}
              </div>

              {/* Exact 5 Primary Nav Links + Widgets */}
              <nav className="side-nav" aria-label="Primary navigation">
                <button className={`nav-btn ${route === '/' || route === '/app' ? 'active' : ''}`} onClick={() => navigate(isAuthed ? '/app' : '/')}>
                  <span>Home</span>
                </button>
                <button className={`nav-btn ${route === '/analytics' ? 'active' : ''}`} onClick={() => navigate('/analytics')}>
                  <span>Analytics</span>
                </button>
                <button className={`nav-btn ${route === '/media' ? 'active' : ''}`} onClick={() => navigate('/media')}>
                  <span>Media</span>
                </button>
                <button className={`nav-btn ${route === '/templates' ? 'active' : ''}`} onClick={() => navigate('/templates')}>
                  <span>Templates</span>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: '0.72rem', opacity: 0.7 }}>151</span>
                </button>
                <button className={`nav-btn ${route.startsWith('/widgets') ? 'active' : ''}`} onClick={() => navigate('/widgets/scroll-video')}>
                  <span>Widgets</span>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: '0.72rem', opacity: 0.7 }}>35</span>
                </button>
                <button className={`nav-btn ${route.startsWith('/help') ? 'active' : ''}`} onClick={() => navigate('/help')}>
                  <span>Help</span>
                </button>
              </nav>
            </>
          )}
        </div>

        {/* Bottom User Menu */}
        {sidebarOpen && (
          <div style={{ display: 'grid', gap: '0.4rem', borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
            {isAuthed ? (
              <>
                <div style={{ padding: '0.25rem 0.4rem' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{userName}</div>
                  <div className="muted" style={{ fontSize: '0.72rem' }}>{planName} · {balance} credits</div>
                </div>
                <button className={`nav-btn ${route === '/settings' ? 'active' : ''}`} onClick={() => navigate('/settings?tab=preferences')}>
                  <span>Settings</span>
                </button>
                <button
                  className="nav-btn"
                  onClick={() => {
                    setSessionToken(null);
                    setIsAuthed(false);
                    navigate('/');
                  }}
                >
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <button className="btn btn-primary" onClick={() => navigate('/auth/login')}>
                Sign in
              </button>
            )}
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="app-main">
        {route.startsWith('/widgets/') ? (
          <PlaygroundPage
            slug={route.slice('/widgets/'.length) || 'scroll-video'}
            navigate={navigate}
            onTryInEditor={handleTryWcfgInEditor}
          />
        ) : route === '/analytics' ? (
          <AnalyticsPage navigate={navigate} />
        ) : route === '/media' ? (
          <MediaLibraryPage navigate={navigate} />
        ) : route.startsWith('/help') ? (
          <HelpCenterPage route={route} navigate={navigate} />
        ) : route === '/settings' ? (
          <SettingsPage onBalanceChange={setBalance} />
        ) : route === '/app' ? (
          <EditorPage navigate={navigate} balance={balance} onBalanceChange={setBalance} />
        ) : (
          <MarketingPage
            route={route}
            navigate={navigate}
            onUseTemplate={handleUseTemplate}
            onStartGeneratedStory={(id) => navigate(`/editor/${id}`)}
            isAuthed={isAuthed}
          />
        )}
      </div>
    </div>
  );
}
