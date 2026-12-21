import { BACKDROPS } from '../engine/backdrop';
import { KINDS, paramLabel, visibleParams } from '../engine/params';
import { paletteLabel, resolvePalette } from '../engine/palettes';
import type { Scene } from '../engine/scene';
import { REVIEW_QUESTIONS, type Project, type ReviewState } from './project';

/**
 * Lokales, optionales Werkprotokoll (JSON und Markdown). Es enthält nur, was
 * im Projekt tatsächlich steht oder aus der Szene ablesbar ist – nichts wird
 * ergänzt oder erfunden. Es wird nie in das öffentliche SVG geschrieben.
 */

export const LEGAL_LINKS = [
  { label: '§ 23 UrhG (Bearbeitungen und Umgestaltungen)', url: 'https://www.gesetze-im-internet.de/urhg/__23.html' },
  { label: 'EuGH C-580/23 und C-795/23 (Mio / konektra), Rn. 86–91', url: 'https://curia.europa.eu/juris/liste.jsf?num=C-580/23' },
  { label: '§ 4 Nr. 3 UWG (Nachahmungsschutz)', url: 'https://www.gesetze-im-internet.de/uwg_2004/__4.html' },
];

export const PROTOCOL_DISCLAIMER =
  'Dieses Protokoll dokumentiert Entscheidungen. Es ist keine rechtliche Prüfung oder Freigabe, enthält keine Ähnlichkeitsquote und sperrt keinen Export.';

export const SOURCES = [
  'Programmcode: Floralia Studio (eigener Code). Laufzeitbibliotheken: React und React DOM (MIT).',
  'Prüf- und Bauwerkzeuge (nicht im ausgelieferten Bild enthalten): Vite, Vitest, esbuild, tsx, pngjs, xmldom (MIT); TypeScript, Playwright (Apache-2.0); resvg-js (MPL-2.0).',
  'Edelstein-Paletten (Turmalin, Mondstein, Saphir & Kupfer, Madeira, Alexandrit, Padparadscha): Farbwerte aus dem Änderungsauftrag, Benennung nach Mineralen.',
  'Wada-Paletten: digitale Näherungen nach Sanzō Wada, „A Dictionary of Color Combinations“ (Referenz: wadacolors.com/combinations/<Nr>/), lokal hinterlegt. Die deutschen Namen sind Arbeitstitel.',
  'Keine fremden Bilder, Fotos oder Galeriebilder als Eingabe; keine Bild-KI zur Laufzeit.',
];

const STATE_LABEL: Record<ReviewState, string> = { offen: 'offen', ueberarbeiten: 'überarbeiten', geprueft: 'geprüft' };

export interface ProtocolEntry {
  /** bewusst gesetzt (Person) oder automatisch (Seed, Regelwerk) */
  origin: 'bewusst' | 'automatisch';
  what: string;
  value: string;
}

const pt = (p: { x: number; y: number }) => `(${p.x.toFixed(3)}, ${p.y.toFixed(3)})`;

export function protocolEntries(project: Project, scene: Scene | null): ProtocolEntry[] {
  const s = project.settings;
  const out: ProtocolEntry[] = [];
  const kindStart = KINDS.find((k) => k.id === s.kind)!;
  out.push({ origin: 'bewusst', what: 'Bildtyp', value: kindStart.label });
  out.push({ origin: s.seed === kindStart.seed ? 'automatisch' : 'bewusst', what: 'Seed', value: String(s.seed) + (s.seed === kindStart.seed ? ' (Startwert)' : '') });
  if (s.kind === 'begegnung') out.push({ origin: 'bewusst', what: 'Seed zweites Feld', value: String(s.seedB) });
  out.push({ origin: s.paletteId === kindStart.palette ? 'automatisch' : 'bewusst', what: 'Palette', value: paletteLabel(resolvePalette(s.paletteId, s.customColors)) });
  out.push({ origin: s.aspect === kindStart.aspect ? 'automatisch' : 'bewusst', what: 'Seitenverhältnis', value: s.aspect });

  const auto = (role: string) => scene?.guides.handles.filter((h) => h.role === role) ?? [];
  const W = scene?.viewport.width ?? 1;
  const H = scene?.viewport.height ?? 1;
  const autoPts = (role: string) => auto(role).map((h) => pt({ x: h.x / W, y: h.y / H })).join(' ');
  const feature = (what: string, manual: { x: number; y: number }[] | { x: number; y: number } | null, role: string) => {
    if (manual) out.push({ origin: 'bewusst', what, value: (Array.isArray(manual) ? manual : [manual]).map(pt).join(' ') });
    else if (auto(role).length) out.push({ origin: 'automatisch', what, value: autoPts(role) });
  };
  feature('Bahnpunkte', s.path, 'bahn');
  feature(s.kind === 'begegnung' ? 'Startpunkte Feld A' : 'Startpunkte', s.starts, 'start');
  if (s.kind === 'begegnung') feature('Startpunkte Feld B', s.startsB, 'startB');
  if (s.kind === 'sonne') feature('Zentrum', s.center, 'zentrum');
  feature('Schwerpunkt', s.emphasis, 'schwerpunkt');

  for (const spec of visibleParams(s.kind)) {
    const start = spec.start[s.kind]!;
    const v = s.params[spec.key];
    if (v !== start) out.push({ origin: 'bewusst', what: paramLabel(spec, s.kind), value: `${v} ${spec.unit} (Startwert ${start})`.trim() });
  }
  for (const [id, o] of Object.entries(s.overrides)) {
    const parts: string[] = [];
    if (o.pinned) parts.push('angeheftet');
    if (o.hidden) parts.push('ausgeblendet');
    if (o.scale !== undefined && o.scale !== 1) parts.push(`skaliert ${Math.round(o.scale * 100)} %`);
    if (parts.length) out.push({ origin: 'bewusst', what: `Kreisgruppe ${id}`, value: parts.join(', ') });
  }
  if (s.kind === 'mineral' && !s.facets) out.push({ origin: 'bewusst', what: 'Facettenlinien', value: 'ausgeschaltet' });
  if (s.backdrop !== 'ohne') out.push({ origin: 'bewusst', what: 'Hintergrundfläche', value: BACKDROPS.find((b) => b.id === s.backdrop)!.label });
  if (!s.showBackground) out.push({ origin: 'bewusst', what: 'Hintergrundlinien', value: 'ausgeschaltet' });
  return out;
}

