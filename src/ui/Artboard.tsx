import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Scene } from '../engine/scene';
import { renderSceneToCanvas } from '../render/canvas';
import { computeLayout } from '../render/printGeometry';

/**
 * Vorschau. Der Ansichtszoom verändert ausschließlich die Darstellung –
 * Szene, Bildausschnitt und Export bleiben unberührt.
 */
export function Artboard(props: { scene: Scene | null; busy: boolean; error: string | null; stale: boolean }) {
  const { scene } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fitWidth, setFitWidth] = useState(800);
  const [viewZoom, setViewZoom] = useState<number | 'fit'>('fit');

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      // Auf dem Smartphone bestimmt die maximale Höhe des Bereichs die Größe, sonst die tatsächliche Höhe
      const maxH = parseFloat(getComputedStyle(el).maxHeight);
      const availH = Number.isFinite(maxH) ? maxH : r.height;
      const pad = window.innerWidth < 860 ? 16 : 24;
      if (!scene) return setFitWidth(Math.max(120, r.width - pad));
      const aspect = scene.viewport.width / scene.viewport.height;
      setFitWidth(Math.max(120, Math.min(r.width - pad, (availH - pad) * aspect)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [scene?.viewport.width, scene?.viewport.height]);

  const cssWidth = viewZoom === 'fit' ? fitWidth : (scene?.viewport.width ?? 1200) * viewZoom;
  const cssHeight = scene ? (cssWidth * scene.viewport.height) / scene.viewport.width : (cssWidth * 3) / 4;

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !scene) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const pw = Math.max(1, Math.round(cssWidth * dpr));
    const ph = Math.max(1, Math.round(cssHeight * dpr));
    if (c.width !== pw) c.width = pw;
    if (c.height !== ph) c.height = ph;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const layout = computeLayout(scene, { widthMm: scene.viewport.width, heightMm: scene.viewport.height, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
    renderSceneToCanvas(scene, { ctx, pixelWidth: pw, pixelHeight: ph }, { layout, transparent: false });
    c.dataset.rendered = String(scene.stats.circles);
  }, [scene, cssWidth, cssHeight]);

  const zoomTo = (z: number | 'fit') => setViewZoom(z);
  const current = viewZoom === 'fit' ? fitWidth / (scene?.viewport.width ?? 1200) : viewZoom;

  return (
    <section className="artboard" aria-label="Vorschau">
      <div className="artboard-scroll" ref={wrapRef} tabIndex={0} aria-label="Bildfläche, mit Pfeiltasten scrollbar, wenn vergrößert">
        <canvas
          ref={canvasRef}
          className={'art-canvas' + (props.stale ? ' is-stale' : '')}
          style={{ width: cssWidth, height: cssHeight }}
          role="img"
          aria-label={scene ? `Generiertes Motiv mit ${scene.stats.circles.toLocaleString('de-DE')} Kreisen` : 'Motiv wird erzeugt'}
          data-testid="artboard-canvas"
        />
      </div>
      <div className="artboard-bar">
        <div className="view-zoom" role="group" aria-label="Ansichtszoom (nur Ansicht)">
          <button type="button" onClick={() => zoomTo(Math.max(0.1, current / 1.25))} aria-label="Ansicht verkleinern">−</button>
          <button type="button" onClick={() => zoomTo('fit')} aria-pressed={viewZoom === 'fit'}>Einpassen</button>
          <button type="button" onClick={() => zoomTo(1)} aria-pressed={viewZoom === 1}>100 %</button>
          <button type="button" onClick={() => zoomTo(Math.min(8, current * 1.25))} aria-label="Ansicht vergrößern">+</button>
          <span className="zoom-readout" aria-live="polite">Ansicht {Math.round(current * 100)} %</span>
        </div>
        {scene ? (
          <dl className="stats" data-testid="stats">
            <div><dt>Aktive Äste</dt><dd data-testid="stat-branches">{scene.stats.activeBranches.toLocaleString('de-DE')}</dd></div>
            <div><dt>Hauptblüten</dt><dd data-testid="stat-blossoms">{scene.stats.mainBlossoms.toLocaleString('de-DE')}</dd></div>
            <div><dt>Gezeichnete Kreise</dt><dd data-testid="stat-circles">{scene.stats.circles.toLocaleString('de-DE')}</dd></div>
          </dl>
        ) : null}
        <span className="busy" aria-live="polite">{props.busy ? 'Berechne …' : ''}</span>
      </div>
      {props.error ? <p className="notice notice-error" role="alert">{props.error}</p> : null}
      {scene?.notes.map((n) => (
        <p key={n} className="notice" role="status">{n}</p>
      ))}
    </section>
  );
}
