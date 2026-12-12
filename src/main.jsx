import { lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Missing, Shell } from './components/Shared.jsx';
import { LiveCinemas, LiveCredits, LiveHome, LiveMovie, LiveMovies, LiveSeats, LiveShowtimes } from './pages/Live.jsx';
import { demoMode } from './api.js';
import './styles.css';

const DemoRoutes = lazy(() => import('./DemoRoutes.jsx'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pathname]);
  return null;
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter basename={demoMode ? '/demo' : '/'}>
    <Shell>
      <ScrollToTop />
      {demoMode ? <Suspense fallback={<p className="wrap space-top" role="status">Loading demo…</p>}><DemoRoutes /></Suspense> : <Routes>
        <Route path="/" element={<LiveHome />} />
        <Route path="/live" element={<LiveHome />} />
        <Route path="/now-showing" element={<LiveMovies />} />
        <Route path="/coming-soon" element={<LiveMovies upcoming />} />
        <Route path="/movies/:id" element={<LiveMovie />} />
        <Route path="/cinemas" element={<LiveCinemas />} />
        <Route path="/cinemas/:id" element={<LiveCinemas />} />
        <Route path="/showtimes" element={<LiveShowtimes />} />
        <Route path="/showtimes/:id/seats" element={<LiveSeats />} />
        <Route path="/credits" element={<LiveCredits />} />
        <Route path="*" element={<Missing />} />
      </Routes>}
    </Shell>
  </BrowserRouter>,
);