export function protocolJson(project: Project, scene: Scene | null): string {
  return JSON.stringify(
    {
      format: 'floralia-werkprotokoll',
      version: 1,
      hinweis: PROTOCOL_DISCLAIMER,
      projekt: { generatorVersion: project.generatorVersion, algorithmus: project.algorithm, zufall: project.prng, schema: project.schema },
      seed: project.settings.seed,
      seedB: project.settings.kind === 'begegnung' ? project.settings.seedB : undefined,
      einstellungen: project.settings,
      eingriffe: protocolEntries(project, scene),
      auswahl: project.lineage,
      varianten: project.variants.map((v) => ({ id: v.id, name: v.name, seed: v.settings.seed })),
      migration: project.migratedFrom ?? null,
      quellen: SOURCES,
      notizen: project.notes,
      pruefliste: REVIEW_QUESTIONS.map((q, i) => ({ frage: q, stand: project.review[i]?.state ?? 'offen', kommentar: project.review[i]?.comment ?? '' })),
      rechtlicherKontext: LEGAL_LINKS,
    },
    null,
    2,
  );
}

const mdEsc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function protocolMarkdown(project: Project, scene: Scene | null): string {
  const s = project.settings;
  const kind = KINDS.find((k) => k.id === s.kind)!;
  const L: string[] = [];
  L.push(`# Werkprotokoll · ${kind.label} · Seed ${s.seed}${s.kind === 'begegnung' ? ` / ${s.seedB}` : ''}`);
  L.push('');
  L.push(`> ${PROTOCOL_DISCLAIMER}`);
  L.push('');
  L.push(`Generator ${project.generatorVersion} · Algorithmus ${project.algorithm} · Zufall ${project.prng} · Projektschema ${project.schema}`);
  if (project.migratedFrom) L.push(`\nÜbernommen aus Schema ${project.migratedFrom.fromSchema} (Generator ${project.migratedFrom.fromGenerator}) als Kopie; Geometrie neu berechnet.`);
  L.push('');
  L.push('## Eingriffe und Einstellungen');
  L.push('');
  L.push('| Herkunft | Was | Wert |');
  L.push('|---|---|---|');
  for (const e of protocolEntries(project, scene)) L.push(`| ${e.origin} | ${mdEsc(e.what)} | ${mdEsc(e.value)} |`);
  L.push('');
  L.push('„bewusst“ = von der Person gesetzt oder geändert; „automatisch“ = aus Seed und Regelwerk abgeleitet.');
  if (project.lineage.length) {
    L.push('');
    L.push('## Interaktive Auswahl');
    L.push('');
    for (const l of project.lineage) {
      L.push(`- ${l.id}: Eltern ${l.parents.join(' + ')}, Seed ${l.seed}` +
        (Object.keys(l.adopted).length ? `, übernommen ${Object.entries(l.adopted).map(([k, v]) => `${k}←${v}`).join(', ')}` : '') +
        (l.mutated.length ? `, verändert ${l.mutated.map((m) => `${m.key} ${m.from}→${m.to}`).join(', ')}` : '') +
        (l.kept.length ? `, festgehalten: ${l.kept.join('; ')}` : ''));
    }
  }
  if (project.variants.length) {
    L.push('');
    L.push('## Benannte Varianten');
    L.push('');
    for (const v of project.variants) L.push(`- ${mdEsc(v.name)} (Seed ${v.settings.seed})`);
  }
  L.push('');
  L.push('## Quellen');
  L.push('');
  for (const q of SOURCES) L.push(`- ${q}`);
  L.push('');
  L.push('## Notizen');
  L.push('');
  L.push(project.notes.trim() ? project.notes.trim() : '_(keine)_');
  L.push('');
  L.push('## Prüfliste');
  L.push('');
  REVIEW_QUESTIONS.forEach((q, i) => {
    const r = project.review[i] ?? { state: 'offen', comment: '' };
    L.push(`${i + 1}. **${STATE_LABEL[r.state]}** – ${q}${r.comment.trim() ? `\n   Kommentar: ${r.comment.trim()}` : ''}`);
  });
  L.push('');
  L.push('## Rechtlicher Kontext (zum Nachlesen)');
  L.push('');
  for (const l of LEGAL_LINKS) L.push(`- [${l.label}](${l.url})`);
  L.push('');
  return L.join('\n');
}
