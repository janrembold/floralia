/**
 * Space Colonization (Runions et al. 2007) mit stabilen IDs, danach
 * Zerlegung in Äste, Glättung zu kubischen Bézierkurven und verjüngte
 * Silhouetten.
 *
 * Ablauf je Runde:
 *  1. Jeder Zielpunkt wird dem nächsten zulässigen Knoten im Einflussradius
 *     zugeordnet (Sichtkegel, freie Sichtlinie an der Bahn vorbei). Gleichstand: kleinere Knoten-ID.
 *  2. Je Knoten Mittelwert der normierten Richtungen, gemischt mit bisheriger
 *     Wuchsrichtung, lokalem Richtungsfeld und schwachem korreliertem Rauschen.
 *     Kindknoten werden erst nach Abschluss der Runde angelegt.
 *  3. Zielpunkte im Tötungsradius eines neuen Knotens werden entfernt.
 *  Ende bei Stillstand, erschöpften Zielpunkten oder Budget (Knoten, Runden).
 *  Unerreichbare Zielpunkte bleiben einfach liegen – deterministisch.
 */

import { catmullBezier, Grid, sampleBezier, type V } from './geom';
import type { FreePath } from './path';

export interface Start {
  x: number;
  y: number;
  /** Startrichtung (Einheitsvektor) */
  dx: number;
  dy: number;
  /** relative Stärke 0–1 (Breite am Ansatz) */
  strength: number;
  id: string;
}

export interface Attractor {
  x: number;
  y: number;
}

export interface ColonizeOpts {
  starts: Start[];
  attractors: Attractor[];
  influence: number;
  kill: number;
  step: number;
  /** halber Sichtwinkel in Bogenmaß */
  cone: number;
  maxNodes: number;
  maxRounds: number;
  /** Gewichte der Richtungsmischung */
  wPrev: number;
  wField: number;
  wNoise: number;
  /** Richtungsfeld (Einheitsvektor) am Ort, abhängig von der bisherigen Richtung */
  field: (x: number, y: number, dx: number, dy: number) => V;
  /** korreliertes Rauschen am Ort, Winkel in Bogenmaß */
  noise: (x: number, y: number) => number;
  path: FreePath;
  /** Mindestabstand neuer Strecken zum Kern der Bahn */
  pathPad: number;
  /** zulässige Wuchsfläche für neue Knoten */
  inside: (x: number, y: number) => boolean;
  /** Schritte ohne Zielpunkt, die ein Start geradeaus anläuft */
  runIn: number;
}

export interface Node {
  id: number;
  x: number;
  y: number;
  parent: number;
  dx: number;
  dy: number;
  root: number;
  children: number[];
}

