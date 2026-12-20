import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Pt } from '../engine/params';
import type { HandleRole, Scene } from '../engine/scene';
import { drawScene } from './draw';

export interface HandleEvent {
  role: HandleRole;
  index: number;
  /** neue Lage in Motivkoordinaten, normalisiert (0–1) */
  pt: Pt;
  phase: 'move' | 'end';
}

export interface ArtboardProps {
  scene: Scene | null;
  busy: boolean;
  error: ReactNode;
  stale: boolean;
  gray: boolean;
  showGuides: boolean;
  showCollisions: boolean;
  selectedGroup: string | null;
  onSelectGroup: (id: string | null) => void;
  onHandle: (e: HandleEvent) => void;
  onAddPathPoint: (pt: Pt) => void;
  onRemovePathPoint: (index: number) => void;
  /** Leiste unter der Vorschau (Schnellregler, Schalter) */
  bar?: ReactNode;
  statsLabels: { branches: string; groups: string };
}

const ROLE_LABEL: Record<HandleRole, string> = {
  bahn: 'Bahnpunkt',
  start: 'Startpunkt',
  startB: 'Startpunkt Feld B',
  zentrum: 'Zentrum',
  schwerpunkt: 'Schwerpunkt',
};

/**
 * Vorschau mit Hilfsebene. Die Hilfsebene (Bahn, Griffe, Auswahl,
 * Kollisionen) ist ein eigenes SVG über der Leinwand und gelangt nie in den
 * Export. Der Ansichtszoom verändert nur die Darstellung.
 */
