import type { GroupOverride, Settings } from '../engine/params';
import type { Scene } from '../engine/scene';
import type { SettingsEdit } from './Controls';

/** Eingriffe an einzelnen Kreisgruppen über ihre stabile ID: anheften, skalieren, ausblenden. */
export function GroupPanel(p: {
  s: Settings;
  scene: Scene | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  edit: SettingsEdit;
  showCollisions: boolean;
  onShowCollisions: (v: boolean) => void;
}) {
  const { s } = p;
  const g = p.scene?.groups.find((x) => x.id === p.selected) ?? null;
  const ov: GroupOverride = (p.selected && s.overrides[p.selected]) || {};
  const setOv = (id: string, patch: Partial<GroupOverride>, preview = false) => {
    const next: GroupOverride = { ...(s.overrides[id] ?? {}), ...patch };
    if (next.scale === 1) delete next.scale;
    if (!next.pinned) delete next.pinned;
    if (!next.hidden) delete next.hidden;
    const overrides = { ...s.overrides };
    if (Object.keys(next).length) overrides[id] = next;
    else delete overrides[id];
    const ns = { ...s, overrides };
    if (preview) p.edit.preview(ns);
    else p.edit.commit(ns);
  };
  const limitedGroups = p.scene?.groups.filter((x) => x.limited > 0) ?? [];
  const overlapping = p.scene?.groups.filter((x) => x.overlaps.length > 0) ?? [];

  return (
    <div className="group-panel" data-testid="group-panel">
      <section className="panel-section">
        <h3>Kreisgruppe</h3>
        <p className="hint">Eine Gruppe in der Vorschau anklicken. Eingriffe hängen an der stabilen ID und bleiben bei Palettenwechsel erhalten.</p>
        {g && p.selected ? (
          <div className="group-detail" data-testid="group-detail">
            <p><strong>{g.id}</strong> · Radius {g.r.toFixed(1)} E{g.limited ? ` · ${g.limited} Kreise am Freiraum begrenzt` : ''}</p>
            <div className="toggle-row">
              <label><input type="checkbox" checked={!!ov.pinned} onChange={(e) => setOv(g.id, { pinned: e.target.checked })} data-testid="group-pin" /> Anheften (bleibt bei weniger Blütenmenge)</label>
            </div>
            <label className="field"><span>Größe dieser Gruppe: {Math.round((ov.scale ?? 1) * 100)} %</span>
              <input type="range" min={0.5} max={2} step={0.05} value={ov.scale ?? 1} data-testid="group-scale"
                onChange={(e) => setOv(g.id, { scale: +e.target.value }, true)} onPointerUp={() => p.edit.commit()} onKeyUp={() => p.edit.commit()} />
            </label>
            <div className="btn-row">
              <button type="button" onClick={() => { setOv(g.id, { hidden: true }); p.onSelect(null); }} data-testid="group-hide">Ausblenden</button>
              <button type="button" onClick={() => setOv(g.id, { pinned: false, scale: 1, hidden: false })} disabled={!s.overrides[g.id]}>Eingriffe zurücksetzen</button>
            </div>
            {g.overlaps.length ? (
              <p className="notice" role="status">Überschneidet sich mit {g.overlaps.map((id, i) => (
                <span key={id}>{i ? ', ' : ''}<button type="button" className="link-btn inline" onClick={() => p.onSelect(id)}>{id}</button></span>
              ))}.</p>
            ) : null}
          </div>
        ) : p.selected ? <p className="hint">Gruppe {p.selected} ist derzeit nicht aktiv.</p> : null}
      </section>

      <section className="panel-section">
        <h3>Kollisionen</h3>
        <label><input type="checkbox" checked={p.showCollisions} onChange={(e) => p.onShowCollisions(e.target.checked)} data-testid="show-collisions" /> In der Vorschau markieren</label>
        <p className="hint">
          {limitedGroups.length} Gruppen mit Kreisen, die am geschützten Freiraum begrenzt wurden (rot), {overlapping.length} Gruppen mit Überschneidungen nach Skalierung (gelb).
          Hilfsmarken werden nie exportiert.
        </p>
      </section>

      <section className="panel-section">
        <h3>Alle Eingriffe ({Object.keys(s.overrides).length})</h3>
        {Object.keys(s.overrides).length ? (
          <ul className="override-list">
            {Object.entries(s.overrides).map(([id, o]) => (
              <li key={id}>
                <button type="button" className="link-btn inline" onClick={() => p.onSelect(id)}>{id}</button>
                {' '}{[o.pinned ? 'angeheftet' : '', o.hidden ? 'ausgeblendet' : '', o.scale !== undefined ? `${Math.round(o.scale * 100)} %` : ''].filter(Boolean).join(', ')}
                {' '}<button type="button" className="icon-btn small" aria-label={`Eingriffe an ${id} entfernen`} onClick={() => setOv(id, { pinned: false, scale: 1, hidden: false })}>✕</button>
              </li>
            ))}
          </ul>
        ) : <p className="hint">Keine.</p>}
      </section>
    </div>
  );
}
