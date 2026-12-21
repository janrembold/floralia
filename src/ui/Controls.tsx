import { useEffect, useState } from 'react';
import {
  ASPECTS, defaultParams, MAX_PATH_POINTS, MIN_PATH_POINTS, paramHelp, paramLabel, PARAM_BY_KEY, visibleParams,
  type Aspect, type Group, type ParamKey, type Params, type Settings,
} from '../engine/params';
import { BACKDROPS, type Backdrop } from '../engine/backdrop';
import { seedFromText } from '../engine/random';
import type { Scene } from '../engine/scene';
import { Slider } from './Slider';

export interface SettingsEdit {
  /** laufender Zug – ohne Verlaufseintrag */
  preview: (s: Settings) => void;
  /** abgeschlossene Änderung; ohne Argument wird der laufende Zug abgeschlossen */
  commit: (s?: Settings) => void;
}

const GROUP_LABEL: Record<Group, string> = {
  wachstum: 'Wachstum',
  kreise: 'Kreise',
  farbe: 'Farbe und Linie',
  komposition: 'Komposition',
  bildtyp: 'Bildtyp',
};

export function ParamSlider({ s, k, edit, testPrefix = 'slider' }: { s: Settings; k: ParamKey; edit: SettingsEdit; testPrefix?: string }) {
  const spec = PARAM_BY_KEY[k];
  const with_ = (v: number): Settings => ({ ...s, params: { ...s.params, [k]: v } as Params });
  return (
    <Slider
      label={paramLabel(spec, s.kind)}
      value={s.params[k]}
      min={spec.min}
      max={spec.max}
      step={spec.step}
      unit={spec.unit}
      start={spec.start[s.kind] ?? spec.min}
      help={paramHelp(spec, s.kind)}
      onPreview={(v) => edit.preview(with_(v))}
      onCommit={(v) => (v === undefined ? edit.commit() : edit.commit(with_(v)))}
      testId={`${testPrefix}-${k}`}
    />
  );
}

