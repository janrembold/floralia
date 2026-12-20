import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { GenerateRequest } from '../engine';
import { defaultSettings, KINDS, MAX_PATH_POINTS, MIN_PATH_POINTS, type Kind, type Pt, type Settings } from '../engine/params';
import { resolvePalette } from '../engine/palettes';
import type { HandleRole, Scene } from '../engine/scene';
import { lineageOf, type Candidate } from '../state/evolve';
import {
  defaultProject, exportDefaultsFor, exportFileName, historyReducer, initHistory, parseProject, parseProjectText, ProjectError, serializeProject,
  type ExportSettings, type MigrationInfo, type Project,
} from '../state/project';
import { GeneratorClient } from '../workers/client';
import { Artboard, type HandleEvent } from './Artboard';
import { Controls, ParamSlider, type SettingsEdit } from './Controls';
import { download, ExportDialog } from './ExportDialog';
import { GroupPanel } from './GroupPanel';
import { CustomPalette, PaletteGrid, PalettePicker, stepPalette } from './PalettePicker';
import { ProtocolPanel } from './ProtocolPanel';
import { SelectionPanel, VariantsPanel } from './SelectionPanel';

export const STORAGE_KEY = 'floralia-projekt-v2';
/** Speicher von Generator 1 – wird nur gelesen, nie überschrieben oder gelöscht. */
export const LEGACY_STORAGE_KEY = 'floralia-projekt-v1';

function loadInitial(): { project: Project; error: string | null; legacy: string | null } {
  let legacy: string | null = null;
  try {
    legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { project: defaultProject(), error: null, legacy };
    return { project: parseProject(raw), error: null, legacy: null };
  } catch (err) {
    const msg = err instanceof ProjectError ? err.message : 'Unbekannter Fehler.';
    return { project: defaultProject(), error: `Der gespeicherte Zustand konnte nicht wiederhergestellt werden: ${msg} Es wurde das Startmotiv geladen; die alte Speicherung bleibt erhalten, bis du etwas änderst.`, legacy: null };
  }
}

const requestOf = (s: Settings): GenerateRequest => ({ settings: s });
type Tab = 'regler' | 'gruppen' | 'auswahl' | 'farben' | 'protokoll';
const TABS: { id: Tab; label: string }[] = [
  { id: 'regler', label: 'Regler' },
  { id: 'gruppen', label: 'Gruppen' },
  { id: 'auswahl', label: 'Auswahl' },
  { id: 'farben', label: 'Farben' },
  { id: 'protokoll', label: 'Protokoll' },
];

let variantCounter = 0;

