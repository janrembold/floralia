import { useEffect, useRef, useState } from 'react';
import { HEX_RE } from '../engine/color';
import { CUSTOM_ROLE_LABELS, PALETTES, paletteLabel, type PaletteDef } from '../engine/palettes';
import type { Scene } from '../engine/scene';
import { drawScene } from './draw';

export const PALETTE_IDS = [...PALETTES.map((p) => p.id), 'custom'];

export function stepPalette(current: string, dir: 1 | -1): string {
  const i = Math.max(0, PALETTE_IDS.indexOf(current));
  return PALETTE_IDS[(i + dir + PALETTE_IDS.length) % PALETTE_IDS.length];
}

const GROUPS: { kind: PaletteDef['kind']; label: string }[] = [
  { kind: 'gem', label: 'Edelsteine (neu)' },
  { kind: 'classic', label: 'Floralia' },
  { kind: 'wada', label: 'Nach Sanzō Wada' },
];

export function PalettePicker(p: { selected: string; active: PaletteDef; onSelect: (id: string) => void; customColors: string[]; onCustomColors: (c: string[]) => void }) {
  return (
    <div className="palette-picker">
      <div className="palette-row">
        <button type="button" className="icon-btn" aria-label="Vorige Palette" onClick={() => p.onSelect(stepPalette(p.selected, -1))}>‹</button>
        <select aria-label="Palette" value={p.selected} onChange={(e) => p.onSelect(e.target.value)} data-testid="palette-select">
          {GROUPS.map((g) => (
            <optgroup key={g.kind} label={g.label}>
              {PALETTES.filter((x) => x.kind === g.kind).map((x) => <option key={x.id} value={x.id}>{paletteLabel(x)}</option>)}
            </optgroup>
          ))}
          <option value="custom">Eigene Palette</option>
        </select>
        <button type="button" className="icon-btn" aria-label="Nächste Palette" onClick={() => p.onSelect(stepPalette(p.selected, 1))}>›</button>
      </div>
      <div className="chips" title={p.active.source} aria-label={`Farben: ${p.active.inks.join(', ')}`}>
        {p.active.inks.map((c, i) => <i key={i} style={{ background: c }} title={`${CUSTOM_ROLE_LABELS[i] ?? ''} ${c}`} />)}
      </div>
    </div>
  );
}

export function CustomPalette({ colors, onChange }: { colors: string[]; onChange: (c: string[]) => void }) {
  const [draft, setDraft] = useState(colors);
  useEffect(() => setDraft(colors), [colors]);
  const valid = draft.every((c) => HEX_RE.test(c));
  return (
    <fieldset className="custom-palette">
      <legend>Eigene Palette (Papier, Struktur, Haupt, Begleit, Akzent)</legend>
      {draft.map((c, i) => (
        <label key={i} className="hex-row">
          <span>{CUSTOM_ROLE_LABELS[i]}</span>
          <input type="color" value={HEX_RE.test(c) ? c : '#000000'} aria-label={`${CUSTOM_ROLE_LABELS[i]} wählen`}
            onChange={(e) => { const d = [...draft]; d[i] = e.target.value; setDraft(d); onChange(d); }} />
          <input type="text" value={c} maxLength={7} aria-invalid={!HEX_RE.test(c)} aria-label={`${CUSTOM_ROLE_LABELS[i]} als Hexwert`}
            onChange={(e) => { const d = [...draft]; d[i] = e.target.value.trim(); setDraft(d); }}
            onBlur={() => valid && onChange(draft)}
            onKeyDown={(e) => e.key === 'Enter' && valid && onChange(draft)} />
        </label>
      ))}
      {!valid ? <p className="notice notice-error" role="alert">Bitte jede Farbe als #RRGGBB angeben.</p> : <p className="hint">Die Farben werden im Projekt gespeichert. Sie verändern keine Koordinaten.</p>}
    </fieldset>
  );
}

/** Vergleichsansicht: dieselbe Geometrie in allen Paletten. Ändert weder Seed noch Projekt, bis eine Palette gewählt wird. */
export function PaletteGrid(props: { selected: string; makeScene: (id: string) => Promise<Scene | null>; onSelect: (id: string) => void; stateKey: string; gray: boolean; kinds?: PaletteDef['kind'][] }) {
  const kinds = props.kinds ?? ['gem', 'classic', 'wada'];
  return (
    <div className="palette-grid" data-testid="palette-grid">
      {PALETTES.filter((p) => kinds.includes(p.kind)).map((def) => (
        <PaletteThumb key={def.id} def={def} selected={def.id === props.selected} makeScene={props.makeScene} onSelect={props.onSelect} stateKey={props.stateKey} gray={props.gray} />
      ))}
    </div>
  );
}

function PaletteThumb(p: { def: PaletteDef; selected: boolean; makeScene: (id: string) => Promise<Scene | null>; onSelect: (id: string) => void; stateKey: string; gray: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  useEffect(() => {
    let alive = true;
    p.makeScene(p.def.id).then((s) => alive && s && setScene(s));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.def.id, p.stateKey]);
  useEffect(() => {
    if (scene && ref.current) drawScene(ref.current, scene, 150, { gray: p.gray });
  }, [scene, p.gray]);
  return (
    <button type="button" className={'thumb' + (p.selected ? ' is-selected' : '')} aria-pressed={p.selected} onClick={() => p.onSelect(p.def.id)}>
      <canvas ref={ref} aria-hidden="true" />
      <span>{paletteLabel(p.def)}</span>
    </button>
  );
}