export function colonize(o: ColonizeOpts): Node[] {
  const nodes: Node[] = [];
  const nodeClear: number[] = [];
  const A = o.attractors;
  const alive = A.map(() => true);
  let aliveCount = alive.length;
  // je Zielpunkt der bisher nächste zulässige Knoten (inkrementell gepflegt, da Knoten nur hinzukommen)
  const bestNode = new Int32Array(A.length).fill(-1);
  const bestD = new Float64Array(A.length).fill(Infinity);
  const agrid = new Grid<number>(Math.max(8, o.influence / 2));
  A.forEach((a, i) => agrid.add(a.x, a.y, i));
  const cosCone = Math.cos(o.cone);
  const consider = (n: Node) => {
    agrid.near(n.x, n.y, o.influence, (i) => {
      if (!alive[i]) return;
      const a = A[i];
      const dx = a.x - n.x;
      const dy = a.y - n.y;
      const d = Math.hypot(dx, dy);
      if (d >= o.influence || d === 0 || d >= bestD[i]) return;
      // Sichtkegel um die Wuchsrichtung
      if ((dx * n.dx + dy * n.dy) / d < cosCone) return;
      // freie Sichtlinie: der Weg zum Zielpunkt darf den Kern der Bahn nicht queren
      if (d > nodeClear[n.id] - o.pathPad * 0.5 && !o.path.segmentClear(n.x, n.y, a.x, a.y, o.pathPad * 0.5)) return;
      bestD[i] = d;
      bestNode[i] = n.id;
    });
  };
  const add = (n: Omit<Node, 'id' | 'children'>) => {
    const node: Node = { ...n, id: nodes.length, children: [] };
    nodes.push(node);
    nodeClear.push(o.path.clearance(node.x, node.y));
    if (node.parent >= 0) nodes[node.parent].children.push(node.id);
    return node;
  };
  const kill = (m: Node) => {
    agrid.near(m.x, m.y, o.kill, (i) => {
      if (alive[i] && Math.hypot(A[i].x - m.x, A[i].y - m.y) < o.kill) {
        alive[i] = false;
        aliveCount--;
      }
    });
  };
  o.starts.forEach((s, i) => add({ x: s.x, y: s.y, parent: -1, dx: s.dx, dy: s.dy, root: i }));

  // Anlauf: Starts ohne Zielpunkt in Reichweite wachsen geradeaus
  for (let r = 0; r < o.starts.length; r++) {
    let cur = nodes[r];
    for (let k = 0; k < o.runIn; k++) {
      let any = false;
      agrid.near(cur.x, cur.y, o.influence, (i) => {
        if (alive[i] && Math.hypot(A[i].x - cur.x, A[i].y - cur.y) < o.influence) any = true;
      });
      if (any) break;
      const f = o.field(cur.x, cur.y, cur.dx, cur.dy);
      let dx = cur.dx * 0.7 + f.x * 0.3;
      let dy = cur.dy * 0.7 + f.y * 0.3;
      const L = Math.hypot(dx, dy) || 1;
      dx /= L;
      dy /= L;
      const nx = cur.x + dx * o.step;
      const ny = cur.y + dy * o.step;
      if (!o.path.segmentClear(cur.x, cur.y, nx, ny, o.pathPad)) break;
      cur = add({ x: nx, y: ny, parent: cur.id, dx, dy, root: cur.root });
    }
  }
  for (const n of nodes) consider(n);

  for (let round = 0; round < o.maxRounds && aliveCount > 0 && nodes.length < o.maxNodes; round++) {
    const acc = new Map<number, { x: number; y: number; n: number }>();
    for (let i = 0; i < A.length; i++) {
      if (!alive[i] || bestNode[i] < 0) continue;
      const n = nodes[bestNode[i]];
      const d = bestD[i];
      const e = acc.get(n.id) ?? { x: 0, y: 0, n: 0 };
      e.x += (A[i].x - n.x) / d;
      e.y += (A[i].y - n.y) / d;
      e.n++;
      acc.set(n.id, e);
    }
    if (!acc.size) break;
    const created: Node[] = [];
    const blocked: number[] = [];
    const ids = [...acc.keys()].sort((a, b) => a - b);
    for (const id of ids) {
      if (nodes.length + created.length >= o.maxNodes) break;
      const n = nodes[id];
      const e = acc.get(id)!;
      let ax = e.x / e.n;
      let ay = e.y / e.n;
      const al = Math.hypot(ax, ay);
      if (al < 1e-6) continue;
      ax /= al;
      ay /= al;
      const f = o.field(n.x, n.y, n.dx, n.dy);
      const nz = o.noise(n.x, n.y);
      let dx = ax + n.dx * o.wPrev + f.x * o.wField;
      let dy = ay + n.dy * o.wPrev + f.y * o.wField;
      let L = Math.hypot(dx, dy) || 1;
      dx /= L;
      dy /= L;
      const rot = nz * o.wNoise;
      const c = Math.cos(rot), s = Math.sin(rot);
      [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
      // Doppeltriebe vermeiden: kein zweites Kind in fast gleicher Richtung
      let dup = false;
      for (const ch of n.children) {
        const q = nodes[ch];
        if (q.dx * dx + q.dy * dy > 0.94) dup = true;
      }
      for (const q of created) if (q.parent === id && q.dx * dx + q.dy * dy > 0.94) dup = true;
      if (dup) continue;
      // Hindernis (Bahn oder gesperrte Fläche): entlang der Bahn bzw. seitlich ausweichen
      let nx = n.x + dx * o.step;
      let ny = n.y + dy * o.step;
      if (!o.path.segmentClear(n.x, n.y, nx, ny, o.pathPad) || !o.inside(nx, ny)) {
        const q = o.path.nearest(n.x, n.y);
        const sgn = q.tx * dx + q.ty * dy >= 0 ? 1 : -1;
        const tries: V[] = [];
        if (q.d - q.hw < o.pathPad + o.step * 2) {
          for (const w of [0.6, 0.85, 1]) tries.push({ x: dx * (1 - w) + q.tx * sgn * w, y: dy * (1 - w) + q.ty * sgn * w });
        }
        const turn = (id & 1) === 0 ? 1 : -1;
        for (const a of [0.35, 0.7, 1.05]) {
          for (const sg of [turn, -turn]) {
            const c2 = Math.cos(a * sg), s2 = Math.sin(a * sg);
            tries.push({ x: dx * c2 - dy * s2, y: dx * s2 + dy * c2 });
          }
        }
        let ok = false;
        for (const t of tries) {
          L = Math.hypot(t.x, t.y) || 1;
          const ex = t.x / L, ey = t.y / L;
          const tx = n.x + ex * o.step;
          const ty = n.y + ey * o.step;
          if (o.path.segmentClear(n.x, n.y, tx, ty, o.pathPad) && o.inside(tx, ty)) {
            dx = ex; dy = ey; nx = tx; ny = ty; ok = true;
            break;
          }
        }
        if (!ok) {
          // unerreichbar: die diesem Knoten zugeordneten Zielpunkte werden deterministisch aufgegeben
          blocked.push(id);
          continue;
        }
      }
      created.push({ id: -1, x: nx, y: ny, parent: id, dx, dy, root: n.root, children: [] });
    }
    if (blocked.length) {
      const set = new Set(blocked);
      for (let i = 0; i < A.length; i++) {
        if (alive[i] && set.has(bestNode[i])) {
          alive[i] = false;
          aliveCount--;
        }
      }
    }
    if (!created.length && !blocked.length) break;
    const made = created.map((c) => add({ x: c.x, y: c.y, parent: c.parent, dx: c.dx, dy: c.dy, root: c.root }));
    for (const m of made) kill(m);
    for (const m of made) consider(m);
  }
  return nodes;
}

/* ------------------------------------------------------------------ */
/* Äste                                                                */
/* ------------------------------------------------------------------ */

export interface Branch {
  id: string;
  parent: string | null;
  /** Generation: 0 = Hauptader/Stamm */
  gen: number;
  root: number;
  /** Knoten-IDs der Mittellinie (bei Kindästen beginnt sie am Gabelknoten des Elternasts) */
  nodes: number[];
  /** Blätter der tragenden Teilstruktur am ersten eigenen Knoten */
  load: number;
  /** Aktivierungsschwelle 0–1 (Eltern immer vor Kindern); < 0 = immer aktiv */
  threshold: number;
  children: string[];
}

/**
 * Zerlegt den Knotenbaum in Äste. An einer Gabel setzt der Kindknoten mit der
 * größten tragenden Teilstruktur den Ast fort; die übrigen beginnen neue Äste
 * eine Generation tiefer.
 */
export function extractBranches(nodes: Node[], rootIds: string[]): { branches: Branch[]; leaves: number[]; branchOf: Int32Array } {
  const leaves = new Array<number>(nodes.length).fill(0);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    leaves[i] = n.children.length ? n.children.reduce((s, c) => s + leaves[c], 0) : 1;
  }
  const branchOf = new Int32Array(nodes.length).fill(-1);
  const branches: Branch[] = [];
  const stack: { start: number; parentBranch: number; gen: number; fork: number }[] = [];
  for (let i = 0; i < nodes.length; i++) if (nodes[i].parent < 0) stack.push({ start: i, parentBranch: -1, gen: 0, fork: -1 });
  stack.reverse();
  while (stack.length) {
    const { start, parentBranch, gen, fork } = stack.pop()!;
    const bi = branches.length;
    const root = nodes[start].root;
    const id = parentBranch < 0 ? `${rootIds[root]}` : `${rootIds[root]}-n${start}`;
    const b: Branch = { id, parent: parentBranch < 0 ? null : branches[parentBranch].id, gen, root, nodes: fork >= 0 ? [fork] : [], load: leaves[start], threshold: 0, children: [] };
    branches.push(b);
    if (parentBranch >= 0) branches[parentBranch].children.push(id);
    let cur = start;
    const side: { start: number; fork: number }[] = [];
    for (;;) {
      b.nodes.push(cur);
      branchOf[cur] = bi;
      const ch = nodes[cur].children;
      if (!ch.length) break;
      // Fortsetzung: größte Teilstruktur, bei Gleichstand kleinere ID
      const main = [...ch].sort((a, c) => leaves[c] - leaves[a] || a - c)[0];
      for (const c of ch) if (c !== main) side.push({ start: c, fork: cur });
      cur = main;
    }
    // Seitenäste in umgekehrter Reihenfolge auf den Stapel (stabile Reihenfolge)
    side.sort((a, c) => a.start - c.start);
    for (let k = side.length - 1; k >= 0; k--) stack.push({ start: side[k].start, parentBranch: bi, gen: gen + 1, fork: side[k].fork });
  }
  return { branches, leaves, branchOf };
}