export function App() {
  const initial = useMemo(loadInitial, []);
  const [hist, dispatch] = useReducer(historyReducer, initial.project, initHistory);
  const project = hist.present;
  const s = project.settings;
  const [banner, setBanner] = useState<ReactNode>(initial.error);
  const [scene, setScene] = useState<Scene | null>(null);
  const [sceneKey, setSceneKey] = useState('');
  const [genError, setGenError] = useState<ReactNode>(null);
  const [busy, setBusy] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('regler');
  const [gray, setGray] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [showCollisions, setShowCollisions] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [migration, setMigration] = useState<{ project: Project; info: MigrationInfo; source: string } | null>(null);
  const clientRef = useRef<{ main: GeneratorClient; aux: GeneratorClient } | null>(null);
  if (!clientRef.current) clientRef.current = { main: new GeneratorClient(), aux: new GeneratorClient(GeneratorClient.defaultFactory(), 'queue') };
  const { main: client, aux } = clientRef.current;
  const fileRef = useRef<HTMLInputElement>(null);
  const dirtyRef = useRef(false);

  useEffect(() => () => { client.dispose(); aux.dispose(); }, [client, aux]);

  const dragging = hist.dragBase !== null;
  const req = useMemo(() => requestOf(s), [s]);
  const reqKey = useMemo(() => JSON.stringify(req), [req]);
  const latest = useRef(reqKey);
  latest.current = reqKey;
  useEffect(() => {
    setBusy(true);
    client.generate(req, { final: !dragging }).then((res) => {
      if (res.cancelled) return;
      if (res.key === latest.current) setBusy(false);
      if (res.scene) {
        setScene(res.scene);
        setSceneKey(res.key);
        setGenError(null);
      } else if (res.error) {
        setGenError(
          <>
            <span>{res.error.message}</span>
            {res.error.reducible?.length ? <span> Verringern lässt sich die Last mit: {res.error.reducible.join(', ')}.</span> : null}
          </>,
        );
      }
    });
  }, [reqKey, dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lokale Wiederherstellung (eigener Schlüssel; der Speicher von Generator 1 bleibt unberührt)
  useEffect(() => {
    if (!dirtyRef.current) {
      dirtyRef.current = true;
      if (initial.error) return;
    }
    const t = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, serializeProject(project)); } catch { /* Speicher voll oder gesperrt */ }
    }, 300);
    return () => clearTimeout(t);
  }, [project, initial.error]);

  const set = (p: Project) => dispatch({ type: 'set', project: p });
  const setSettings = (ns: Settings) => set({ ...project, settings: ns });
  const edit: SettingsEdit = {
    preview: (ns) => dispatch({ type: 'preview', project: { ...project, settings: ns } }),
    commit: (ns) => (ns ? setSettings(ns) : dispatch({ type: 'commit' })),
  };

  const offerLegacy = (text: string, source: string) => {
    try {
      const r = parseProjectText(text);
      if (r.migration) setMigration({ project: r.project, info: r.migration, source });
      else {
        dispatch({ type: 'replace', project: r.project });
        setBanner(`Projekt „${source}“ geladen.`);
      }
    } catch (err) {
      setBanner(`Import fehlgeschlagen: ${err instanceof Error ? err.message : String(err)} Das aktuelle Bild bleibt unverändert.`);
    }
  };
  useEffect(() => {
    if (initial.legacy) {
      setBanner(
        <span>
          Im Browser liegt noch ein Projekt aus Generator 1.{' '}
          <button type="button" className="link-btn inline" onClick={() => offerLegacy(initial.legacy!, 'lokaler Speicher (Generator 1)')} data-testid="legacy-offer">Als Kopie übernehmen …</button>
        </span>,
      );
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const switchKind = (k: Kind) => {
    if (k === s.kind) return;
    const ns = defaultSettings(k);
    ns.customColors = s.customColors;
    setSelectedGroup(null);
    set({ ...project, settings: ns, export: exportDefaultsFor(ns.aspect) });
  };

  const setSeed = (v: number) => setSettings({ ...s, seed: Math.max(0, Math.min(999999, Math.round(v))) });
  // Einzige unvorhersehbare Zahl: neuer Seed auf ausdrücklichen Knopfdruck
  const newSeed = () => setSeed(Math.floor(Math.random() * 1e6));
  const [seedText, setSeedText] = useState(String(s.seed));
  useEffect(() => setSeedText(String(s.seed)), [s.seed]);

  const selectPalette = useCallback((id: string) => setSettings({ ...project.settings, paletteId: id }), [project]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (exportOpen || migration) return;
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (typing && t.tagName !== 'INPUT') return;
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
        return;
      }
      if (typing || t !== document.body) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        selectPalette(stepPalette(project.settings.paletteId, e.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project, exportOpen, migration, selectPalette]);

  const getExactScene = useCallback(async () => {
    const res = await client.generate(requestOf(project.settings), { final: true });
    return res.scene ?? null;
  }, [client, project.settings]);

  const auxRender = useCallback(async (st: Settings) => (await aux.generate(requestOf(st))).scene ?? null, [aux]);
  const thumbKey = JSON.stringify({ ...s, paletteId: '' });
  const makeThumbScene = useCallback((id: string) => auxRender({ ...s, paletteId: id }), [thumbKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /* --- direkte Manipulation --- */
  const handlePoints = (role: HandleRole): Pt[] => {
    if (!scene) return [];
    const W = scene.viewport.width, H = scene.viewport.height;
    const off = role === 'bahn' ? scene.guides.pathOffset : { x: 0, y: 0 };
    return scene.guides.handles.filter((h) => h.role === role).map((h) => ({ x: h.x / W - off.x, y: h.y / H - off.y }));
  };
  const onHandle = (e: HandleEvent) => {
    let ns: Settings = s;
    if (e.role === 'bahn') {
      const off = scene?.guides.pathOffset ?? { x: 0, y: 0 };
      const pts = [...(s.path ?? handlePoints('bahn'))];
      pts[e.index] = { x: e.pt.x - off.x, y: e.pt.y - off.y };
      ns = { ...s, path: pts };
    } else if (e.role === 'start' || e.role === 'startB') {
      const key = e.role === 'start' ? 'starts' : 'startsB';
      const pts = [...(s[key] ?? handlePoints(e.role))];
      pts[e.index] = e.pt;
      ns = { ...s, [key]: pts };
    } else if (e.role === 'zentrum') ns = { ...s, center: e.pt };
    else ns = { ...s, emphasis: e.pt };
    if (e.phase === 'move') edit.preview(ns);
    else {
      dispatch({ type: 'preview', project: { ...project, settings: ns } });
      dispatch({ type: 'commit' });
    }
  };
  const onAddPathPoint = (pt: Pt) => {
    const off = scene?.guides.pathOffset ?? { x: 0, y: 0 };
    const p = s.path ?? handlePoints('bahn');
    if (p.length >= MAX_PATH_POINTS) return;
    const q = { x: pt.x - off.x, y: pt.y - off.y };
    let bi = 0, best = Infinity;
    for (let i = 0; i + 1 < p.length; i++) {
      const d = Math.hypot(q.x - p[i].x, q.y - p[i].y) + Math.hypot(q.x - p[i + 1].x, q.y - p[i + 1].y) - Math.hypot(p[i + 1].x - p[i].x, p[i + 1].y - p[i].y);
      if (d < best) { best = d; bi = i; }
    }
    setSettings({ ...s, path: [...p.slice(0, bi + 1), q, ...p.slice(bi + 1)] });
  };
  const onRemovePathPoint = (i: number) => {
    const p = s.path ?? handlePoints('bahn');
    if (p.length <= MIN_PATH_POINTS) return;
    setSettings({ ...s, path: p.filter((_, j) => j !== i) });
  };

  const importFile = async (f: File) => offerLegacy(await f.text(), f.name);
  const setExport = (e: ExportSettings) => set({ ...project, export: e });
  const canUndo = hist.past.length > 0 || hist.dragBase !== null;
  const activePalette = resolvePalette(s.paletteId, s.customColors);
  const kindInfo = KINDS.find((k) => k.id === s.kind)!;
  const statsLabels = s.kind === 'sonne'
    ? { branches: 'Verbindungslinien', groups: 'Kreisgruppen' }
    : { branches: 'Aktive Äste', groups: s.kind === 'mineral' ? 'Inseln' : 'Blütengruppen' };

  const adopt = (c: Candidate) => {
    set({ ...project, settings: c.settings, lineage: [...project.lineage, lineageOf(c)] });
    setBanner(`Variante ${c.id} übernommen. Herkunft im Werkprotokoll vermerkt; Rückgängig stellt den vorigen Zustand her.`);
  };

  return (
    <div className={'app kind-' + s.kind}>
      <header className="topbar">
        <div className="brand">
          <h1>Floralia</h1>
          <small>Generator 2</small>
        </div>
        <div className="kind-switch seg" role="radiogroup" aria-label="Bildtyp">
          {KINDS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={s.kind === k.id} onClick={() => switchKind(k.id)} title={k.help} data-testid={`kind-${k.id}`}>
              {k.label}
            </button>
          ))}
        </div>
        <div className="seed-box">
          <label htmlFor="seed">Seed</label>
          <input id="seed" type="text" inputMode="numeric" value={seedText} data-testid="seed"
            onChange={(e) => setSeedText(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={() => seedText !== '' && +seedText !== s.seed && setSeed(+seedText)}
            onKeyDown={(e) => e.key === 'Enter' && seedText !== '' && setSeed(+seedText)} />
          <button type="button" className="primary" onClick={newSeed} data-testid="new-seed">Neuer Seed</button>
        </div>
        <PalettePicker selected={s.paletteId} active={activePalette} onSelect={selectPalette}
          customColors={s.customColors} onCustomColors={(c) => setSettings({ ...s, customColors: c })} />
        <div className="history" role="group" aria-label="Verlauf">
          <button type="button" onClick={() => dispatch({ type: 'undo' })} disabled={!canUndo} aria-label="Rückgängig (Strg+Z)" data-testid="undo">↶</button>
          <button type="button" onClick={() => dispatch({ type: 'redo' })} disabled={!hist.future.length} aria-label="Wiederholen (Strg+Umschalt+Z)" data-testid="redo">↷</button>
        </div>
      </header>

      {banner ? (
        <div className="banner" role="alert" data-testid="banner">
          <span>{banner}</span>
          <button type="button" className="icon-btn" onClick={() => setBanner(null)} aria-label="Hinweis schließen">✕</button>
        </div>
      ) : null}

      <main className="workspace">
        <Artboard
          scene={scene}
          busy={busy}
          error={genError}
          stale={sceneKey !== reqKey && !!scene}
          gray={gray}
          showGuides={showGuides}
          showCollisions={showCollisions}
          selectedGroup={selectedGroup}
          onSelectGroup={(id) => { setSelectedGroup(id); if (id) setTab('gruppen'); }}
          onHandle={onHandle}
          onAddPathPoint={onAddPathPoint}
          onRemovePathPoint={onRemovePathPoint}
          statsLabels={statsLabels}
          bar={
            <div className="quick">
              <ParamSlider s={s} k="branchAmount" edit={edit} testPrefix="quick" />
              <ParamSlider s={s} k="bloomAmount" edit={edit} testPrefix="quick" />
              <div className="toggle-row">
                <label><input type="checkbox" checked={showGuides} onChange={(e) => setShowGuides(e.target.checked)} data-testid="show-guides" /> Bahn und Griffe</label>
                <label><input type="checkbox" checked={gray} onChange={(e) => setGray(e.target.checked)} data-testid="grayscale" /> Graustufen</label>
              </div>
            </div>
          }
        />
        <aside className="inspector" aria-label="Einstellungen">
          <p className="kind-help"><strong>{kindInfo.label}</strong> · {kindInfo.short}. {kindInfo.help}</p>
          <nav className="tabs" role="tablist" aria-label="Bereiche">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} data-testid={`tab-${t.id}`}>{t.label}</button>
            ))}
          </nav>
          <div className="tab-body" role="tabpanel">
            {tab === 'regler' ? <Controls s={s} edit={edit} scene={scene} /> : null}
            {tab === 'gruppen' ? (
              <GroupPanel s={s} scene={scene} selected={selectedGroup} onSelect={setSelectedGroup} edit={edit}
                showCollisions={showCollisions} onShowCollisions={setShowCollisions} />
            ) : null}
            {tab === 'auswahl' ? (
              <>
                <SelectionPanel project={project} render={auxRender} onAdopt={adopt} gray={gray} />
                <VariantsPanel project={project}
                  onSave={(name) => set({ ...project, variants: [...project.variants, { id: `v${Date.now().toString(36)}${variantCounter++}`, name, settings: s }] })}
                  onLoad={(v) => setSettings(v.settings)}
                  onDelete={(id) => set({ ...project, variants: project.variants.filter((v) => v.id !== id) })} />
              </>
            ) : null}
            {tab === 'farben' ? (
              <div className="colors-panel">
                {s.paletteId === 'custom' ? <CustomPalette colors={s.customColors} onChange={(c) => setSettings({ ...s, customColors: c })} /> : null}
                <p className="hint">Vergleich: dieselbe Geometrie in jeder Palette. Ein Klick wählt die Palette; Seed, Punkte und Eingriffe bleiben.</p>
                <p className="hint source">Quelle der aktiven Palette: {activePalette.source}</p>
                <label><input type="checkbox" checked={gray} onChange={(e) => setGray(e.target.checked)} /> Graustufen (nur Ansicht)</label>
                <PaletteGrid selected={s.paletteId} makeScene={makeThumbScene} onSelect={selectPalette} stateKey={thumbKey} gray={gray} />
              </div>
            ) : null}
            {tab === 'protokoll' ? (
              <ProtocolPanel project={project} scene={scene}
                onNotes={(notes) => set({ ...project, notes })}
                onReview={(review) => set({ ...project, review })} />
            ) : null}
          </div>
          <div className="project-actions">
            <button type="button" className="primary big" onClick={() => setExportOpen(true)} data-testid="open-export">Export …</button>
            <div className="row">
              <button type="button" onClick={() => download(new Blob([serializeProject(project)], { type: 'application/json' }), exportFileName(project, 'json'))} data-testid="save-json">Projekt speichern</button>
              <button type="button" onClick={() => fileRef.current?.click()} data-testid="load-json">Projekt laden</button>
              <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} data-testid="file-input" />
            </div>
            <p className="hint">Gleicher Seed und gleiche Einstellungen ergeben dasselbe Motiv. Der Zustand wird nur lokal im Browser gespeichert.</p>
          </div>
        </aside>
      </main>

      {exportOpen ? (
        <ExportDialog project={project} getScene={getExactScene} onChange={setExport} onClose={() => setExportOpen(false)}
          onFocus={(fx, fy) => setSettings({ ...s, focusX: fx, focusY: fy })}
          onBackground={(v) => setSettings({ ...s, showBackground: v })} />
      ) : null}

      {migration ? (
        <div className="dialog-backdrop" role="presentation">
          <div className="dialog small" role="dialog" aria-modal="true" aria-labelledby="mig-title" data-testid="migration-dialog">
            <header className="dialog-head"><h2 id="mig-title">Projekt aus Generator {migration.info.fromGenerator}</h2></header>
            <div className="dialog-body single">
              <p>„{migration.source}“ wurde mit einer älteren Generatorversion (Projektschema {migration.info.fromSchema}) erstellt. Es wird <strong>als Kopie</strong> übernommen; die Originaldatei bzw. der alte Speicher bleibt unverändert.</p>
              <p><strong>Die Geometrie wird mit Generator 2 neu berechnet und sieht anders aus.</strong> Gleiche Seeds ergeben keine alten Koordinaten.</p>
              <h3>Übernommen</h3>
              <ul>{migration.info.adopted.map((a) => <li key={a}>{a}</li>)}</ul>
              {migration.info.dropped.length ? (<><h3>Nicht übernommen</h3><ul>{migration.info.dropped.map((a) => <li key={a}>{a}</li>)}</ul></>) : null}
              <div className="btn-row">
                <button type="button" className="primary" onClick={() => { dispatch({ type: 'replace', project: migration.project }); setMigration(null); setBanner('Altprojekt als Kopie übernommen. Mit „Rückgängig“ kehrst du zum vorigen Projekt zurück.'); }} data-testid="migration-accept">Als Kopie übernehmen</button>
                <button type="button" onClick={() => setMigration(null)} data-testid="migration-cancel">Abbrechen</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
