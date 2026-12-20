import type { ReactNode } from 'react';
import { CLASSIC_DEFAULTS, CLASSIC_LIMITS, type ClassicSettings } from '../engine/classic';
import { ASPECTS, PARAM_SPECS, STUDIO_DEFAULTS, VARIANTS, type StudioParams, type StudioSettings } from '../engine/params';
import type { Scene } from '../engine/scene';
import { Slider } from './Slider';

export interface Edit<T> {
  preview: (patch: Partial<T>) => void;
  commit: (patch?: Partial<T>) => void;
}

function Group(p: { title: string; open?: boolean; children: ReactNode; testId?: string }) {
  return (
    <details className="group" open={p.open} data-testid={p.testId}>
      <summary>{p.title}</summary>
      <div className="group-body">{p.children}</div>
    </details>
  );
}

function ParamSlider({ k, s, edit }: { k: keyof StudioParams; s: StudioSettings; edit: Edit<StudioSettings> }) {
  const spec = PARAM_SPECS.find((x) => x.key === k)!;
  return (
    <Slider
      testId={`slider-${k}`}
      label={spec.label} value={s.params[k]} min={spec.min} max={spec.max} step={spec.step} unit={spec.unit} start={spec.start} help={spec.help}
      onPreview={(v) => edit.preview({ params: { ...s.params, [k]: v } })}
      onCommit={(v) => edit.commit(v === undefined ? undefined : { params: { ...s.params, [k]: v } })}
    />
  );
}

export function StudioControls(p: { s: StudioSettings; edit: Edit<StudioSettings>; formatPreview: ReactNode; paletteGrid: ReactNode; scene: Scene | null }) {
  const { s, edit } = p;
  const keys = (g: string) => PARAM_SPECS.filter((x) => x.group === g).map((x) => x.key);
  const switchRow = (label: string, checked: boolean, onChange: (v: boolean) => void, testId: string) => (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <span>{label}</span>
      <em>{checked ? 'sichtbar' : 'ausgeblendet'}</em>
    </label>
  );
  return (
    <div className="controls">
      <div className="main-sliders" data-testid="main-sliders">
        <ParamSlider k="branchAmount" s={s} edit={edit} />
        <ParamSlider k="bloomAmount" s={s} edit={edit} />
      </div>
      <Group title="Komposition" open testId="group-komposition">
        <div className="field">
          <span id="variant-label">Variante</span>
          <div className="seg wrap" role="radiogroup" aria-labelledby="variant-label">
            {VARIANTS.map((v) => (
              <button key={v.id} type="button" role="radio" aria-checked={s.variant === v.id} title={v.help} onClick={() => edit.commit({ variant: v.id })}>{v.label}</button>
            ))}
          </div>
        </div>
        <label className="field">
          <span>Format</span>
          <select value={s.aspect} onChange={(e) => edit.commit({ aspect: e.target.value as StudioSettings['aspect'] })} data-testid="aspect-select">
            {ASPECTS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </label>
        {s.aspect !== '4:3' ? p.formatPreview : null}
      </Group>
      <Group title="Äste" testId="group-aeste">
        {keys('aeste').map((k) => <ParamSlider key={k} k={k} s={s} edit={edit} />)}
      </Group>
      <Group title="Blüten" testId="group-blueten">
        {keys('blueten').map((k) => <ParamSlider key={k} k={k} s={s} edit={edit} />)}
      </Group>
      <Group title="Tiefe und Hintergrund" testId="group-tiefe">
        {switchRow('Helle Baumsilhouetten', s.showSilhouette, (v) => edit.commit({ showSilhouette: v }), 'toggle-silhouette')}
        {switchRow('Rauchgraue Vegetation', s.showSmoke, (v) => edit.commit({ showSmoke: v }), 'toggle-smoke')}
        {keys('tiefe').map((k) => <ParamSlider key={k} k={k} s={s} edit={edit} />)}
      </Group>
      <Group title="Bildausschnitt" testId="group-ausschnitt">
        <ParamSlider k="crop" s={s} edit={edit} />
        <Slider label="Zentrum waagerecht" value={Math.round(s.focusX * 100)} min={0} max={100} step={1} unit="%" start={STUDIO_DEFAULTS.focusX * 100}
          help="Verschiebt den exportwirksamen Ausschnitt nach links oder rechts."
          onPreview={(v) => edit.preview({ focusX: v / 100 })} onCommit={(v) => edit.commit(v === undefined ? undefined : { focusX: v / 100 })} />
        <Slider label="Zentrum senkrecht" value={Math.round(s.focusY * 100)} min={0} max={100} step={1} unit="%" start={STUDIO_DEFAULTS.focusY * 100}
          help="Verschiebt den Ausschnitt nach oben oder unten."
          onPreview={(v) => edit.preview({ focusY: v / 100 })} onCommit={(v) => edit.commit(v === undefined ? undefined : { focusY: v / 100 })} />
      </Group>
      <Group title="Alle Farbwelten vergleichen" testId="group-palettes">
        {p.paletteGrid}
      </Group>
    </div>
  );
}

const CLASSIC_LABELS: Record<keyof typeof CLASSIC_LIMITS, [string, string]> = {
  density: ['Blütendichte', 'Anteil der gezeichneten Blüten im Hauptbaum.'],
  size: ['Blütengröße', 'Skaliert die Blüten des Hauptbaums.'],
  alpha: ['Deckkraft', 'Deckkraft der Hauptblüten.'],
  depth: ['Hintergrund', 'Helle und rauchige Ebenen hinter dem Hauptbaum. Bei 0 entfallen sie.'],
  zoom: ['Ausschnitt', 'Zoom um den festen Punkt 600/380 wie im Original.'],
};

export function ClassicControls(p: { c: ClassicSettings; edit: Edit<ClassicSettings>; onStudio: () => void; paletteGrid: ReactNode }) {
  const { c, edit } = p;
  return (
    <div className="controls">
      {(Object.keys(CLASSIC_LIMITS) as (keyof typeof CLASSIC_LIMITS)[]).map((k) => (
        <Slider key={k} testId={`classic-${k}`} label={CLASSIC_LABELS[k][0]} help={CLASSIC_LABELS[k][1]} value={c[k]} min={CLASSIC_LIMITS[k][0]} max={CLASSIC_LIMITS[k][1]} step={1} unit="%" start={CLASSIC_DEFAULTS[k]}
          onPreview={(v) => edit.preview({ [k]: v } as Partial<ClassicSettings>)}
          onCommit={(v) => edit.commit(v === undefined ? undefined : ({ [k]: v } as Partial<ClassicSettings>))} />
      ))}
      <div className="limited" data-testid="classic-limits">
        <h3>In Klassik begrenzt</h3>
        <p>Klassik reproduziert die Original-Referenz exakt. Nicht verfügbar sind hier: Astmenge, Verzweigung, Spreizung, Verschachtelung, reine Konturen, Konturstärke, Ebenenschalter, Varianten, andere Seitenverhältnisse (fest 4:3), verschiebbares Ausschnittzentrum und eigene Paletten.</p>
        <button type="button" onClick={p.onStudio}>Zu Studio wechseln</button>
      </div>
      <Group title="Alle Farbwelten vergleichen" testId="group-palettes">
        {p.paletteGrid}
      </Group>
    </div>
  );
}
