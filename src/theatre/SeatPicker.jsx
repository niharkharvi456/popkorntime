import { Component, lazy, Suspense, useEffect, useState } from 'react';
import { money } from '../components/Shared.jsx';

const Scene = lazy(() => import('./AuditoriumScene.jsx'));
const legend = [['available', 'Available'], ['selected', 'Selected'], ['held', 'Held'], ['booked', 'Booked']];

function canRender3D() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function SeatMap({ auditorium, seatStates, selected, onSelect }) {
  return <div className="seat-map" role="region" aria-label="2D seat map" tabIndex={0}>
    <div className="seat-grid">
      <p className="screen-indicator">Screen</p>
      {auditorium.rows.map((row) => <div className="seat-row" key={row.id} role="group" aria-label={'Row ' + row.id}>
        <span aria-hidden="true">{row.id}</span>
        {row.seats.map((seat) => {
          const selectedSeat = selected.includes(seat.id);
          const state = selectedSeat ? 'selected' : seatStates[seat.id] || 'available';
          const unavailable = state === 'booked' || state === 'held';
          return <button type="button" key={seat.id} data-state={state} aria-pressed={selectedSeat}
            aria-label={seat.id + ', ' + seat.category + ', ' + money(seat.price) + ', ' + state}
            title={seat.id + ' · ' + seat.category + ' · ' + money(seat.price)}
            disabled={unavailable} className={row.aisles.includes(seat.number) ? 'map-seat aisle-next' : 'map-seat'}
            onClick={() => onSelect(seat.id)}>{seat.number}</button>;
        })}
        <span aria-hidden="true">{row.id}</span>
      </div>)}
    </div>
  </div>;
}

export default function SeatPicker({ auditorium, seatStates, selected, onSelect }) {
  const [webgl, setWebgl] = useState(canRender3D);
  const [mode, setMode] = useState(webgl ? '3d' : '2d');
  const [reduce, setReduce] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [command, setCommand] = useState({ type: reduce ? 'overview' : 'entrance' });
  const [hovered, setHovered] = useState(null);
  const [compareId, setCompareId] = useState('');
  const previewId = selected.includes(compareId) ? compareId : selected[0];
  useEffect(() => {
    if (command.type === 'preview' && !selected.includes(command.id)) setCommand({ type: 'overview' });
  }, [command, selected]);
  const active = auditorium.seats.find((seat) => seat.id === (hovered || (command.type === 'preview' ? command.id : previewId)));
  function overview() { setCommand({ type: 'overview' }); }
  function useFallback() { setWebgl(false); setMode('2d'); }
  function switchMode(next) { setMode(next); setHovered(null); overview(); }

  return <section className="theatre-picker" aria-label="Auditorium seat picker">
    <div className="theatre-toolbar">
      <div className="actions" aria-label="Seat map mode">
        <button className="outline" type="button" aria-pressed={mode === '3d'} disabled={!webgl} onClick={() => switchMode('3d')}>3D auditorium</button>
        <button className="outline" type="button" aria-pressed={mode === '2d'} onClick={() => switchMode('2d')}>2D seat map</button>
      </div>
      {mode === '3d' && <div className="actions">
        {command.type === 'entrance' && <button type="button" className="outline" onClick={() => setCommand({ type: 'skip' })}>Skip animation</button>}
        <button type="button" className="outline" onClick={overview}>{command.type === 'preview' ? 'Back to overview' : 'Reset camera'}</button>
        <label className="motion-toggle"><input type="checkbox" checked={reduce} onChange={(event) => { setReduce(event.target.checked); overview(); }} /> Reduce motion</label>
      </div>}
    </div>
    {!webgl && <p className="muted">3D is unavailable on this device. Choose seats from the 2D map.</p>}
    {mode === '3d' ? <div className="theatre-canvas" aria-label="Interactive 3D auditorium">
      <SceneBoundary onFailure={useFallback}>
        <Suspense fallback={<p role="status" className="scene-loading">Loading auditorium…</p>}>
          <Scene auditorium={auditorium} seatStates={seatStates} selected={selected} command={command} reduced={reduce}
            onSelect={onSelect} onHover={setHovered} onFailure={useFallback}
            onEntranceComplete={() => setCommand((previous) => previous.type === 'entrance' ? { type: 'ready' } : previous)} />
        </Suspense>
      </SceneBoundary>
    </div> : <SeatMap auditorium={auditorium} seatStates={seatStates} selected={selected} onSelect={onSelect} />}
    <div className="theatre-toolbar theatre-footer">
      <ul className="seat-legend" aria-label="Seat availability">{legend.map(([key, label]) => <li key={key}><span data-state={key} />{label}</li>)}</ul>
      {active && mode === '3d' && <p className="muted">{active.id} · {active.category} · {money(active.price)}</p>}
      {mode === '3d' && <div className="actions">
        {selected.length > 1 && <label className="compare-label">Compare seat<select value={previewId} onChange={(event) => {
          setCompareId(event.target.value);
          if (command.type === 'preview') setCommand({ type: 'preview', id: event.target.value });
        }}>{selected.map((id) => <option key={id}>{id}</option>)}</select></label>}
        <button className="outline" type="button" disabled={!previewId} onClick={() => setCommand({ type: 'preview', id: previewId })}>View From Seat</button>
      </div>}
    </div>
  </section>;
}
