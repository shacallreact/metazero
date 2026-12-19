import React, { useEffect, useState } from 'react';
import type { Entry } from '../lib/types';
import type { MetaRow } from '../lib/meta';
import { IconX } from './Icons';

interface Props {
  entry: Entry | null;
  onClose: () => void;
}

function Rows({ rows }: { rows: MetaRow[] }) {
  const groups: string[] = [];
  for (const r of rows) if (!groups.includes(r.group)) groups.push(r.group);
  return (
    <table className="meta-table">
      <thead>
        <tr>
          <th>Bloco</th>
          <th>Campo</th>
          <th>Valor</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) =>
          rows
            .filter((r) => r.group === g)
            .map((r, i) => (
              <tr key={g + i}>
                <td className="g">{i === 0 ? g : ''}</td>
                <td className="k">{r.key}</td>
                <td className="v">{r.value}</td>
              </tr>
            )),
        )}
      </tbody>
    </table>
  );
}

export default function MetaModal({ entry, onClose }: Props) {
  const [tab, setTab] = useState<'before' | 'after'>('before');

  useEffect(() => {
    if (entry) setTab('before');
  }, [entry?.id]);

  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entry, onClose]);

  if (!entry) return null;

  const before = entry.meta || [];
  const after = entry.metaAfter || [];
  const hasAfter = entry.status === 'done';
  const rows = tab === 'after' ? after : before;

  const sensitive = before.filter((r) => {
    const g = r.group.toUpperCase();
    return g === 'GPS' || g === 'XMP' || g === 'IPTC' || /gps|latitude|longitude|serial|owner|author/i.test(r.key);
  }).length;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>Metadados · {entry.file.name}</h3>
          <button className="btn sm ghost x" onClick={onClose} aria-label="Fechar">
            <IconX />
          </button>
        </div>

        {hasAfter && (
          <div style={{ display: 'flex', gap: 6, padding: '10px 18px 0' }}>
            <button className={`btn sm${tab === 'before' ? ' primary' : ' ghost'}`} onClick={() => setTab('before')}>
              Original ({before.length})
            </button>
            <button className={`btn sm${tab === 'after' ? ' primary' : ' ghost'}`} onClick={() => setTab('after')}>
              Depois da limpeza ({after.length})
            </button>
          </div>
        )}

        <div className="modal-body">
          {entry.metaLoading ? (
            <div className="empty-note">
              <span className="spin" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: 8 }} />
              Lendo metadados…
            </div>
          ) : rows.length === 0 ? (
            <div className="empty-note">
              {tab === 'after'
                ? 'Nenhum metadado legível restou no arquivo limpo.'
                : 'Nenhum metadado legível encontrado neste arquivo.'}
            </div>
          ) : (
            <Rows rows={rows} />
          )}
        </div>

        <div className="modal-foot">
          <span style={{ marginRight: 'auto', color: 'var(--muted-2)', fontSize: 12 }}>
            {tab === 'before' && sensitive > 0
              ? `${sensitive} campo(s) sensível(is) detectado(s) · `
              : ''}
            {rows.length} campo(s) lido(s) localmente · nada foi enviado
          </span>
          <button className="btn primary" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
