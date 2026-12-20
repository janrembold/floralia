import type { DrawCmd, Scene } from '../engine/scene';
import { inDocument, minStrokeUnits, polygonCorrection, type OutputOptions } from './output';

/**
 * Eigener SVG-Serializer: wohlgeformtes, eigenständiges UTF-8-SVG mit
 * Papierfläche, geordneten Ebenen mit stabilen IDs, echten circle-Elementen,
 * path/line für Äste und expliziten Präsentationsattributen. Keine Skripte,
 * Bilder, Filter, CSS, Fonts oder externen Referenzen. Kein Zeitstempel.
 */

export interface SvgMeta {
  title: string;
  description: string;
  /** optionales Projekt-JSON (wird XML-escaped in <metadata> gelegt) */
  project?: string;
}

export interface SvgResult {
  svg: string;
  circles: number;
  paths: number;
  lines: number;
  curves: number;
  culled: number;
}

/** Locale-unabhängige Zahl mit bis zu vier Nachkommastellen. */
export function fmt(v: number): string {
  if (!Number.isFinite(v)) throw new Error('Nicht-endliche Zahl im SVG');
  let s = v.toFixed(4);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s;
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // In XML 1.0 unzulässige Steuerzeichen entfernen
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

const op = (v: number) => fmt(Math.min(1, Math.max(0, v)));

function circleEl(c: Extract<DrawCmd, { kind: 'circle' }>, minUnits: number): string {
  let a = `<circle id="${c.id}" cx="${fmt(c.cx)}" cy="${fmt(c.cy)}" r="${fmt(c.r)}"`;
  a += c.fill ? ` fill="${c.fill}" fill-opacity="${op(c.fillOpacity)}"` : ' fill="none"';
  if (c.stroke && c.strokeWidth > 0) {
    const sw = Math.max(c.strokeWidth, minUnits);
    a += ` stroke="${c.stroke}" stroke-opacity="${op(c.strokeOpacity)}" stroke-width="${fmt(sw)}" stroke-linecap="round" stroke-linejoin="round"`;
  } else a += ' stroke="none"';
  return a + '/>';
}

function lineEl(c: Extract<DrawCmd, { kind: 'line' }>, minUnits: number): string {
  const sw = Math.max(c.strokeWidth, minUnits);
  return `<line id="${c.id}" x1="${fmt(c.x1)}" y1="${fmt(c.y1)}" x2="${fmt(c.x2)}" y2="${fmt(c.y2)}" fill="none" stroke="${c.stroke}" stroke-opacity="${op(c.strokeOpacity)}" stroke-width="${fmt(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function curveEl(c: Extract<DrawCmd, { kind: 'curve' }>, minUnits: number): string {
  const p = c.points;
  let d = `M${fmt(p[0])} ${fmt(p[1])}`;
  for (let i = 2; i + 5 < p.length + 0; i += 6) d += `C${fmt(p[i])} ${fmt(p[i + 1])} ${fmt(p[i + 2])} ${fmt(p[i + 3])} ${fmt(p[i + 4])} ${fmt(p[i + 5])}`;
  const sw = Math.max(c.strokeWidth, minUnits);
  return `<path id="${c.id}" d="${d}" fill="none" stroke="${c.stroke}" stroke-opacity="${op(c.strokeOpacity)}" stroke-width="${fmt(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function pathEl(c: Extract<DrawCmd, { kind: 'polygon' }>, minUnits: number): string {
  const p = c.points;
  let d = `M${fmt(p[0])} ${fmt(p[1])}`;
  for (let i = 2; i < p.length; i += 2) d += `L${fmt(p[i])} ${fmt(p[i + 1])}`;
  d += 'Z';
  const extra = polygonCorrection(c.minWidth, minUnits);
  const stroke = extra > 0
    ? ` stroke="${c.fill}" stroke-opacity="${op(c.fillOpacity)}" stroke-width="${fmt(extra)}" stroke-linecap="round" stroke-linejoin="round"`
    : ' stroke="none"';
  return `<path id="${c.id}" d="${d}" fill="${c.fill}" fill-opacity="${op(c.fillOpacity)}" fill-rule="nonzero"${stroke}/>`;
}

export function sceneToSvg(scene: Scene, opts: OutputOptions, meta: SvgMeta): SvgResult {
  const L = opts.layout;
  const vb = L.viewBox;
  const t = scene.transform;
  const minUnits = minStrokeUnits(scene, opts);
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" version="1.1" ` +
      `width="${fmt(L.docWidthMm)}mm" height="${fmt(L.docHeightMm)}mm" viewBox="${fmt(vb.x)} ${fmt(vb.y)} ${fmt(vb.width)} ${fmt(vb.height)}">`,
  );
  out.push(`<title>${escapeXml(meta.title)}</title>`);
  out.push(`<desc>${escapeXml(meta.description)}</desc>`);
  if (meta.project) out.push(`<metadata id="floralia-projekt">${escapeXml(meta.project)}</metadata>`);
  if (L.clipToArtwork) {
    out.push(`<defs><clipPath id="floralia-motivflaeche" clipPathUnits="userSpaceOnUse"><rect x="0" y="0" width="${fmt(scene.viewport.width)}" height="${fmt(scene.viewport.height)}"/></clipPath></defs>`);
  }
  if (!opts.transparent) {
    out.push(`<g id="ebene-papier" inkscape:groupmode="layer" inkscape:label="Papier">`);
    out.push(`<rect id="papierflaeche" x="${fmt(vb.x)}" y="${fmt(vb.y)}" width="${fmt(vb.width)}" height="${fmt(vb.height)}" fill="${scene.paper}" fill-opacity="1" stroke="none"/>`);
    out.push('</g>');
  }
  const matrix = `matrix(${fmt(t.scale)} 0 0 ${fmt(t.scale)} ${fmt(t.tx)} ${fmt(t.ty)})`;
  let circles = 0, paths = 0, lines = 0, curves = 0, culled = 0;
  for (const layer of scene.layers) {
    const cmds = scene.commands.filter((c) => c.layer === layer.id);
    const label = `${layer.group === 'background' ? 'Hintergrund' : 'Hauptmotiv'} · ${layer.label}`;
    out.push(`<g id="ebene-${layer.id}" inkscape:groupmode="layer" inkscape:label="${escapeXml(label)}"${L.clipToArtwork ? ' clip-path="url(#floralia-motivflaeche)"' : ''}>`);
    out.push(`<g id="motiv-${layer.id}" transform="${matrix}">`);
    // Aufeinanderfolgende Kreise desselben Elternobjekts werden gruppiert – die Malreihenfolge bleibt unverändert
    let openParent: string | null = null;
    for (const c of cmds) {
      if (!inDocument(scene, c, L)) {
        culled++;
        continue;
      }
      const parent = c.kind === 'circle' ? c.parent ?? null : null;
      if (parent !== openParent) {
        if (openParent) out.push('</g>');
        if (parent) out.push(`<g id="${parent}">`);
        openParent = parent;
      }
      if (c.kind === 'circle') {
        out.push(circleEl(c, minUnits));
        circles++;
      } else if (c.kind === 'line') {
        out.push(lineEl(c, minUnits));
        lines++;
      } else if (c.kind === 'curve') {
        out.push(curveEl(c, minUnits));
        curves++;
      } else {
        out.push(pathEl(c, minUnits));
        paths++;
      }
    }
    if (openParent) out.push('</g>');
    out.push('</g></g>');
  }
  out.push('</svg>');
  return { svg: out.join('\n') + '\n', circles, paths, lines, curves, culled };
}

