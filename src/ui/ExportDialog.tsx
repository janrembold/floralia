import { useEffect, useMemo, useRef, useState } from 'react';
import type { Scene } from '../engine/scene';
import { renderSceneToCanvas } from '../render/canvas';
import { buildSvg, exportLayout } from '../render/exportFile';
import { preflight } from '../render/preflight';
import { MAX_BLEED_MM, MAX_FORMAT_MM, MIN_FORMAT_MM, PRESETS, computeLayout, mmToPx, orient, rasterBytes, rasterFeasible } from '../render/printGeometry';
import { exportFileName, type ExportSettings, type Project } from '../state/project';

export interface ExportDialogProps {
  project: Project;
  /** Wartet auf exakt die Szene des aktuellen Zustands */
  getScene: () => Promise<Scene | null>;
  onChange: (e: ExportSettings) => void;
  onFocus?: (fx: number, fy: number) => void;
  /** blasse Hintergrundlinien getrennt schalten (verändert die Szene, nicht die Geometrie des Hauptmotivs) */
  onBackground?: (v: boolean) => void;
  onClose: () => void;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const mb = (b: number) => (b / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' MB';
const mm = (v: number | null, d = 2) => (v === null ? '–' : v.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d }) + ' mm');

export function ExportDialog(p: ExportDialogProps) {
  const e = p.project.export;
  const [scene, setScene] = useState<Scene | null>(null);
  const [status, setStatus] = useState('');
  const [compare, setCompare] = useState<'vorher' | 'nachher'>('nachher');
  const [showCritical, setShowCritical] = useState(true);
  const [pngMode, setPngMode] = useState<'bild' | 'format'>('bild');
  const dialogRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let alive = true;
    p.getScene().then((s) => alive && setScene(s));
    return () => { alive = false; };
  }, [p.getScene, p.project.settings]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>('select, input, button')?.focus();
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') p.onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (patch: Partial<ExportSettings>) => p.onChange({ ...e, ...patch });
  const layout = useMemo(() => (scene ? exportLayout(p.project, scene) : null), [scene, p.project]);
  const report = useMemo(() => (scene && layout ? preflight(scene, layout, e.thresholdMm, 0) : null), [scene, layout, e.thresholdMm]);
  const reportFixed = useMemo(() => (scene && layout && e.minStrokeFix ? preflight(scene, layout, e.thresholdMm, e.thresholdMm) : null), [scene, layout, e.thresholdMm, e.minStrokeFix]);

  const sceneAspect = scene ? scene.viewport.width / scene.viewport.height : 4 / 3;
  const formatAspect = e.widthMm / e.heightMm;
  const aspectDiffers = Math.abs(sceneAspect - formatAspect) > 0.005;
  const landscape = e.widthMm >= e.heightMm;
  const preset = PRESETS.find((x) => { const [w, h] = orient(x.w, x.h, landscape); return Math.abs(w - e.widthMm) < 0.01 && Math.abs(h - e.heightMm) < 0.01; });

  // Vorschau des Dokuments inklusive Beschnitt
  useEffect(() => {
    const c = previewRef.current;
    if (!c || !scene || !layout) return;
    const maxW = 560;
    const aspect = layout.viewBox.width / layout.viewBox.height;
    const w = aspect >= 1 ? maxW : Math.round(maxW * 0.75 * aspect);
    const h = Math.round(w / aspect);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.style.width = w + 'px';
    c.style.height = h + 'px';
    const ctx = c.getContext('2d')!;
    const fix = e.minStrokeFix && compare === 'nachher' ? e.thresholdMm : 0;
    renderSceneToCanvas(scene, { ctx, pixelWidth: c.width, pixelHeight: c.height }, { layout, transparent: e.transparent, minStrokeMm: fix });
    const k = c.width / layout.viewBox.width;
    const toPx = (x: number, y: number) => [(x - layout.viewBox.x) * k, (y - layout.viewBox.y) * k];
    ctx.save();
    // Beschnittzone abdunkeln und Schnittkante zeigen (nur Vorschau, nie im Kunstwerk)
    if (e.showTrim) {
      const [tx, ty] = toPx(layout.trim.x, layout.trim.y);
      const tw = layout.trim.width * k;
      const th = layout.trim.height * k;
      ctx.fillStyle = 'rgba(40,30,30,0.28)';
      ctx.fillRect(0, 0, c.width, ty);
      ctx.fillRect(0, ty + th, c.width, c.height - ty - th);
      ctx.fillRect(0, ty, tx, th);
      ctx.fillRect(tx + tw, ty, c.width - tx - tw, th);
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.strokeStyle = '#b0213a';
      ctx.lineWidth = 1.2 * dpr;
      ctx.strokeRect(tx, ty, tw, th);
    }
    if (layout.clipToArtwork) {
      const [ax, ay] = toPx(0, 0);
      ctx.setLineDash([2 * dpr, 3 * dpr]);
      ctx.strokeStyle = '#3b6ea8';
      ctx.lineWidth = 1 * dpr;
      ctx.strokeRect(ax, ay, scene.viewport.width * k, scene.viewport.height * k);
    }
    if (showCritical && report) {
      const list = (fix ? reportFixed : report)?.critical ?? [];
      ctx.setLineDash([]);
      ctx.strokeStyle = '#e0002a';
      ctx.lineWidth = 1.5 * dpr;
      for (const it of list) {
        const [x, y] = toPx(layout.trim.x + it.u * layout.trim.width, layout.trim.y + it.v * layout.trim.height);
        ctx.beginPath();
        ctx.arc(x, y, 3.5 * dpr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }, [scene, layout, e.transparent, e.showTrim, e.minStrokeFix, e.thresholdMm, compare, showCritical, report, reportFixed]);

  // Rasterberechnung
  const png = useMemo(() => {
    if (!scene) return null;
    if (pngMode === 'bild') {
      const w = 4800;
      const h = Math.round((w * scene.viewport.height) / scene.viewport.width);
      return { w, h, label: `Bild ${w.toLocaleString('de-DE')} × ${h.toLocaleString('de-DE')} px` };
    }
    const w = mmToPx(e.widthMm + 2 * e.bleedMm, e.ppi);
    const h = mmToPx(e.heightMm + 2 * e.bleedMm, e.ppi);
    return { w, h, label: `${w.toLocaleString('de-DE')} × ${h.toLocaleString('de-DE')} px bei ${e.ppi} ppi` };
  }, [scene, pngMode, e.widthMm, e.heightMm, e.bleedMm, e.ppi]);
  const feasible = png ? rasterFeasible(png.w, png.h) : { ok: false };

  const saveSvg = async () => {
    setStatus('Warte auf die finale Szene …');
    const s = await p.getScene();
    if (!s) return setStatus('Keine gültige Szene – Export nicht möglich.');
    const res = buildSvg(p.project, s);
    download(new Blob([res.svg], { type: 'image/svg+xml;charset=utf-8' }), res.filename);
    setStatus(`Gespeichert: ${res.filename} · ${res.circles.toLocaleString('de-DE')} Kreise, ${(res.paths + res.lines + res.curves).toLocaleString('de-DE')} Linien und Astformen`);
  };

  const savePng = async () => {
    if (!png || !feasible.ok) return;
    setStatus('Raster wird berechnet …');
    const s = await p.getScene();
    if (!s) return;
    const c = document.createElement('canvas');
    c.width = png.w;
    c.height = png.h;
    const ctx = c.getContext('2d');
    if (!ctx) return setStatus('Der Browser konnte keine so große Fläche anlegen. Die SVG-Datei bleibt verfügbar.');
    const lay = pngMode === 'bild'
      ? computeLayout(s, { widthMm: s.viewport.width, heightMm: s.viewport.height, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 })
      : exportLayout(p.project, s);
    renderSceneToCanvas(s, { ctx, pixelWidth: png.w, pixelHeight: png.h }, { layout: lay, transparent: e.transparent, minStrokeMm: pngMode === 'format' && e.minStrokeFix ? e.thresholdMm : 0 });
    const name = pngMode === 'bild' ? exportFileName(p.project, 'png') : exportFileName(p.project, 'png', { w: e.widthMm, h: e.heightMm, bleed: e.bleedMm });
    c.toBlob((b) => {
      if (!b) return setStatus('PNG konnte nicht erzeugt werden (Speichergrenze des Browsers). Die SVG-Datei bleibt verfügbar.');
      download(b, name);
      setStatus(`Gespeichert: ${name}`);
    }, 'image/png');
  };

  const setSize = (w: number, h: number) => set({ widthMm: w, heightMm: h });
  const clampMm = (v: number) => Math.min(MAX_FORMAT_MM, Math.max(MIN_FORMAT_MM, v));

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(ev) => ev.target === ev.currentTarget && p.onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="export-title" ref={dialogRef} data-testid="export-dialog">
        <header className="dialog-head">
          <h2 id="export-title">Export</h2>
          <button type="button" className="icon-btn" onClick={p.onClose} aria-label="Exportdialog schließen">✕</button>
        </header>
        <div className="dialog-body">
          <div className="export-preview">
            <div className={'preview-frame' + (e.transparent ? ' checker' : '')}>
              <canvas ref={previewRef} data-testid="export-preview" aria-label="Exportvorschau mit Beschnittzone" />
            </div>
            <div className="preview-toggles">
              <label><input type="checkbox" checked={e.showTrim} onChange={(ev) => set({ showTrim: ev.target.checked })} /> Schnittkante zeigen</label>
              <label><input type="checkbox" checked={showCritical} onChange={(ev) => setShowCritical(ev.target.checked)} /> Kritische Stellen markieren</label>
              {e.minStrokeFix ? (
                <span role="group" aria-label="Vorher-Nachher-Vergleich" className="seg">
                  <button type="button" aria-pressed={compare === 'vorher'} onClick={() => setCompare('vorher')}>Vorher</button>
                  <button type="button" aria-pressed={compare === 'nachher'} onClick={() => setCompare('nachher')}>Nachher</button>
                </span>
              ) : null}
            </div>
            {layout ? (
              <p className="hint">
                Dokument {mm(layout.docWidthMm, 1)} × {mm(layout.docHeightMm, 1)} · Maßstab {layout.mmPerUnit.toLocaleString('de-DE', { maximumFractionDigits: 4 })} mm je Einheit ·
                Beschnitt {layout.bleedUnits.toLocaleString('de-DE', { maximumFractionDigits: 2 })} Einheiten je Kante
              </p>
            ) : <p className="hint">Szene wird vorbereitet …</p>}
          </div>

          <div className="export-form">
            <fieldset>
              <legend>Endformat <small>(Größe des fertigen Drucks nach dem Schnitt)</small></legend>
              <label className="field">
                <span>Vorlage</span>
                <select value={preset?.id ?? 'frei'} onChange={(ev) => {
                  const pr = PRESETS.find((x) => x.id === ev.target.value);
                  if (pr) { const [w, h] = orient(pr.w, pr.h, landscape); setSize(w, h); }
                }} data-testid="format-preset">
                  {PRESETS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                  <option value="frei">Freies Format</option>
                </select>
              </label>
              <div className="field-row">
                <label className="field"><span>Breite (mm)</span>
                  <input type="number" min={MIN_FORMAT_MM} max={MAX_FORMAT_MM} step={1} value={e.widthMm} data-testid="width-mm"
                    onChange={(ev) => { const w = clampMm(+ev.target.value || MIN_FORMAT_MM); setSize(w, e.lockAspect ? clampMm(Math.round((w / formatAspect) * 10) / 10) : e.heightMm); }} />
                </label>
                <label className="field"><span>Höhe (mm)</span>
                  <input type="number" min={MIN_FORMAT_MM} max={MAX_FORMAT_MM} step={1} value={e.heightMm} data-testid="height-mm"
                    onChange={(ev) => { const h = clampMm(+ev.target.value || MIN_FORMAT_MM); setSize(e.lockAspect ? clampMm(Math.round(h * formatAspect * 10) / 10) : e.widthMm, h); }} />
                </label>
              </div>
              <div className="field-row">
                <label><input type="checkbox" checked={e.lockAspect} onChange={(ev) => set({ lockAspect: ev.target.checked })} /> Seitenverhältnis sperren</label>
                <span className="seg" role="group" aria-label="Ausrichtung">
                  <button type="button" aria-pressed={landscape} onClick={() => !landscape && setSize(e.heightMm, e.widthMm)}>Quer</button>
                  <button type="button" aria-pressed={!landscape} onClick={() => landscape && setSize(e.heightMm, e.widthMm)}>Hoch</button>
                </span>
              </div>
              <button type="button" className="link-btn" onClick={() => setSize(e.widthMm, clampMm(Math.round((e.widthMm / sceneAspect) * 10) / 10))}>An Motiv-Seitenverhältnis anpassen</button>
            </fieldset>

            <fieldset>
              <legend>Beschnitt <small>(wird außen addiert)</small></legend>
              <label className="field"><span>Je Seite: {e.bleedMm.toLocaleString('de-DE')} mm</span>
                <input type="range" min={0} max={MAX_BLEED_MM} step={0.5} value={e.bleedMm} onChange={(ev) => set({ bleedMm: +ev.target.value })} aria-label="Beschnitt je Seite in Millimetern" data-testid="bleed" />
              </label>
              <p className="hint">Standardmäßig keine Schnittmarken oder Hilfslinien im Kunstwerk.</p>
            </fieldset>

            <fieldset>
              <legend>Seitenverhältnis</legend>
              {aspectDiffers ? (
                <p className="notice" role="status">
                  Endformat {formatAspect.toLocaleString('de-DE', { maximumFractionDigits: 3 })} : 1 weicht vom Motiv {sceneAspect.toLocaleString('de-DE', { maximumFractionDigits: 3 })} : 1 ab.
                  {layout && e.fit === 'cover' ? ` Beim füllenden Beschnitt (ein gemeinsamer Maßstab) entfallen ${Math.round(layout.croppedShare * 100)} % des Motivs.` : ''}
                  {layout && e.fit === 'contain' ? ` Beim Einpassen entstehen Ränder von ${mm((layout.margins.left + layout.margins.right) / 2 * layout.mmPerUnit, 1)} links/rechts und ${mm((layout.margins.top + layout.margins.bottom) / 2 * layout.mmPerUnit, 1)} oben/unten.` : ''}
                </p>
              ) : <p className="hint">Endformat und Motiv haben dasselbe Seitenverhältnis.</p>}
              <div className="seg" role="radiogroup" aria-label="Anpassung">
                <button type="button" role="radio" aria-checked={e.fit === 'cover'} onClick={() => set({ fit: 'cover' })}>Füllend beschneiden</button>
                <button type="button" role="radio" aria-checked={e.fit === 'contain'} onClick={() => set({ fit: 'contain' })}>Vollständig einpassen</button>
              </div>
              {e.fit === 'cover' && aspectDiffers && p.onFocus ? (
                <div className="field-row">
                  <label className="field"><span>Fokus waagerecht</span>
                    <input type="range" min={0} max={1} step={0.01} value={p.project.settings.focusX} onChange={(ev) => p.onFocus!(+ev.target.value, p.project.settings.focusY)} /></label>
                  <label className="field"><span>Fokus senkrecht</span>
                    <input type="range" min={0} max={1} step={0.01} value={p.project.settings.focusY} onChange={(ev) => p.onFocus!(p.project.settings.focusX, +ev.target.value)} /></label>
                </div>
              ) : null}
            </fieldset>

            <fieldset>
              <legend>Hintergrund</legend>
              <div className="seg" role="radiogroup" aria-label="Hintergrund">
                <button type="button" role="radio" aria-checked={!e.transparent} onClick={() => set({ transparent: false })}>Papier mit exportieren</button>
                <button type="button" role="radio" aria-checked={e.transparent} onClick={() => set({ transparent: true })}>Transparenter Hintergrund</button>
              </div>
              {p.onBackground ? (
                <label><input type="checkbox" checked={p.project.settings.showBackground} onChange={(ev) => p.onBackground!(ev.target.checked)} data-testid="export-background" /> Blasse Hintergrundlinien mit exportieren</label>
              ) : null}
              <p className="hint">Transparent entfernt nur die Papierfläche. Hintergrundlinien und Hauptmotiv liegen in getrennten, benannten Ebenen.</p>
            </fieldset>

            <fieldset>
              <legend>Druckvorprüfung</legend>
              <label className="field"><span>Warnschwelle (mm)</span>
                <input type="number" min={0.01} max={2} step={0.01} value={e.thresholdMm} onChange={(ev) => set({ thresholdMm: Math.max(0.01, Math.min(2, +ev.target.value || 0.1)) })} data-testid="threshold" />
              </label>
              {report ? (
                <div className="preflight" data-testid="preflight">
                  <p>Schmalste Kontur: <strong>{mm(report.minStrokeMm, 3)}</strong> · schmalster Ast: <strong>{mm(report.minBranchMm, 3)}</strong> · kleinster Kreis: <strong>{mm(report.minCircleDiameterMm, 3)}</strong> Ø</p>
                  {report.criticalCount ? (
                    <p className="notice" role="status">
                      {report.criticalCount.toLocaleString('de-DE')} Elemente unter {mm(e.thresholdMm)}: {report.byKind.kontur.toLocaleString('de-DE')} Konturen, {report.byKind.ast.toLocaleString('de-DE')} Äste, {report.byKind.linie.toLocaleString('de-DE')} Linien, {report.byKind.kreis.toLocaleString('de-DE')} Kreise. Lage: rote Markierungen in der Vorschau.
                    </p>
                  ) : <p className="ok">Keine Elemente unter der Schwelle.</p>}
                  <label><input type="checkbox" checked={e.minStrokeFix} onChange={(ev) => set({ minStrokeFix: ev.target.checked })} /> Mindeststrichkorrektur im Export anwenden (sichtbare Verbreiterung, das Projekt bleibt unverändert)</label>
                  {reportFixed ? <p className="hint">Nach Korrektur verbleiben {reportFixed.criticalCount.toLocaleString('de-DE')} Elemente unter der Schwelle (sehr kleine Kreise werden nicht vergrößert).</p> : null}
                  <p className="hint">Der tatsächliche Grenzwert hängt vom Druckdienstleister ab.</p>
                </div>
              ) : null}
            </fieldset>

            <fieldset>
              <legend>Farbe</legend>
              <p className="hint">
                Die Datei enthält sRGB-Vektorgrafik mit erhaltener Transparenz. Papier, Druckverfahren und ICC-Profil beeinflussen das Farbergebnis.
                Eine SVG ist keine CMYK- oder PDF/X-Druckfreigabe; für die Weiterverarbeitung siehe README (Layoutprogramm, Softproof, PDF/X-4 mit TrimBox und BleedBox).
              </p>
            </fieldset>

            <div className="export-actions">
              <button type="button" className="primary" onClick={saveSvg} disabled={!scene} data-testid="save-svg">SVG speichern (Vektor)</button>
              <fieldset className="png-box">
                <legend>PNG (Raster)</legend>
                <div className="seg" role="radiogroup" aria-label="PNG-Größe">
                  <button type="button" role="radio" aria-checked={pngMode === 'bild'} onClick={() => setPngMode('bild')}>Bildpixel</button>
                  <button type="button" role="radio" aria-checked={pngMode === 'format'} onClick={() => setPngMode('format')}>Nach Endformat</button>
                </div>
                {pngMode === 'format' ? (
                  <label className="field"><span>Auflösung (ppi)</span>
                    <input type="number" min={36} max={1200} step={1} value={e.ppi} onChange={(ev) => set({ ppi: Math.max(36, Math.min(1200, Math.round(+ev.target.value || 300))) })} /></label>
                ) : null}
                {png ? <p className="hint">{png.label} · etwa {mb(rasterBytes(png.w, png.h))} Arbeitsspeicher. Pixel = round(mm ÷ 25,4 × ppi).</p> : null}
                {!feasible.ok && feasible.reason ? <p className="notice" role="status">{feasible.reason} PNG ist für diese Größe nicht verfügbar – die SVG-Datei schon.</p> : null}
                <button type="button" onClick={savePng} disabled={!scene || !feasible.ok} data-testid="save-png">PNG speichern</button>
              </fieldset>
              <p className="status" role="status" aria-live="polite" data-testid="export-status">{status}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
