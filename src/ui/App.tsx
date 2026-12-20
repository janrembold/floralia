import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { GenerateRequest } from '../engine';
import type { ClassicSettings } from '../engine/classic';
import { PALETTES } from '../engine/palettes';
import { ASPECTS, type StudioSettings } from '../engine/params';
import type { Scene } from '../engine/scene';
import { getPlants, plantSettings, resolvePalette } from '../engine/studio';
import { applyPlantPatch, PlantPanel } from './PlantPanel';
import { renderSceneToCanvas } from '../render/canvas';
import { computeLayout } from '../render/printGeometry';
import {
  defaultProject, exportFileName, historyReducer, initHistory, parseProject, ProjectError, serializeProject,
  type ExportSettings, type Project,
} from '../state/project';
import { GeneratorClient } from '../workers/client';
import { Artboard } from './Artboard';
import { ClassicControls, StudioControls, type Edit } from './Controls';
import { download, ExportDialog } from './ExportDialog';
import { PaletteGrid, PalettePicker, stepPalette } from './PalettePicker';

export const STORAGE_KEY = 'floralia-projekt-v1';

function loadInitial(): { project: Project; error: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { project: defaultProject(), error: null };
    return { project: parseProject(raw), error: null };
  } catch (err) {
    const msg = err instanceof ProjectError ? err.message : 'Unbekannter Fehler.';
    return { project: defaultProject(), error: `Der gespeicherte Zustand konnte nicht wiederhergestellt werden: ${msg} Es wurde das Startmotiv geladen; die alte Speicherung bleibt erhalten, bis du etwas änderst.` };
  }
}

const requestOf = (p: Project): GenerateRequest => (p.mode === 'classic' ? { mode: 'classic', classic: p.classic } : { mode: 'studio', studio: p.studio });

