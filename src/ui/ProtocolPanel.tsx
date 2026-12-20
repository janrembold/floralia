import type { Scene } from '../engine/scene';
import { LEGAL_LINKS, PROTOCOL_DISCLAIMER, protocolEntries, protocolJson, protocolMarkdown } from '../state/protocol';
import { exportFileName, REVIEW_QUESTIONS, type Project, type ReviewItem, type ReviewState } from '../state/project';
import { download } from './ExportDialog';

const STATES: { id: ReviewState; label: string }[] = [
  { id: 'offen', label: 'offen' },
  { id: 'ueberarbeiten', label: 'überarbeiten' },
  { id: 'geprueft', label: 'geprüft' },
];

/** Lokales Werkprotokoll mit Notizen und Prüfliste. Nie Teil des SVG. */
export function ProtocolPanel(p: { project: Project; scene: Scene | null; onNotes: (t: string) => void; onReview: (r: ReviewItem[]) => void }) {
  const entries = protocolEntries(p.project, p.scene);
  const setItem = (i: number, patch: Partial<ReviewItem>) => {
    const r = p.project.review.map((x, j) => (j === i ? { ...x, ...patch } : x));
    p.onReview(r);
  };
  return (
    <div className="protocol-panel" data-testid="protocol-panel">
      <section className="panel-section">
        <h3>Werkprotokoll (lokal, optional)</h3>
        <p className="hint">{PROTOCOL_DISCLAIMER} Das Protokoll wird nicht in das SVG geschrieben.</p>
        <table className="entries">
          <thead><tr><th>Herkunft</th><th>Was</th><th>Wert</th></tr></thead>
          <tbody>
            {entries.map((e, i) => (
              <tr key={i} className={'origin-' + e.origin}><td>{e.origin}</td><td>{e.what}</td><td>{e.value}</td></tr>
            ))}
          </tbody>
        </table>
        {p.project.lineage.length ? <p className="hint">{p.project.lineage.length} Übernahmen aus der interaktiven Auswahl protokolliert.</p> : null}
        <div className="btn-row">
          <button type="button" onClick={() => download(new Blob([protocolMarkdown(p.project, p.scene)], { type: 'text/markdown;charset=utf-8' }), exportFileName(p.project, 'md', undefined, '_werkprotokoll'))} data-testid="protocol-md">Als Markdown</button>
          <button type="button" onClick={() => download(new Blob([protocolJson(p.project, p.scene)], { type: 'application/json' }), exportFileName(p.project, 'json', undefined, '_werkprotokoll'))} data-testid="protocol-json">Als JSON</button>
        </div>
      </section>
      <section className="panel-section">
        <h3>Notizen zu gestalterischen Entscheidungen</h3>
        <textarea value={p.project.notes} rows={5} onChange={(e) => p.onNotes(e.target.value)} aria-label="Notizen" data-testid="notes"
          placeholder="Freitext: was du bewusst entschieden hast und warum." />
      </section>
      <section className="panel-section">
        <h3>Prüfliste</h3>
        <ol className="review">
          {REVIEW_QUESTIONS.map((q, i) => {
            const r = p.project.review[i] ?? { state: 'offen', comment: '' };
            return (
              <li key={i} className={'review-' + r.state}>
                <p>{q}</p>
                <div className="seg" role="radiogroup" aria-label={`Stand Frage ${i + 1}`}>
                  {STATES.map((s) => (
                    <button key={s.id} type="button" role="radio" aria-checked={r.state === s.id} onClick={() => setItem(i, { state: s.id })} data-testid={`review-${i}-${s.id}`}>{s.label}</button>
                  ))}
                </div>
                <input type="text" value={r.comment} placeholder="Kommentar" aria-label={`Kommentar zu Frage ${i + 1}`} onChange={(e) => setItem(i, { comment: e.target.value })} />
              </li>
            );
          })}
        </ol>
        <p className="hint">Keine automatische Freigabe: Der Stand „geprüft“ ist deine eigene Einschätzung und beeinflusst den Export nicht.</p>
        <h4>Rechtlicher Kontext zum Nachlesen</h4>
        <ul className="links">
          {LEGAL_LINKS.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer noopener">{l.label}</a></li>)}
        </ul>
      </section>
    </div>
  );
}
