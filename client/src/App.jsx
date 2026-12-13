import React, { useState, useEffect, useCallback } from 'react';
import { Home, Upload, BarChart3, GraduationCap } from 'lucide-react';
import { HomePage } from './pages/HomePage';
import { ImportPage } from './pages/ImportPage';
import { ExaminationPage } from './pages/ExaminationPage';
import { ResultsPage } from './pages/ResultsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';

function parseHash() {
  const hash = (window.location.hash || '#/').replace(/^#/, '');
  const parts = hash.split('/').filter(Boolean);
  if (parts.length === 0) return { page: 'home' };
  if (parts[0] === 'import') return { page: 'import' };
  if (parts[0] === 'analytics') return { page: 'analytics' };
  if (parts[0] === 'exam' && parts[1]) return { page: 'exam', attemptId: Number(parts[1]) };
  if (parts[0] === 'results' && parts[1]) return { page: 'results', attemptId: Number(parts[1]) };
  return { page: 'home' };
}

function toHash(route) {
  switch (route.page) {
    case 'import':
      return '#/import';
    case 'analytics':
      return '#/analytics';
    case 'exam':
      return `#/exam/${route.attemptId}`;
    case 'results':
      return `#/results/${route.attemptId}`;
    default:
      return '#/';
  }
}

export default function App() {
  const [route, setRoute] = useState(parseHash);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((nextRoute) => {
    const target = toHash(nextRoute);
    if (window.location.hash !== target) {
      window.location.hash = target;
    } else {
      setRoute(nextRoute);
    }
    window.scrollTo(0, 0);
  }, []);

  // Full-viewport distraction-free mode for the NTA Examination screen
  if (route.page === 'exam' && route.attemptId) {
    return <ExaminationPage attemptId={route.attemptId} onNavigate={navigate} />;
  }

  return (
    <div className="app-shell">
      <header className="app-navbar">
        <div className="app-navbar-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => navigate({ page: 'home' })}
          >
            <span className="brand-icon">
              <GraduationCap size={19} />
            </span>
            <span className="brand-text">
              <strong>Examnexa</strong>
              <span className="brand-badge">SCQP09</span>
            </span>
          </button>

          <nav className="nav-links">
            <button
              type="button"
              className={`nav-btn ${route.page === 'home' ? 'nav-btn-active' : ''}`}
              onClick={() => navigate({ page: 'home' })}
            >
              <Home size={15} />
              Home
            </button>
            <button
              type="button"
              className={`nav-btn ${route.page === 'import' ? 'nav-btn-active' : ''}`}
              onClick={() => navigate({ page: 'import' })}
            >
              <Upload size={15} />
              Import
            </button>
            <button
              type="button"
              className={`nav-btn ${route.page === 'analytics' ? 'nav-btn-active' : ''}`}
              onClick={() => navigate({ page: 'analytics' })}
            >
              <BarChart3 size={15} />
              Analytics
            </button>
          </nav>
        </div>
      </header>

      <main className="app-main">
        {route.page === 'home' && <HomePage onNavigate={navigate} />}
        {route.page === 'import' && <ImportPage onNavigate={navigate} />}
        {route.page === 'results' && route.attemptId && (
          <ResultsPage attemptId={route.attemptId} onNavigate={navigate} />
        )}
        {route.page === 'analytics' && <AnalyticsPage onNavigate={navigate} />}
      </main>
    </div>
  );
}
