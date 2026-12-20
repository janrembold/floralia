import { MAX_PLANTS, type PlantSettings, type StudioSettings } from '../engine/params';
import { hashKey } from '../engine/random';
import { getPlants, setPlants } from '../engine/studio';
import { Slider } from './Slider';

const CANVAS_KEYS = ['paletteId', 'customColors', 'aspect', 'compose', 'focusX', 'focusY'] as const;

/** Änderung des Inspektors auf Leinwand (Palette, Format, Ausschnitt) und ausgewählte Pflanze verteilen. */
export function applyPlantPatch(studio: StudioSettings, index: number, patch: Partial<StudioSettings>): StudioSettings {
  let next: StudioSettings = { ...studio };
  for (const k of CANVAS_KEYS) if (k in patch) (next as any)[k] = (patch as any)[k];
  if (patch.params) next = { ...next, params: { ...next.params, crop: patch.params.crop } };
  const list = getPlants(next);
  const p = { ...list[index] };
  if (patch.seed !== undefined) p.seed = patch.seed;
  if (patch.variant !== undefined) p.variant = patch.variant;
  if (patch.showSilhouette !== undefined) p.showSilhouette = patch.showSilhouette;
  if (patch.showSmoke !== undefined) p.showSmoke = patch.showSmoke;
  if (patch.params) p.params = patch.params;
  if (patch.placement) p.placement = patch.placement;
  list[index] = p;
  return setPlants(next, list);
}

/** Neue Pflanze: Einstellungen der ausgewählten Pflanze, eigener deterministischer Seed, versetzt und etwas kleiner. */
export function newPlant(list: PlantSettings[], from: PlantSettings): PlantSettings {
  const id = Math.max(...list.map((p) => p.id)) + 1;
  const side = list.length % 2 ? 1 : -1;
  return {
    ...from,
    id,
    seed: hashKey('pflanze', from.seed, id) % 1000000,
    placement: { offsetX: Math.max(-0.5, Math.min(0.5, from.placement.offsetX + side * 0.24)), scale: 0.8, mirror: !from.placement.mirror },
    // hinzugefügte Pflanzen ohne eigenen Hintergrund, damit frühere Pflanzen nicht vernebelt werden
    showSilhouette: false,
    showSmoke: false,
    hidden: false,
  };
}

export function PlantPanel(p: { studio: StudioSettings; selected: number; onSelect: (i: number) => void; onChange: (s: StudioSettings, select?: number, preview?: boolean) => void; onCommitDrag: () => void }) {
  const list = getPlants(p.studio);
  const sel = Math.min(p.selected, list.length - 1);
  const cur = list[sel];
  const update = (next: PlantSettings[], select?: number) => p.onChange(setPlants(p.studio, next), select);
  const patchCur = (patch: Partial<PlantSettings>, preview = false) =>
    p.onChange(setPlants(p.studio, list.map((x, i) => (i === sel ? { ...x, ...patch } : x))), undefined, preview);
  const move = (dir: -1 | 1) => {
    const j = sel + dir;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[sel], next[j]] = [next[j], next[sel]];
    update(next, j);
  };
  return (
    <section className="plants" aria-label="Pflanzen" data-testid="plant-panel">
      <div className="plants-head">
        <h2>Pflanzen</h2>
        <span className="hint">Reihenfolge = Malreihenfolge, die letzte liegt vorne</span>
      </div>
      <ol className="plant-list">
        {list.map((pl, i) => (
          <li key={pl.id} className={i === sel ? 'is-selected' : ''}>
            <button type="button" className="plant-name" aria-pressed={i === sel} onClick={() => p.onSelect(i)} data-testid={`plant-${i + 1}`}>
              Pflanze {i + 1}{i === list.length - 1 && list.length > 1 ? ' · vorne' : ''}{i === 0 && list.length > 1 ? ' · hinten' : ''}
              <small>Seed {pl.seed}</small>
            </button>
            <label className="plant-visible" title="Sichtbar">
              <input type="checkbox" checked={!pl.hidden} aria-label={`Pflanze ${i + 1} sichtbar`}
                onChange={(e) => update(list.map((x, k) => (k === i ? { ...x, hidden: !e.target.checked } : x)))} />
              <span aria-hidden="true">{pl.hidden ? 'aus' : 'an'}</span>
            </label>
          </li>
        ))}
      </ol>
      <div className="plant-actions">
        <button type="button" onClick={() => update([...list, newPlant(list, cur)], list.length)} disabled={list.length >= MAX_PLANTS} data-testid="add-plant">+ Pflanze hinzufügen</button>
        <button type="button" onClick={() => move(-1)} disabled={sel === 0} data-testid="plant-back">Nach hinten</button>
        <button type="button" onClick={() => move(1)} disabled={sel === list.length - 1} data-testid="plant-front">Nach vorne</button>
        <button type="button" onClick={() => update(list.filter((_, i) => i !== sel), Math.max(0, sel - 1))} disabled={list.length < 2} data-testid="remove-plant">Entfernen</button>
      </div>
      {list.length >= MAX_PLANTS ? <p className="hint">Höchstens {MAX_PLANTS} Pflanzen je Leinwand.</p> : null}
      <p className="hint">Seed, Variante und alle Regler darunter gelten für Pflanze {sel + 1}. Palette, Format und Bildausschnitt gelten für die ganze Leinwand.</p>
      <Slider label="Position waagerecht" testId="plant-offset" value={Math.round(cur.placement.offsetX * 100)} min={-50} max={50} step={1} unit="%" start={0}
        help="Verschiebt die Pflanze nach links oder rechts."
        onPreview={(v) => patchCur({ placement: { ...cur.placement, offsetX: v / 100 } }, true)} onCommit={(v) => (v === undefined ? p.onCommitDrag() : patchCur({ placement: { ...cur.placement, offsetX: v / 100 } }))} />
      <Slider label="Größe der Pflanze" testId="plant-scale" value={Math.round(cur.placement.scale * 100)} min={40} max={160} step={1} unit="%" start={100}
        help="Skaliert die ganze Pflanze um die Mitte der Unterkante."
        onPreview={(v) => patchCur({ placement: { ...cur.placement, scale: v / 100 } }, true)} onCommit={(v) => (v === undefined ? p.onCommitDrag() : patchCur({ placement: { ...cur.placement, scale: v / 100 } }))} />
      <label className="switch">
        <input type="checkbox" checked={cur.placement.mirror} onChange={(e) => patchCur({ placement: { ...cur.placement, mirror: e.target.checked } })} data-testid="plant-mirror" />
        <span>Spiegeln</span>
      </label>
    </section>
  );
}