export function Artboard(props: ArtboardProps) {
  const { scene } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [fitWidth, setFitWidth] = useState(800);
  const [viewZoom, setViewZoom] = useState<number | 'fit'>('fit');
  const [drag, setDrag] = useState<{ role: HandleRole; index: number; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const maxH = parseFloat(getComputedStyle(el).maxHeight);
      const availH = Number.isFinite(maxH) ? Math.min(maxH, r.height || maxH) : r.height;
      const pad = window.innerWidth < 860 ? 12 : 24;
      if (!scene) return setFitWidth(Math.max(120, r.width - pad));
      const aspect = scene.viewport.width / scene.viewport.height;
      setFitWidth(Math.max(120, Math.min(r.width - pad, (availH - pad) * aspect)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scene?.viewport.width, scene?.viewport.height]);

  const W = scene?.viewport.width ?? 1200;
  const H = scene?.viewport.height ?? 900;
  const cssWidth = viewZoom === 'fit' ? fitWidth : W * viewZoom;
  const cssHeight = (cssWidth * H) / W;
  const dragging = drag !== null;

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !scene) return;
    // Beim Ziehen mit einfacher Pixeldichte zeichnen, nach dem Loslassen in voller Auflösung
    const dpr = dragging ? 1 : Math.min(3, window.devicePixelRatio || 1);
    drawScene(c, scene, cssWidth, { gray: props.gray, dpr });
    c.dataset.rendered = String(scene.stats.circles);
  }, [scene, cssWidth, props.gray, dragging]);

  const t = scene?.transform ?? { scale: 1, tx: 0, ty: 0 };
  /** Bildschirm → Motivkoordinaten (vor dem Ausschnitt) */
  const toArt = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    const vy = ((clientY - r.top) / r.height) * H;
    return { x: (vx - t.tx) / t.scale, y: (vy - t.ty) / t.scale };
  };
  const norm = (x: number, y: number): Pt => ({
    x: Math.min(1.05, Math.max(-0.05, x / W)),
    y: Math.min(1.05, Math.max(-0.05, y / H)),
  });

  const onCanvasClick = (ev: React.MouseEvent) => {
    if (!scene) return;
    const p = toArt(ev.clientX, ev.clientY);
    let best: string | null = null;
    let bestD = Infinity;
    for (const g of scene.groups) {
      const d = Math.hypot(g.cx - p.x, g.cy - p.y);
      if (d < Math.max(g.r, 6) && d / Math.max(g.r, 6) < bestD) {
        bestD = d / Math.max(g.r, 6);
        best = g.id;
      }
    }
    props.onSelectGroup(best);
  };

  const onBahnDouble = (ev: React.MouseEvent) => {
    ev.stopPropagation();
    const p = toArt(ev.clientX, ev.clientY);
    props.onAddPathPoint(norm(p.x, p.y));
  };

  const handles = scene?.guides.handles ?? [];
  const guide = scene?.guides.path ?? [];
  // Bahn als Linienzug der Mittellinie und als Fläche (beidseitig halbe Breite)
  let centerD = '';
  let left: string[] = [];
  let right: string[] = [];
  for (let i = 0; i + 2 < guide.length; i += 3) {
    const x = guide[i], y = guide[i + 1], hw = guide[i + 2];
    centerD += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    const j = Math.min(guide.length - 3, i + 3), k = Math.max(0, i - 3);
    const tx = guide[j] - guide[k], ty = guide[j + 1] - guide[k + 1];
    const l = Math.hypot(tx, ty) || 1;
    const nx = -ty / l, ny = tx / l;
    left.push(`${(x + nx * hw).toFixed(1)} ${(y + ny * hw).toFixed(1)}`);
    right.push(`${(x - nx * hw).toFixed(1)} ${(y - ny * hw).toFixed(1)}`);
  }
  const bandD = left.length ? 'M' + left.join('L') + 'L' + right.reverse().join('L') + 'Z' : '';
  left = [];
  right = [];
  const sel = scene?.groups.find((g) => g.id === props.selectedGroup) ?? null;
  const k = 1 / t.scale;
  const bahnCount = handles.filter((h) => h.role === 'bahn').length;

  const startDrag = (ev: React.PointerEvent, role: HandleRole, index: number, x: number, y: number) => {
    ev.stopPropagation();
    ev.preventDefault();
    if (ev.button === 2 || (ev.altKey && role === 'bahn')) {
      if (role === 'bahn') props.onRemovePathPoint(index);
      return;
    }
    (ev.target as Element).setPointerCapture(ev.pointerId);
    setDrag({ role, index, x, y });
  };
  const moveDrag = (ev: React.PointerEvent) => {
    if (!drag) return;
    const p = toArt(ev.clientX, ev.clientY);
    setDrag({ ...drag, x: p.x, y: p.y });
    props.onHandle({ role: drag.role, index: drag.index, pt: norm(p.x, p.y), phase: 'move' });
  };
  const endDrag = (ev: React.PointerEvent) => {
    if (!drag) return;
    const p = toArt(ev.clientX, ev.clientY);
    props.onHandle({ role: drag.role, index: drag.index, pt: norm(p.x, p.y), phase: 'end' });
    setDrag(null);
  };
  const keyHandle = (ev: React.KeyboardEvent, role: HandleRole, index: number, x: number, y: number) => {
    const step = (ev.shiftKey ? 0.02 : 0.005);
    let dx = 0, dy = 0;
    if (ev.key === 'ArrowLeft') dx = -step;
    else if (ev.key === 'ArrowRight') dx = step;
    else if (ev.key === 'ArrowUp') dy = -step;
    else if (ev.key === 'ArrowDown') dy = step;
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && role === 'bahn') {
      ev.preventDefault();
      props.onRemovePathPoint(index);
      return;
    } else return;
    ev.preventDefault();
    props.onHandle({ role, index, pt: norm(x + dx * W, y + dy * H), phase: 'end' });
  };

  const current = viewZoom === 'fit' ? fitWidth / W : viewZoom;

  return (
    <section className="artboard" aria-label="Vorschau">
      <div className="artboard-scroll" ref={wrapRef}>
        <div className="art-stack" style={{ width: cssWidth, height: cssHeight }}>
          <canvas
            ref={canvasRef}
            className={'art-canvas' + (props.stale ? ' is-stale' : '')}
            style={{ width: cssWidth, height: cssHeight }}
            role="img"
            aria-label={scene ? `Generiertes Motiv mit ${scene.stats.circles.toLocaleString('de-DE')} Kreisen` : 'Motiv wird erzeugt'}
            data-testid="artboard-canvas"
          />
          {scene ? (
            <svg
              ref={svgRef}
              className="art-overlay"
              viewBox={`0 0 ${W} ${H}`}
              width={cssWidth}
              height={cssHeight}
              onClick={onCanvasClick}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onContextMenu={(e) => e.preventDefault()}
              data-testid="overlay"
              aria-label="Hilfsebene: Bahn, Griffe und Auswahl (wird nicht exportiert)"
            >
              <g transform={`matrix(${t.scale} 0 0 ${t.scale} ${t.tx} ${t.ty})`}>
                {props.showGuides && bandD ? (
                  <g className="guide-bahn" onDoubleClick={bahnCount < 5 ? onBahnDouble : undefined}>
                    <path d={bandD} className="bahn-band" style={{ strokeWidth: 1.2 * k }} />
                    <path d={centerD} className="bahn-center" style={{ strokeWidth: 1 * k, strokeDasharray: `${6 * k} ${5 * k}` }} />
                  </g>
                ) : null}
                {props.showCollisions
                  ? scene.groups.filter((g) => g.limited > 0 || g.overlaps.length).map((g) => (
                    <circle key={g.id} cx={g.cx} cy={g.cy} r={g.r} className={g.limited ? 'mark-limited' : 'mark-overlap'} style={{ strokeWidth: 1.5 * k }} data-testid="collision-mark" />
                  ))
                  : null}
                {sel ? <circle cx={sel.cx} cy={sel.cy} r={sel.r + 3 * k} className="mark-selected" style={{ strokeWidth: 2 * k, strokeDasharray: `${4 * k} ${3 * k}` }} data-testid="selected-mark" /> : null}
                {props.showGuides
                  ? handles.map((h) => {
                    const live = drag && drag.role === h.role && drag.index === h.index;
                    // Griffe außerhalb der Fläche (z. B. Startpunkte an der Kante) am Rand sichtbar halten
                    const inset = 8 / current;
                    const cl = (v: number, off: number, max: number) => (Math.min(max - inset, Math.max(inset, v * t.scale + off)) - off) / t.scale;
                    const x = cl(live ? drag.x : h.x, t.tx, W);
                    const y = cl(live ? drag.y : h.y, t.ty, H);
                    const manual = scene.guides.manual[h.role];
                    return (
                      <g key={h.role + h.index} className={`handle handle-${h.role}${manual ? ' is-manual' : ''}`}
                        transform={`translate(${x} ${y})`}
                        tabIndex={0}
                        role="button"
                        aria-label={`${ROLE_LABEL[h.role]} ${h.index + 1}${manual ? ' (gesetzt)' : ' (automatisch)'} – ziehen oder Pfeiltasten${h.role === 'bahn' ? ', Entf entfernt' : ''}`}
                        data-testid={`handle-${h.role}-${h.index}`}
                        onPointerDown={(e) => startDrag(e, h.role, h.index, h.x, h.y)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => keyHandle(e, h.role, h.index, h.x, h.y)}
                      >
                        <circle r={14 * k / current} className="handle-hit" />
                        {h.role === 'schwerpunkt'
                          ? <path d={`M${-7 * k / current} 0L0 ${-7 * k / current}L${7 * k / current} 0L0 ${7 * k / current}Z`} className="handle-dot" style={{ strokeWidth: 1.5 * k / current }} />
                          : <circle r={(h.role === 'bahn' ? 6 : 5) * k / current} className="handle-dot" style={{ strokeWidth: 1.5 * k / current }} />}
                      </g>
                    );
                  })
                  : null}
              </g>
            </svg>
          ) : null}
        </div>
      </div>
      <div className="artboard-bar">
        {props.bar}
        <div className="bar-row">
          <div className="view-zoom" role="group" aria-label="Ansichtszoom (nur Ansicht, kein Einfluss auf den Export)">
            <button type="button" onClick={() => setViewZoom(Math.max(0.1, current / 1.25))} aria-label="Ansicht verkleinern">−</button>
            <button type="button" onClick={() => setViewZoom('fit')} aria-pressed={viewZoom === 'fit'}>Einpassen</button>
            <button type="button" onClick={() => setViewZoom(Math.min(8, current * 1.25))} aria-label="Ansicht vergrößern">+</button>
            <span className="zoom-readout" aria-live="polite">Ansicht {Math.round(current * 100)} %</span>
          </div>
          {scene ? (
            <dl className="stats" data-testid="stats">
              <div><dt>{props.statsLabels.branches}</dt><dd data-testid="stat-branches">{scene.stats.activeBranches.toLocaleString('de-DE')}</dd></div>
              <div><dt>{props.statsLabels.groups}</dt><dd data-testid="stat-groups">{scene.stats.groups.toLocaleString('de-DE')}</dd></div>
              <div><dt>Kreise</dt><dd data-testid="stat-circles">{scene.stats.circles.toLocaleString('de-DE')}</dd></div>
              {scene.stats.limitedCircles ? <div className="is-warn"><dt>am Freiraum begrenzt</dt><dd data-testid="stat-limited">{scene.stats.limitedCircles.toLocaleString('de-DE')}</dd></div> : null}
            </dl>
          ) : null}
          <span className="busy" aria-live="polite">{props.busy ? 'Berechne …' : ''}</span>
        </div>
      </div>
      {props.error ? <div className="notice notice-error" role="alert" data-testid="gen-error">{props.error}</div> : null}
      {scene?.notes.map((n) => (
        <p key={n} className="notice" role="status">{n}</p>
      ))}
    </section>
  );
}
