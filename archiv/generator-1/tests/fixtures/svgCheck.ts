import { DOMParser } from '@xmldom/xmldom';

export const FORBIDDEN = ['script', 'image', 'foreignObject', 'style', 'filter', 'feGaussianBlur', 'use', 'iframe', 'link', 'a', 'pattern', 'mask'];

export interface SvgReport {
  root: { width: string; height: string; viewBox: string; xmlns: string };
  circles: number;
  ids: string[];
  forbidden: string[];
  badNumbers: string[];
  refs: string[];
  dangling: string[];
  badAttrs: string[];
  layerIds: string[];
}

const NUM_ATTRS = ['cx', 'cy', 'r', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'stroke-width', 'fill-opacity', 'stroke-opacity'];

export function checkSvg(svg: string): SvgReport {
  const errors: string[] = [];
  const doc = new DOMParser({ onError: (level: string, msg: string) => { if (level !== 'warning') errors.push(msg); } } as any).parseFromString(svg, 'image/svg+xml');
  if (errors.length) throw new Error('XML-Fehler: ' + errors.join('; '));
  const root = doc.documentElement!;
  const ids: string[] = [];
  const forbidden: string[] = [];
  const badNumbers: string[] = [];
  const refs: string[] = [];
  const badAttrs: string[] = [];
  let circles = 0;
  const walk = (el: any) => {
    if (el.nodeType !== 1) return;
    const name = el.localName as string;
    if (FORBIDDEN.includes(name)) forbidden.push(name);
    if (name === 'circle') circles++;
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      const v = a.value as string;
      if (a.name === 'id') ids.push(v);
      if (NUM_ATTRS.includes(a.name) && !(name === 'svg' && (a.name === 'width' || a.name === 'height'))) {
        if (!/^-?\d+(\.\d+)?$/.test(v) || !Number.isFinite(+v)) badNumbers.push(`${name}.${a.name}=${v}`);
        if (name === 'circle' && a.name === 'r' && !(+v > 0)) badNumbers.push(`r<=0 ${v}`);
      }
      if (a.name === 'd' && /NaN|Infinity|,/.test(v)) badNumbers.push('d');
      if (/url\(#([^)]+)\)/.test(v)) refs.push(v.match(/url\(#([^)]+)\)/)![1]);
      if (/href/.test(a.name)) badAttrs.push(a.name);
      if (/^(style|class|filter|mix-blend-mode|opacity|vector-effect)$/.test(a.name)) badAttrs.push(`${name}.${a.name}`);
      if (/var\(|data:|https?:/.test(v) && a.name !== 'xmlns' && a.name !== 'xmlns:inkscape') badAttrs.push(`${name}.${a.name}=${v.slice(0, 40)}`);
      if (/non-scaling-stroke/.test(v)) badAttrs.push('non-scaling-stroke');
    }
    for (let c = el.firstChild; c; c = c.nextSibling) walk(c);
  };
  walk(root);
  const idSet = new Set(ids);
  return {
    root: { width: root.getAttribute('width')!, height: root.getAttribute('height')!, viewBox: root.getAttribute('viewBox')!, xmlns: root.namespaceURI! },
    circles, ids, forbidden, badNumbers, refs, dangling: refs.filter((r) => !idSet.has(r)), badAttrs,
    layerIds: Array.from(root.childNodes as any).filter((n: any) => n.nodeType === 1 && n.localName === 'g').map((n: any) => n.getAttribute('id')),
  };
}