export function Controls({ s, edit, scene }: { s: Settings; edit: SettingsEdit; scene: Scene | null }) {
  // Der Regler der Hintergrundfläche steht direkt unter ihrer Auswahl.
  const specs = visibleParams(s.kind).filter((x) => x.key !== 'backdropAmount');
  const groups = (Object.keys(GROUP_LABEL) as Group[]).filter((g) => specs.some((x) => x.group === g));
  const bahn = scene?.guides.handles.filter((h) => h.role === 'bahn') ?? [];
  const off = scene?.guides.pathOffset ?? { x: 0, y: 0 };
  const W = scene?.viewport.width ?? 1;
  const H = scene?.viewport.height ?? 1;
  const currentPath = () => s.path ?? bahn.map((h) => ({ x: h.x / W - off.x, y: h.y / H - off.y }));
  const nPath = s.path?.length ?? bahn.length;

  const addPoint = () => {
    const p = currentPath();
    if (p.length >= MAX_PATH_POINTS || p.length < 2) return;
    // neuer Punkt in der Mitte der längsten Strecke
    let bi = 0, bl = -1;
    for (let i = 0; i + 1 < p.length; i++) {
      const l = Math.hypot(p[i + 1].x - p[i].x, p[i + 1].y - p[i].y);
      if (l > bl) { bl = l; bi = i; }
    }
    const mid = { x: (p[bi].x + p[bi + 1].x) / 2, y: (p[bi].y + p[bi + 1].y) / 2 };
    edit.commit({ ...s, path: [...p.slice(0, bi + 1), mid, ...p.slice(bi + 1)] });
  };
  const removePoint = () => {
    const p = currentPath();
    if (p.length <= MIN_PATH_POINTS) return;
    // innersten Punkt entfernen, Enden bleiben
    const i = Math.floor(p.length / 2);
    edit.commit({ ...s, path: p.filter((_, j) => j !== i) });
  };

  return (
    <div className="controls">
      <section className="panel-section" aria-labelledby="sec-bahn">
        <h3 id="sec-bahn">Freie Bahn und Punkte</h3>
        <p className="hint">
          Griffe in der Vorschau ziehen. Doppelklick auf die Bahn fügt einen Punkt hinzu, Alt-Klick oder Entf entfernt ihn.
          Bahn: {s.path ? `${s.path.length} gesetzte Punkte` : `automatisch (${nPath} Punkte)`}.
        </p>
        <div className="btn-row">
          <button type="button" onClick={addPoint} disabled={nPath >= MAX_PATH_POINTS} data-testid="bahn-add">Bahnpunkt +</button>
          <button type="button" onClick={removePoint} disabled={nPath <= MIN_PATH_POINTS} data-testid="bahn-remove">Bahnpunkt −</button>
          <button type="button" onClick={() => edit.commit({ ...s, path: null })} disabled={!s.path} data-testid="bahn-auto">Bahn automatisch</button>
        </div>
        <div className="btn-row">
          <button type="button" onClick={() => edit.commit({ ...s, starts: null, startsB: null })} disabled={!s.starts && !s.startsB}>Startpunkte automatisch</button>
          <button type="button" onClick={() => edit.commit({ ...s, emphasis: null })} disabled={!s.emphasis}>Schwerpunkt automatisch</button>
          {s.kind === 'sonne' ? <button type="button" onClick={() => edit.commit({ ...s, center: null })} disabled={!s.center}>Zentrum automatisch</button> : null}
        </div>
        <label className="field">
          <span>Seitenverhältnis</span>
          <select value={s.aspect} onChange={(e) => edit.commit({ ...s, aspect: e.target.value as Aspect })} data-testid="aspect">
            {ASPECTS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </label>
        <div className="toggle-row">
          {s.kind === 'mineral' ? (
            <label><input type="checkbox" checked={s.facets} onChange={(e) => edit.commit({ ...s, facets: e.target.checked })} data-testid="facets" /> Facettenlinien</label>
          ) : null}
          <label><input type="checkbox" checked={s.showBackground} onChange={(e) => edit.commit({ ...s, showBackground: e.target.checked })} data-testid="show-background" /> Blasse Hintergrundlinien</label>
        </div>
        <label className="field">
          <span>Hintergrundfläche</span>
          <select value={s.backdrop} onChange={(e) => edit.commit({ ...s, backdrop: e.target.value as Backdrop })} data-testid="backdrop"
            title={BACKDROPS.find((b) => b.id === s.backdrop)?.help}>
            {BACKDROPS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </label>
        {s.backdrop !== 'ohne' ? (
          <>
            <p className="hint">{BACKDROPS.find((b) => b.id === s.backdrop)?.help} Ein anderer Seed ergibt eine andere Anordnung.</p>
            <ParamSlider s={s} k="backdropAmount" edit={edit} />
          </>
        ) : null}
        {s.kind === 'begegnung' ? <TextSeeds s={s} edit={edit} /> : null}
      </section>

      {groups.map((g) => (
        <section className="panel-section" key={g} aria-labelledby={`sec-${g}`}>
          <h3 id={`sec-${g}`}>{GROUP_LABEL[g]}</h3>
          {specs.filter((x) => x.group === g).map((x) => (
            <div key={x.key}>
              <ParamSlider s={s} k={x.key} edit={edit} />
              {x.key === 'crop' && (s.params.crop > 100) ? (
                <div className="field-row">
                  <label className="field"><span>Ausschnittzentrum waagerecht</span>
                    <input type="range" min={0} max={1} step={0.01} value={s.focusX}
                      onChange={(e) => edit.preview({ ...s, focusX: +e.target.value })} onPointerUp={() => edit.commit()} onKeyUp={() => edit.commit()} /></label>
                  <label className="field"><span>senkrecht</span>
                    <input type="range" min={0} max={1} step={0.01} value={s.focusY}
                      onChange={(e) => edit.preview({ ...s, focusY: +e.target.value })} onPointerUp={() => edit.commit()} onKeyUp={() => edit.commit()} /></label>
                </div>
              ) : null}
            </div>
          ))}
        </section>
      ))}
      <button type="button" className="link-btn" onClick={() => edit.commit({ ...s, params: defaultParams(s.kind) })} data-testid="reset-params">
        Alle Regler auf Startwerte (Seed, Punkte und Palette bleiben)
      </button>
    </div>
  );
}

/** Zwei lokale Texteingaben → reproduzierbare Seeds. Der Text wird nirgends gespeichert. */
function TextSeeds({ s, edit }: { s: Settings; edit: SettingsEdit }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [seedB, setSeedB] = useState(String(s.seedB));
  useEffect(() => setSeedB(String(s.seedB)), [s.seedB]);
  const apply = () => {
    const next = { ...s };
    if (a.trim()) next.seed = seedFromText(a);
    if (b.trim()) next.seedB = seedFromText(b);
    edit.commit(next);
    setA('');
    setB('');
  };
  return (
    <fieldset className="text-seeds">
      <legend>Zwei Felder</legend>
      <label className="field"><span>Seed zweites Feld</span>
        <input type="text" inputMode="numeric" value={seedB} data-testid="seed-b"
          onChange={(e) => setSeedB(e.target.value.replace(/[^0-9]/g, ''))}
          onBlur={() => seedB !== '' && +seedB !== s.seedB && edit.commit({ ...s, seedB: Math.min(999999, +seedB) })}
          onKeyDown={(e) => e.key === 'Enter' && seedB !== '' && edit.commit({ ...s, seedB: Math.min(999999, +seedB) })} />
      </label>
      <p className="hint">Optional: aus zwei kurzen Texten (z. B. Wörtern) je einen Seed ableiten. Gespeichert und exportiert werden nur die Zahlen.</p>
      <div className="field-row">
        <label className="field"><span>Text für Feld A</span>
          <input type="text" value={a} onChange={(e) => setA(e.target.value)} autoComplete="off" data-testid="text-a" /></label>
        <label className="field"><span>Text für Feld B</span>
          <input type="text" value={b} onChange={(e) => setB(e.target.value)} autoComplete="off" data-testid="text-b" /></label>
      </div>
      <button type="button" onClick={apply} disabled={!a.trim() && !b.trim()} data-testid="text-apply">Seeds ableiten</button>
      <p className="hint warn">
        Achtung: Der abgeleitete Seed ist keine sichere Anonymisierung. Wer den Text errät, kann ihn am Seed bestätigen.
        Keine vertraulichen Angaben eingeben.
      </p>
    </fieldset>
  );
}
