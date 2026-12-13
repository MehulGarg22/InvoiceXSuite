export function RegisterSelection({kind, rows, selecting, selected, changeMode, changeSelection}: {
  kind: 'petitions' | 'recoveries'; rows: readonly {id: string}[]; selecting: boolean; selected: ReadonlySet<string>;
  changeMode: (value: boolean) => void; changeSelection: (value: Set<string>) => void;
}) {
  const count = rows.filter(row => selected.has(row.id)).length;
  return <div className="actions register-selection">
    <label className="check selection-target"><input type="checkbox" checked={selecting} onChange={e => {changeMode(e.target.checked); changeSelection(new Set());}}/>Select {kind} for PDF</label>
    {selecting && <><button type="button" disabled={!rows.length} onClick={() => changeSelection(new Set(rows.map(row => row.id)))}>Select displayed</button><button type="button" disabled={!selected.size} onClick={() => changeSelection(new Set())}>Clear selection</button><span role="status">{count} displayed {kind} selected</span></>}
  </div>;
}
