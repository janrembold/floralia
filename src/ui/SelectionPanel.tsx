import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../engine/params';
import type { Scene } from '../engine/scene';
import { combine, firstRound, KEEP_DEFAULT, PARAM_GROUPS, type Candidate, type KeepOptions } from '../state/evolve';
import type { NamedVariant, Project } from '../state/project';
import { drawScene } from './draw';
import { PALETTE_IDS } from './PalettePicker';

/**
 * Interaktive Auswahl: neun kleine Varianten, zwei Favoriten wählen,
 * Grundkomposition bestimmen, kombinieren. Nur die Wahl der Person steuert.
 */
export function SelectionPanel(p: {
  project: Project;
  render: (s: Settings) => Promise<Scene | null>;
  onAdopt: (c: Candidate) => void;
  gray: boolean;
}) {
  const [keep, setKeep] = useState<KeepOptions>(KEEP_DEFAULT);
  const [round, setRound] = useState(0);
  const [cands, setCands] = useState<Candidate[]>([]);
  const [fav, setFav] = useState<string[]>([]);
  const [basis, setBasis] = useState<'A' | 'B' | null>(null);

  const start = () => {
    const r = round + 1;
    setRound(r);
    setCands(firstRound(p.project.settings, keep, r, PALETTE_IDS.filter((x) => x !== 'custom')));
    setFav([]);
    setBasis(null);
  };
  const toggleFav = (id: string) => {
    setFav((f) => (f.includes(id) ? f.filter((x) => x !== id) : f.length >= 2 ? [f[1], id] : [...f, id]));
    setBasis(null);
  };
  const doCombine = () => {
    if (fav.length !== 2 || !basis) return;
    const a = cands.find((c) => c.id === fav[0])!;
    const b = cands.find((c) => c.id === fav[1])!;
    const r = round + 1;
    setRound(r);
    setCands(combine(a, b, basis, keep, r));
    setFav([]);
    setBasis(null);
  };

  return (
    <div className="selection-panel" data-testid="selection-panel">
      <section className="panel-section">
        <h3>Interaktive Auswahl</h3>
        <p className="hint">Neun Varianten des aktuellen Zustands. Zwei Favoriten wählen, die Grundkomposition festlegen und kombinieren. Mutationen bleiben innerhalb der Reglergrenzen.</p>
        <fieldset className="keep">
          <legend>Festhalten</legend>
          <label><input type="checkbox" checked={keep.features} onChange={(e) => setKeep({ ...keep, features: e.target.checked })} /> Bahn, Punkte, Gruppeneingriffe</label>
          <label><input type="checkbox" checked={keep.palette} onChange={(e) => setKeep({ ...keep, palette: e.target.checked })} /> Palette</label>
          <label><input type="checkbox" checked={keep.space} onChange={(e) => setKeep({ ...keep, space: e.target.checked })} /> Freiraum</label>
        </fieldset>
        <button type="button" className="primary" onClick={start} data-testid="evolve-start">Neun Varianten erzeugen</button>
      </section>
      {cands.length ? (
        <section className="panel-section">
          <div className="cand-grid">
            {cands.map((c) => (
              <CandidateThumb key={c.id} c={c} render={p.render} gray={p.gray}
                fav={fav.indexOf(c.id)} onFav={() => toggleFav(c.id)} onAdopt={() => p.onAdopt(c)} />
            ))}
          </div>
          {fav.length === 2 ? (
            <div className="combine-box">
              <p>Grundkomposition (Seed, Bahn, Punkte) übernehmen von:</p>
              <div className="seg" role="radiogroup" aria-label="Grundkomposition">
                <button type="button" role="radio" aria-checked={basis === 'A'} onClick={() => setBasis('A')} data-testid="basis-a">A · {fav[0]}</button>
                <button type="button" role="radio" aria-checked={basis === 'B'} onClick={() => setBasis('B')} data-testid="basis-b">B · {fav[1]}</button>
              </div>
              <button type="button" className="primary" disabled={!basis} onClick={doCombine} data-testid="evolve-combine">Kombinieren</button>
              <p className="hint">Je Kind wird jede Gruppe ({PARAM_GROUPS.map((g) => g.label).join(', ')}) ganz von A oder B übernommen.</p>
            </div>
          ) : <p className="hint">Favoriten: {fav.length} von 2.</p>}
        </section>
      ) : null}
    </div>
  );
}

function CandidateThumb(p: { c: Candidate; render: (s: Settings) => Promise<Scene | null>; gray: boolean; fav: number; onFav: () => void; onAdopt: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  useEffect(() => {
    let alive = true;
    p.render(p.c.settings).then((s) => alive && s && setScene(s));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.c.id, JSON.stringify(p.c.settings)]);
  useEffect(() => {
    if (scene && ref.current) drawScene(ref.current, scene, 110, { gray: p.gray });
  }, [scene, p.gray]);
  const mark = p.fav === 0 ? 'A' : p.fav === 1 ? 'B' : '';
  return (
    <div className={'cand' + (mark ? ' is-fav' : '')} data-testid="candidate">
      <button type="button" className="cand-pick" aria-pressed={!!mark} onClick={p.onFav} title={p.c.mutated.map((m) => `${m.key}: ${m.from}→${m.to}`).join('\n')}>
        <canvas ref={ref} aria-hidden="true" />
        <span>{p.c.id}{mark ? ` · ${mark}` : ''}</span>
      </button>
      <button type="button" className="link-btn inline" onClick={p.onAdopt}>übernehmen</button>
    </div>
  );
}

/** Benannte Varianten im Projekt. */
export function VariantsPanel(p: { project: Project; onSave: (name: string) => void; onLoad: (v: NamedVariant) => void; onDelete: (id: string) => void }) {
  const [name, setName] = useState('');
  return (
    <section className="panel-section" data-testid="variants">
      <h3>Benannte Varianten</h3>
      <div className="field-row">
        <input type="text" value={name} placeholder="Name der Variante" aria-label="Name der Variante" onChange={(e) => setName(e.target.value)} data-testid="variant-name" />
        <button type="button" disabled={!name.trim()} onClick={() => { p.onSave(name.trim()); setName(''); }} data-testid="variant-save">Sichern</button>
      </div>
      {p.project.variants.length ? (
        <ul className="variant-list">
          {p.project.variants.map((v) => (
            <li key={v.id}>
              <span>{v.name} <small>Seed {v.settings.seed}</small></span>
              <button type="button" onClick={() => p.onLoad(v)}>Laden</button>
              <button type="button" className="icon-btn small" aria-label={`Variante ${v.name} löschen`} onClick={() => p.onDelete(v.id)}>✕</button>
            </li>
          ))}
        </ul>
      ) : <p className="hint">Noch keine Varianten gesichert.</p>}
    </section>
  );
}