export function App() {
  const initial = useMemo(loadInitial, []);
  const [hist, dispatch] = useReducer(historyReducer, initial.project, initHistory);
  const project = hist.present;
  const [banner, setBanner] = useState<string | null>(initial.error);
  const [scene, setScene] = useState<Scene | null>(null);
  const [sceneKey, setSceneKey] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const clientRef = useRef<GeneratorClient | null>(null);
  if (!clientRef.current) clientRef.current = new GeneratorClient();
  const client = clientRef.current;
  const fileRef = useRef<HTMLInputElement>(null);
  const dirtyRef = useRef(false);

  useEffect(() => () => client.dispose(), [client]);

  // Szene erzeugen: immer nur eine Anfrage im Flug, die jeweils neueste wird nachgereicht
  const inflight = useRef(false);
  const queued = useRef<GenerateRequest | null>(null);
  const run = useCallback((req: GenerateRequest) => {
    if (inflight.current) {
      queued.current = req;
      return;
    }
    inflight.current = true;
    setBusy(true);
    client.generate(req).then((res) => {
      inflight.current = false;
      const next = queued.current;
      queued.current = null;
      // Zwischenstand zeigen (als veraltet markiert) und sofort den neuesten Zustand nachreichen
      if (next && JSON.stringify(next) !== res.key) run(next);
      else setBusy(false);
      if (res.scene) {
        setScene(res.scene);
        setSceneKey(res.key);
        setGenError(null);
      } else if (res.error) {
        setGenError(res.error.message + ' Das zuletzt gültige Bild bleibt stehen.');
      }
    });
  }, [client]);

  const req = useMemo(() => requestOf(project), [project]);
  const reqKey = useMemo(() => JSON.stringify(req), [req]);
  useEffect(() => run(req), [reqKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lokale Wiederherstellung
  useEffect(() => {
    if (!dirtyRef.current) {
      dirtyRef.current = true;
      if (initial.error) return; // fehlerhafte Speicherung nicht sofort überschreiben
    }
    const t = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, serializeProject(project)); } catch { /* Speicher voll oder gesperrt */ }
    }, 300);
    return () => clearTimeout(t);
  }, [project, initial.error]);

  const set = (p: Project) => dispatch({ type: 'set', project: p });
  // Mehrere Pflanzen: der Inspektor bearbeitet die ausgewählte Pflanze, Leinwandfelder gelten für alle
  const plants = getPlants(project.studio);
  const [selRaw, setSel] = useState(0);
  const sel = Math.min(selRaw, plants.length - 1);
  const effective = plantSettings(project.studio, plants[sel]);
  const applyStudio = (patch: Partial<StudioSettings>) => applyPlantPatch(project.studio, sel, patch);
  const studioEdit: Edit<StudioSettings> = {
    preview: (patch) => dispatch({ type: 'preview', project: { ...project, studio: applyStudio(patch) } }),
    commit: (patch) => (patch ? set({ ...project, studio: applyStudio(patch) }) : dispatch({ type: 'commit' })),
  };
  const classicEdit: Edit<ClassicSettings> = {
    preview: (patch) => dispatch({ type: 'preview', project: { ...project, classic: { ...project.classic, ...patch } } }),
    commit: (patch) => (patch ? set({ ...project, classic: { ...project.classic, ...patch } }) : dispatch({ type: 'commit' })),
  };

  const isStudio = project.mode === 'studio';
  const paletteId = isStudio ? project.studio.paletteId : PALETTES[project.classic.palette].id;
  const activePalette = isStudio ? resolvePalette(project.studio) : PALETTES[project.classic.palette];
  const selectPalette = useCallback((id: string) => {
    if (project.mode === 'studio') set({ ...project, studio: { ...project.studio, paletteId: id } });
    else set({ ...project, classic: { ...project.classic, palette: Math.max(0, PALETTES.findIndex((p) => p.id === id)) } });
  }, [project]); // eslint-disable-line react-hooks/exhaustive-deps

  const seed = isStudio ? effective.seed : project.classic.seed;
  const setSeed = (v: number) => {
    const s = Math.max(0, Math.min(999999, Math.round(v)));
    if (isStudio) set({ ...project, studio: applyStudio({ seed: s }) });
    else set({ ...project, classic: { ...project.classic, seed: s } });
  };
  // Einzige Stelle mit unvorhersehbarer Zahl: neuer Seed auf Knopfdruck
  const newTree = () => setSeed(Math.floor(Math.random() * 1e6));
  const [seedText, setSeedText] = useState(String(seed));
  useEffect(() => setSeedText(String(seed)), [seed]);

  // Tastatur: Pfeiltasten wechseln die Palette (außerhalb von Eingabefeldern), Strg+Z / Strg+Umschalt+Z
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (exportOpen) return;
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
      if (typing || t?.closest?.('.artboard-scroll')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (t && t.tagName === 'BUTTON' && t.getAttribute('role') === 'radio') return;
        e.preventDefault();
        selectPalette(stepPalette(project.mode, paletteId, e.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project, paletteId, exportOpen, selectPalette]);

  const getExactScene = useCallback(async () => {
    const res = await client.generate(requestOf(project));
    return res.scene ?? null;
  }, [client, project]);

  // Paletten-Raster: dasselbe Motiv in allen Farbwelten, aus vorhandener Geometrie (Cache)
  const thumbKey = isStudio
    ? JSON.stringify({ ...project.studio, paletteId: '' })
    : JSON.stringify({ ...project.classic, palette: -1 });
  const makeThumbScene = useCallback(async (id: string) => {
    const r: GenerateRequest = project.mode === 'studio'
      ? { mode: 'studio', studio: { ...project.studio, paletteId: id } }
      : { mode: 'classic', classic: { ...project.classic, palette: PALETTES.findIndex((p) => p.id === id) } };
    return (await client.generate(r)).scene ?? null;
  }, [thumbKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const importFile = async (f: File) => {
    try {
      const p = parseProject(await f.text());
      dispatch({ type: 'replace', project: p });
      setBanner(`Projekt „${f.name}“ geladen.`);
    } catch (err) {
      setBanner(`Import fehlgeschlagen: ${err instanceof Error ? err.message : String(err)} Das aktuelle Bild bleibt unverändert.`);
    }
  };

  const setExport = (e: ExportSettings) => set({ ...project, export: e });
  const canUndo = hist.past.length > 0 || hist.dragBase !== null;

  return (
    <div className={'app mode-' + project.mode}>
      <header className="topbar">
        <div className="brand">
          <h1>Floralia</h1>
          <small>Generative Kreisstudien</small>
        </div>
        <div className="mode-switch seg" role="radiogroup" aria-label="Betriebsart">
          <button type="button" role="radio" aria-checked={isStudio} onClick={() => set({ ...project, mode: 'studio' })} data-testid="mode-studio">Studio</button>
          <button type="button" role="radio" aria-checked={!isStudio} onClick={() => set({ ...project, mode: 'classic' })} data-testid="mode-classic">Klassik</button>
        </div>
        <div className="seed-box">
          <label htmlFor="seed">Seed{isStudio && plants.length > 1 ? ` · Pflanze ${sel + 1}` : ''}</label>
          <input id="seed" type="text" inputMode="numeric" value={seedText} data-testid="seed"
            onChange={(e) => setSeedText(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={() => seedText !== '' && +seedText !== seed && setSeed(+seedText)}
            onKeyDown={(e) => e.key === 'Enter' && seedText !== '' && setSeed(+seedText)} />
          <button type="button" className="primary" onClick={newTree} data-testid="new-tree">Neuer Baum</button>
        </div>
        <div className="palette-box">
          <PalettePicker mode={project.mode} selected={paletteId} active={activePalette} onSelect={selectPalette}
            customColors={project.studio.customColors}
            onCustomColors={(c) => set({ ...project, studio: { ...project.studio, customColors: c } })} />
          <button type="button" onClick={() => selectPalette(stepPalette(project.mode, paletteId, 1))} title="Nächste Farbwelt, gleicher Baum" data-testid="new-color">Neue Farbe</button>
        </div>
        <div className="history" role="group" aria-label="Verlauf">
          <button type="button" onClick={() => dispatch({ type: 'undo' })} disabled={!canUndo} aria-label="Rückgängig (Strg+Z)" data-testid="undo">↶ Rückgängig</button>
          <button type="button" onClick={() => dispatch({ type: 'redo' })} disabled={!hist.future.length} aria-label="Wiederholen (Strg+Umschalt+Z)" data-testid="redo">↷ Wiederholen</button>
        </div>
      </header>

      {banner ? (
        <div className="banner" role="alert" data-testid="banner">
          <span>{banner}</span>
          <button type="button" className="icon-btn" onClick={() => setBanner(null)} aria-label="Hinweis schließen">✕</button>
        </div>
      ) : null}

      <main className="workspace">
        <Artboard scene={scene} busy={busy} error={genError} stale={sceneKey !== reqKey && !!scene} />
        <aside className="inspector" aria-label="Einstellungen">
          {isStudio ? (
            <>
            <PlantPanel studio={project.studio} selected={sel} onSelect={setSel}
              onChange={(studio, nextSel, preview) => {
                if (preview) dispatch({ type: 'preview', project: { ...project, studio } });
                else set({ ...project, studio });
                if (nextSel !== undefined) setSel(nextSel);
              }}
              onCommitDrag={() => dispatch({ type: 'commit' })} />
            <StudioControls s={effective} edit={studioEdit} scene={scene}
              formatPreview={<FormatPreview project={project} client={client} onPick={(c) => studioEdit.commit({ compose: c })} />}
              paletteGrid={<PaletteGrid mode="studio" selected={paletteId} makeScene={makeThumbScene} onSelect={selectPalette} stateKey={thumbKey} />} />
            </>
          ) : (
            <ClassicControls c={project.classic} edit={classicEdit} onStudio={() => set({ ...project, mode: 'studio' })}
              paletteGrid={<PaletteGrid mode="classic" selected={paletteId} makeScene={makeThumbScene} onSelect={selectPalette} stateKey={thumbKey} />} />
          )}
          <div className="project-actions">
            <button type="button" className="primary big" onClick={() => setExportOpen(true)} data-testid="open-export">Export …</button>
            <div className="row">
              <button type="button" onClick={() => download(new Blob([serializeProject(project)], { type: 'application/json' }), exportFileName(project, 'json'))} data-testid="save-json">Projekt speichern</button>
              <button type="button" onClick={() => fileRef.current?.click()} data-testid="load-json">Projekt laden</button>
              <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} data-testid="file-input" />
            </div>
            <button type="button" className="link-btn" onClick={() => {
              const d = defaultProject();
              set(isStudio ? { ...project, studio: d.studio } : { ...project, classic: d.classic });
            }}>{isStudio ? 'Studio' : 'Klassik'} auf Startwerte zurücksetzen</button>
            <p className="hint">Mit demselben Seed und denselben Einstellungen entsteht wieder dasselbe Motiv. Der Zustand wird lokal im Browser gespeichert.</p>
          </div>
        </aside>
      </main>

      {exportOpen ? (
        <ExportDialog project={project} getScene={getExactScene} onChange={setExport} onClose={() => setExportOpen(false)}
          onFocus={(fx, fy) => set({ ...project, studio: { ...project.studio, focusX: fx, focusY: fy } })} />
      ) : null}
    </div>
  );
}

/** Echte Vorschau: neu komponiert gegenüber beschnitten. */
function FormatPreview({ project, client, onPick }: { project: Project; client: GeneratorClient; onPick: (c: StudioSettings['compose']) => void }) {
  const aspectLabel = ASPECTS.find((a) => a.id === project.studio.aspect)!.label;
  return (
    <div className="format-preview">
      <p className="hint">Wie soll {aspectLabel} entstehen?</p>
      <div className="format-thumbs">
        {(['neu', 'beschnitt'] as const).map((c) => (
          <FormatThumb key={c} compose={c} project={project} client={client} selected={project.studio.compose === c} onPick={() => onPick(c)} />
        ))}
      </div>
    </div>
  );
}

function FormatThumb({ compose, project, client, selected, onPick }: { compose: StudioSettings['compose']; project: Project; client: GeneratorClient; selected: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify({ ...project.studio, compose });
  useEffect(() => {
    let alive = true;
    client.generate({ mode: 'studio', studio: { ...project.studio, compose } }).then((res) => {
      const c = ref.current;
      if (!alive || !c || !res.scene) return;
      const s = res.scene;
      const w = 200;
      const h = Math.round((w * s.viewport.height) / s.viewport.width);
      c.width = w;
      c.height = h;
      const layout = computeLayout(s, { widthMm: s.viewport.width, heightMm: s.viewport.height, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
      renderSceneToCanvas(s, { ctx: c.getContext('2d')!, pixelWidth: w, pixelHeight: h }, { layout, transparent: false });
    });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button type="button" className={'thumb' + (selected ? ' is-selected' : '')} aria-pressed={selected} onClick={onPick}>
      <canvas ref={ref} aria-hidden="true" />
      <span>{compose === 'neu' ? 'Neu komponiert' : 'Aus 4:3 beschnitten'}</span>
    </button>
  );
}