/**
 * Aktivierungsreihenfolge: Prioritätswarteschlange über Äste, deren Eltern
 * bereits aktiviert sind (größere tragende Teilstruktur zuerst, dann Score).
 * So erscheinen Eltern immer vor ihren Kindern.
 */
export function assignThresholds(branches: Branch[], score: (b: Branch) => number, alwaysGen0: boolean): void {
  const byId = new Map(branches.map((b) => [b.id, b]));
  const eligible: Branch[] = branches.filter((b) => b.parent === null);
  let order = 0;
  const total = branches.filter((b) => !(alwaysGen0 && b.gen === 0)).length || 1;
  const key = (b: Branch) => score(b);
  while (eligible.length) {
    let bi = 0;
    for (let i = 1; i < eligible.length; i++) {
      const a = eligible[i], c = eligible[bi];
      if (key(a) > key(c) || (key(a) === key(c) && a.id < c.id)) bi = i;
    }
    const b = eligible.splice(bi, 1)[0];
    if (alwaysGen0 && b.gen === 0) b.threshold = -1;
    else b.threshold = ++order / total;
    for (const c of b.children) eligible.push(byId.get(c)!);
  }
}

/** Aktive Äste bei gegebener Astmenge und Tiefe; erzwungene Äste samt Vorfahren bleiben aktiv. */
export function activeBranches(branches: Branch[], amount: number, depth: number, forced: Set<string>): Set<string> {
  const byId = new Map(branches.map((b) => [b.id, b]));
  const act = new Set<string>();
  for (const b of branches) {
    if (b.gen >= depth) continue;
    if (b.threshold < 0 || b.threshold <= amount + 1e-9) act.add(b.id);
  }
  // Eltern-Konsistenz (bei Tiefenbegrenzung können Kinder nur aktiv sein, wenn Eltern aktiv sind)
  for (const b of branches) if (act.has(b.id) && b.parent && !act.has(b.parent)) act.delete(b.id);
  for (const id of forced) {
    let b = byId.get(id);
    while (b) {
      act.add(b.id);
      b = b.parent ? byId.get(b.parent) : undefined;
    }
  }
  return act;
}

