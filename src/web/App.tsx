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

  const navigate = (to: string) => {
    const [pathOnly] = to.split('#');
    window.history.pushState(null, '', to);
    setRoute(pathOnly.split('?')[0] || '/');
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

  // Dedicated full-bleed Editor Canvas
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
    <div className="app-layout">
      {/* Left Sidebar Menu (like original app.scrollytelling.ai) */}
      <aside className="app-sidebar">
        <div>
          <div className="brand" onClick={() => navigate('/')}>
            <span className="brand-dot" />
            <span>scrollcraft</span>
          </div>

          <button
            className="btn btn-primary"
            style={{ width: '100%', marginTop: '0.9rem', justifyContent: 'flex-start' }}
            onClick={() => navigate(isAuthed ? '/app' : '/auth/login')}
          >
            <span>+</span>
            <span>{isAuthed ? 'New Story' : 'Try ScrollCraft'}</span>
          </button>

          <nav className="side-nav" aria-label="Primary navigation">
            <button className={`nav-btn ${route === '/' ? 'active' : ''}`} onClick={() => navigate('/')}>
              <span>Home</span>
            </button>
            <button className={`nav-btn ${route === '/app' ? 'active' : ''}`} onClick={() => navigate('/app')}>
              <span>Your Stories</span>
            </button>
            <button className={`nav-btn ${route === '/analytics' ? 'active' : ''}`} onClick={() => navigate('/analytics')}>
              <span>Analytics</span>
            </button>
            <button className={`nav-btn ${route === '/media' ? 'active' : ''}`} onClick={() => navigate('/media')}>
              <span>Media</span>
              <span style={{ fontFamily: 'var(--mono)', fontSize: '0.72rem', opacity: 0.8 }}>16</span>
            </button>
            <button className={`nav-btn ${route === '/templates' ? 'active' : ''}`} onClick={() => navigate('/templates')}>
              <span>Templates</span>
              <span style={{ fontFamily: 'var(--mono)', fontSize: '0.72rem', opacity: 0.8 }}>151</span>
            </button>
            <button className={`nav-btn ${route.startsWith('/widgets') ? 'active' : ''}`} onClick={() => navigate('/widgets/scroll-video')}>
              <span>Widgets</span>
              <span style={{ fontFamily: 'var(--mono)', fontSize: '0.72rem', opacity: 0.8 }}>35</span>
            </button>
            <button className={`nav-btn ${route.startsWith('/tools/') ? 'active' : ''}`} onClick={() => navigate('/tools/data-storytelling-maker/')}>
              <span>Free Makers</span>
            </button>
            <button className={`nav-btn ${route === '/help' ? 'active' : ''}`} onClick={() => navigate('/help')}>
              <span>Help</span>
            </button>
            <button className={`nav-btn ${route === '/settings' ? 'active' : ''}`} onClick={() => navigate('/settings?tab=preferences')}>
              <span>Settings</span>
            </button>
          </nav>
        </div>

        <div style={{ display: 'grid', gap: '0.5rem', borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
          {isAuthed ? (
            <>
              <button className="btn btn-sm" style={{ justifyContent: 'space-between' }} onClick={() => navigate('/settings?tab=billing')}>
                <span>Credits</span>
                <span style={{ color: 'var(--accent)', fontFamily: 'var(--mono)' }}>{balance} cr</span>
              </button>
              <button
                className="btn btn-sm"
                onClick={() => {
                  setSessionToken(null);
                  setIsAuthed(false);
                  navigate('/');
                }}
              >
                Sign out
              </button>
            </>
          ) : (
            <button className="btn btn-sm" onClick={() => navigate('/auth/login')}>
              Sign in &rarr;
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area with Ethiack-style Mono Section Crumb Bar */}
      <div className="app-main">
        <div className="mono-crumb-bar">
          <div className="mono-crumb-list">
            <span className={`mono-crumb-item ${route === '/' ? 'active' : ''}`} onClick={() => navigate('/')}>index.page</span>
            <span className={`mono-crumb-item ${route.startsWith('/widgets') ? 'active' : ''}`} onClick={() => navigate('/widgets/scroll-video')}>widgets.section</span>
            <span className={`mono-crumb-item ${route === '/templates' ? 'active' : ''}`} onClick={() => navigate('/templates')}>templates.section</span>
            <span className={`mono-crumb-item ${route.startsWith('/tools/') ? 'active' : ''}`} onClick={() => navigate('/tools/data-storytelling-maker/')}>makers.section</span>
            <span className={`mono-crumb-item ${route === '/app' ? 'active' : ''}`} onClick={() => navigate('/app')}>studio.section</span>
          </div>
          <span>console.log · ready</span>
        </div>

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
        ) : route === '/help' ? (
          <HelpCenterPage />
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
