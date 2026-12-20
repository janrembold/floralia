import { useEffect, useRef, useState } from 'react';
import { HEX_RE } from '../engine/color';
import { PALETTES, paletteLabel, type PaletteDef } from '../engine/palettes';
import type { Scene } from '../engine/scene';
import { renderSceneToCanvas } from '../render/canvas';
import { computeLayout } from '../render/printGeometry';

export interface PalettePickerProps {
  mode: 'classic' | 'studio';
  /** Palette-ID (Studio) – in Klassik die ID der indizierten Palette */
  selected: string;
  active: PaletteDef;
  onSelect: (id: string) => void;
  customColors: string[];
  onCustomColors: (c: string[]) => void;
}

export function paletteIds(mode: 'classic' | 'studio'): string[] {
  const ids = PALETTES.map((p) => p.id);
  return mode === 'studio' ? [...ids, 'custom'] : ids;
}

export function stepPalette(mode: 'classic' | 'studio', current: string, dir: 1 | -1): string {
  const ids = paletteIds(mode);
  const i = Math.max(0, ids.indexOf(current));
  return ids[(i + dir + ids.length) % ids.length];
}

export function PalettePicker(p: PalettePickerProps) {
  const ids = paletteIds(p.mode);
  const caption = p.active.kind === 'wada'
    ? `Nach S. Wada · Nr. ${p.active.no}`
    : p.active.kind === 'custom'
      ? 'Eigene Vierfarbpalette'
      : `Floralia · ${PALETTES.indexOf(PALETTES.find((x) => x.id === p.active.id)!) + 1} / 4`;
  return (
    <div className="palette-picker">
      <div className="palette-row">
        <button type="button" className="icon-btn big" aria-label="Vorige Palette" onClick={() => p.onSelect(stepPalette(p.mode, p.selected, -1))}>‹</button>
        <select aria-label="Farbwelt" value={p.selected} onChange={(e) => p.onSelect(e.target.value)} data-testid="palette-select">
          <optgroup label="Floralia">
            {PALETTES.filter((x) => x.kind === 'classic').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </optgroup>
          <optgroup label="Nach Sanzō Wada">
            {PALETTES.filter((x) => x.kind === 'wada').map((x) => <option key={x.id} value={x.id}>{paletteLabel(x)}</option>)}
          </optgroup>
          {ids.includes('custom') ? <option value="custom">Eigene Palette</option> : null}
        </select>
        <button type="button" className="icon-btn big" aria-label="Nächste Palette" onClick={() => p.onSelect(stepPalette(p.mode, p.selected, 1))}>›</button>
      </div>
      <div className="chips" aria-label={`Farben: ${p.active.inks.join(', ')}`}>
        {p.active.inks.map((c, i) => <i key={i} style={{ background: c }} title={c} />)}
      </div>
      <p className="caption">{caption}</p>
      {p.mode === 'studio' && p.selected === 'custom' ? <CustomPalette colors={p.customColors} onChange={p.onCustomColors} /> : null}
    </div>
  );
}

function CustomPalette({ colors, onChange }: { colors: string[]; onChange: (c: string[]) => void }) {
  const [draft, setDraft] = useState(colors);
  useEffect(() => setDraft(colors), [colors]);
  const roles = ['Hauptfarbe', 'Begleitfarbe', 'Akzent', 'Strukturton'];
  const valid = draft.every((c) => HEX_RE.test(c));
  return (
    <fieldset className="custom-palette">
      <legend>Eigene Vierfarbpalette</legend>
      {draft.map((c, i) => (
        <label key={i} className="hex-row">
          <span>{roles[i]}</span>
          <input type="color" value={HEX_RE.test(c) ? c : '#000000'} aria-label={`${roles[i]} wählen`}
            onChange={(e) => { const d = [...draft]; d[i] = e.target.value; setDraft(d); onChange(d); }} />
          <input type="text" value={c} maxLength={7} aria-invalid={!HEX_RE.test(c)} aria-label={`${roles[i]} als Hexwert`}
            onChange={(e) => { const d = [...draft]; d[i] = e.target.value.trim(); setDraft(d); }}
            onBlur={() => valid && onChange(draft)}
            onKeyDown={(e) => e.key === 'Enter' && valid && onChange(draft)} />
        </label>
      ))}
      {!valid ? <p className="notice notice-error" role="alert">Bitte jede Farbe als #RRGGBB angeben.</p> : <p className="hint">Die Palette wird im Projekt gespeichert.</p>}
    </fieldset>
  );
}

/** Raster kleiner Vorschauen desselben Motivs in allen Paletten – erst bei Bedarf gerendert. */
export function PaletteGrid(props: { mode: 'classic' | 'studio'; selected: string; makeScene: (id: string) => Promise<Scene | null>; onSelect: (id: string) => void; stateKey: string }) {
  const ids = PALETTES.map((p) => p.id);
  return (
    <div className="palette-grid">
      {ids.map((id) => (
        <PaletteThumb key={id} id={id} selected={id === props.selected} makeScene={props.makeScene} onSelect={props.onSelect} stateKey={props.stateKey} />
      ))}
    </div>
  );
}

function PaletteThumb(p: { id: string; selected: boolean; makeScene: (id: string) => Promise<Scene | null>; onSelect: (id: string) => void; stateKey: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const def = PALETTES.find((x) => x.id === p.id)!;
  useEffect(() => {
    let alive = true;
    p.makeScene(p.id).then((scene) => {
      const c = ref.current;
      if (!alive || !scene || !c) return;
      const w = 240;
      const h = Math.round((w * scene.viewport.height) / scene.viewport.width);
      c.width = w;
      c.height = h;
      const layout = computeLayout(scene, { widthMm: scene.viewport.width, heightMm: scene.viewport.height, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
      renderSceneToCanvas(scene, { ctx: c.getContext('2d')!, pixelWidth: w, pixelHeight: h }, { layout, transparent: false });
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id, p.stateKey]);
  return (
    <button type="button" className={'thumb' + (p.selected ? ' is-selected' : '')} aria-pressed={p.selected} onClick={() => p.onSelect(p.id)}>
      <canvas ref={ref} width={240} height={180} aria-hidden="true" />
      <span>{paletteLabel(def)}</span>
    </button>
  );
}