/* ------------------------------------------------------------------ */
/* Glättung und Silhouette                                             */
/* ------------------------------------------------------------------ */

export interface Stroke {
  /** abgetastete Mittellinie */
  pts: V[];
  /** Breite je Punkt */
  widths: number[];
  /** Bézierkette der Mittellinie */
  bezier: number[];
}

/**
 * Glatte Mittellinie: kubische Bézierkurve durch die Knoten. An der Gabel
 * beginnt der Kindast im Gabelknoten mit eigener Richtung (bewusster Knick);
 * innerhalb eines Asts ist die Tangente stetig.
 */
export function smoothBranch(nodes: Node[], b: Branch, width: (nodeId: number) => number, perSeg = 4): Stroke {
  const P = b.nodes.map((i) => ({ x: nodes[i].x, y: nodes[i].y }));
  if (P.length < 2) return { pts: P, widths: P.map(() => width(b.nodes[0])), bezier: P.length ? [P[0].x, P[0].y] : [] };
  const bezier = catmullBezier(P);
  const { pts, seg } = sampleBezier(bezier, perSeg);
  const widths = pts.map((_, k) => {
    const s = seg[k];
    const t = k === 0 ? 0 : (k - s * perSeg) / perSeg;
    const w0 = width(b.nodes[s]);
    const w1 = width(b.nodes[Math.min(s + 1, b.nodes.length - 1)]);
    return w0 + (w1 - w0) * t;
  });
  return { pts, widths, bezier };
}

/**
 * Geschlossene Silhouette einer Linie variabler Breite: beidseitige Normalen
 * (gemittelt an Knickpunkten, mit begrenzter Gehrung), runde Kappen.
 */
export function outline(pts: V[], widths: number[]): number[] {
  const n = pts.length;
  if (n === 0) return [];
  if (n === 1) {
    const r = widths[0] / 2;
    const out: number[] = [];
    for (let k = 0; k < 12; k++) out.push(pts[0].x + Math.cos((k / 12) * 2 * Math.PI) * r, pts[0].y + Math.sin((k / 12) * 2 * Math.PI) * r);
    return out;
  }
  const nx: number[] = [];
  const ny: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const L = Math.hypot(dx, dy) || 1;
    dx /= L;
    dy /= L;
    nx.push(-dy);
    ny.push(dx);
  }
  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = widths[i] / 2;
    left.push(pts[i].x + nx[i] * h, pts[i].y + ny[i] * h);
    right.push(pts[i].x - nx[i] * h, pts[i].y - ny[i] * h);
  }
  const cap = (cx: number, cy: number, ax: number, ay: number, h: number, out: number[]) => {
    // Halbkreis von +Normale nach −Normale über die Außenseite
    const a0 = Math.atan2(ay, ax);
    const steps = Math.max(4, Math.min(12, Math.ceil(h * 2)));
    for (let k = 1; k < steps; k++) {
      const a = a0 - (Math.PI * k) / steps;
      out.push(cx + Math.cos(a) * h, cy + Math.sin(a) * h);
    }
  };
  const out: number[] = [...left];
  cap(pts[n - 1].x, pts[n - 1].y, nx[n - 1], ny[n - 1], widths[n - 1] / 2, out);
  for (let i = n - 1; i >= 0; i--) out.push(right[2 * i], right[2 * i + 1]);
  cap(pts[0].x, pts[0].y, -nx[0], -ny[0], widths[0] / 2, out);
  return out;
}
