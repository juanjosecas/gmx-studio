import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from 'react';
import { chainName, formatRanges, parseIndex, parsePdb, positionRanges, type Atom, type IndexGroup, type Model, type Pdb } from './formats.ts';
import { Viewer } from './Viewer.tsx';
import './structures.css';

const count = (value: number) => value.toLocaleString('es-AR');
const pageSize = 50;

type LoadedPdb = { id: number; name: string; pdb: Pdb };
type LoadedIndex = { id: number; name: string; groups: IndexGroup[] };
type Selection = { kind: 'chain' | 'residue' | 'index'; id: number };

function Page<T>({ items, render }: { items: readonly T[]; render: (items: readonly T[]) => ReactNode }) {
  const [page, setPage] = useState(0);
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  const current = Math.min(page, last);
  const start = current * pageSize;
  return <>
    {render(items.slice(start, start + pageSize))}
    {last > 0 && <div className="structure-pagination">
      <button disabled={current === 0} onClick={() => setPage(current - 1)}>Anterior</button>
      <span>{count(start + 1)}–{count(Math.min(start + pageSize, items.length))} de {count(items.length)}</span>
      <button disabled={current >= last} onClick={() => setPage(current + 1)}>Siguiente</button>
    </div>}
  </>;
}

function previewRanges(positions: Iterable<number>): string {
  const ranges = positionRanges(positions);
  return ranges.length ? formatRanges(ranges.slice(0, 3)) + (ranges.length > 3 ? '…' : '') : '—';
}

function residLabel(res: Model['residues'][number]) {
  return res.name + ' ' + res.number + res.insertion;
}

function AtomTable({ atoms, model }: { atoms: readonly Atom[]; model: Model }) {
  return <Page items={atoms} render={rows => <div className="structure-table"><table>
    <thead><tr><th>Posición</th><th>Serial PDB</th><th>Átomo</th><th>Residuo</th><th>Cadena</th><th>Tipo</th><th>AltLoc</th><th>Ocupación</th></tr></thead>
    <tbody>{rows.map(atom => {
      const residue = model.residues[atom.residue];
      return <tr key={atom.position}>
        <td>{atom.position}</td><td>{atom.serial}</td><td>{atom.name}{atom.element ? ' (' + atom.element + ')' : ''}</td>
        <td>{residLabel(residue)}</td><td>{chainName(model.chains[residue.chain])}</td>
        <td>{atom.record}</td><td>{atom.alternate || '—'}</td><td>{atom.occupancy ?? '—'}</td>
      </tr>;
    })}</tbody>
  </table></div>} />;
}

function IndexPanel({ loaded, model, selected, select, mapped, setMapped }: {
  loaded: LoadedIndex | null;
  model?: Model;
  selected?: number;
  select: (id: number) => void;
  mapped: boolean;
  setMapped: (value: boolean) => void;
}) {
  if (!loaded) return <p className="muted">Cargá un archivo .ndx para ver sus grupos.</p>;
  const group = selected === undefined ? undefined : loaded.groups[selected];
  const outOfRange = model && group?.positions.filter(position => position > model.atoms.length);
  return <>
    <div className="structure-subhead"><h3>{loaded.name}</h3><small>{count(loaded.groups.length)} grupos</small></div>
    {model && <label className="map-index">
      <input type="checkbox" checked={mapped} onChange={event => setMapped(event.target.checked)} />
      Ubicar en el PDB usando el mismo orden de átomos
    </label>}
    {model && <small>Activá el mapeo solo si el NDX corresponde al orden del modelo seleccionado. La cantidad de átomos por sí sola no verifica la correspondencia.</small>}
    <Page items={loaded.groups.map((item, id) => ({ item, id }))} render={rows => <div className="structure-table"><table>
      <thead><tr><th>Grupo</th><th>Átomos únicos</th><th>Duplicados</th><th>Posiciones NDX</th></tr></thead>
      <tbody>{rows.map(({ item, id }) => <tr key={id} className={selected === id ? 'selected-row' : ''}>
        <td><button className="structure-link" aria-pressed={selected === id} onClick={() => select(id)}>{item.name}</button></td>
        <td>{count(item.positions.length)}</td><td>{count(item.duplicates)}</td><td>{previewRanges(item.positions)}</td>
      </tr>)}</tbody>
    </table></div>} />
    {group && <div className="range-summary">
      <h3>{group.name}</h3>
      <p><strong>Posiciones NDX</strong> {formatRanges(positionRanges(group.positions)) || 'Grupo vacío'}</p>
      {outOfRange && outOfRange.length > 0 && <p className="structure-warning"><strong>{count(outOfRange.length)} fuera del modelo</strong> {formatRanges(positionRanges(outOfRange))}</p>}
    </div>}
  </>;
}

function ModelInspector({ model, loadedIndex }: { model: Model; loadedIndex: LoadedIndex | null }) {
  const [view, setView] = useState<'residues' | 'chains' | 'index'>('residues');
  const [chain, setChain] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [heteroOnly, setHeteroOnly] = useState(false);
  const [selection, setSelection] = useState<Selection>();
  const [mapping, setMapping] = useState<{ id: number; enabled: boolean }>();
  const indexId = loadedIndex?.id;
  useEffect(() => {
    if (indexId === undefined) return;
    setView('index');
    setSelection(current => current?.kind === 'index' ? undefined : current);
  }, [indexId]);
  const mapped = mapping?.id === indexId && Boolean(mapping?.enabled);
  const { atoms, chains, residues } = model;
  const matches = useMemo(() => {
    const search = query.trim().toUpperCase();
    return residues.filter(residue => (chain === null || residue.chain === chain)
      && (!heteroOnly || residue.atoms.some(atom => atom.record === 'HETATM'))
      && (residLabel(residue) + ' ' + chainName(chains[residue.chain])).toUpperCase().includes(search));
  }, [chain, chains, residues, query, heteroOnly]);
  const selected = useMemo(() => {
    if (selection?.kind === 'chain') return chains[selection.id]?.atoms;
    if (selection?.kind === 'residue') return residues[selection.id]?.atoms;
    if (selection?.kind === 'index' && mapped) return loadedIndex?.groups[selection.id]?.positions
      .filter(position => position <= atoms.length).map(position => atoms[position - 1]);
  }, [selection, atoms, chains, residues, mapped, loadedIndex]);
  const selectedName = selection?.kind === 'chain' ? chainName(chains[selection.id])
    : selection?.kind === 'residue' ? residLabel(residues[selection.id])
      : selection?.kind === 'index' ? loadedIndex?.groups[selection.id]?.name : undefined;
  const summary = useMemo(() => selected && formatRanges(positionRanges(selected.map(atom => atom.position))), [selected]);
  const serials = useMemo(() => {
    if (!selected?.length) return '';
    const unique = [...new Set(selected.map(atom => atom.serial))];
    return unique.every(serial => /^[1-9]\d*$|^0$/.test(serial))
      ? formatRanges(positionRanges(unique.map(Number).sort((a, b) => a - b)))
      : unique.join(', ');
  }, [selected]);
  const indexSelection = selection?.kind === 'index' ? selection.id : undefined;

  return <>
    <dl className="structure-metrics">
      <div><dt>Átomos (registros)</dt><dd>{count(atoms.length)}</dd></div>
      <div><dt>Cadenas / segmentos</dt><dd>{count(chains.length)}</dd></div>
      <div><dt>Residuos observados</dt><dd>{count(residues.length)}</dd></div>
      <div><dt>HETATM</dt><dd>{count(model.hetero)}</dd></div>
      <div><dt>Registros AltLoc</dt><dd>{count(model.alternate)}</dd></div>
    </dl>
    <p className="structure-note">Las posiciones cuentan ATOM y HETATM en orden de archivo, desde 1 por modelo. El serial PDB puede tener saltos o repetirse. Se conservan los registros AltLoc.</p>
    {model.repeatedSerials > 0 && <p className="structure-warning">{count(model.repeatedSerials)} registros con serial PDB repetido en este modelo.</p>}
    <div className="structure-columns">
      <section className="structure-card" aria-label="Inventario molecular">
        <div className="structure-switch" role="group" aria-label="Inventario">
          <button aria-pressed={view === 'residues'} onClick={() => setView('residues')}>Residuos</button>
          <button aria-pressed={view === 'chains'} onClick={() => setView('chains')}>Cadenas</button>
          <button aria-pressed={view === 'index'} onClick={() => setView('index')}>Índice NDX</button>
        </div>
        {view === 'residues' && <>
          <div className="structure-filters">
            <label>Filtrar cadena<select value={chain ?? ''} onChange={event => setChain(event.target.value === '' ? null : Number(event.target.value))}>
              <option value="">Todas</option>{chains.map(item => <option key={item.id} value={item.id}>{chainName(item)}</option>)}
            </select></label>
            <label>Buscar residuo<input type="search" placeholder="GLY, 42, LIG…" value={query} onChange={event => setQuery(event.target.value)} /></label>
            <label className="hetero-toggle"><input type="checkbox" checked={heteroOnly} onChange={event => setHeteroOnly(event.target.checked)} /> Solo HETATM</label>
          </div>
          <Page key={chain + ':' + query + ':' + heteroOnly} items={matches} render={rows => <div className="structure-table"><table>
            <thead><tr><th>Residuo</th><th>Cadena</th><th>Átomos</th><th>Posiciones</th><th>HETATM</th></tr></thead>
            <tbody>{rows.map(residue => {
              const active = selection?.kind === 'residue' && selection.id === residue.id;
              return <tr key={residue.id} className={active ? 'selected-row' : ''}>
                <td><button className="structure-link" aria-pressed={active} onClick={() => setSelection({ kind: 'residue', id: residue.id })}>{residLabel(residue)}</button></td>
                <td>{chainName(chains[residue.chain])}</td><td>{count(residue.atoms.length)}</td>
                <td>{previewRanges(residue.atoms.map(atom => atom.position))}</td>
                <td>{residue.atoms.filter(atom => atom.record === 'HETATM').length}</td>
              </tr>;
            })}</tbody>
          </table>{!rows.length && <p className="muted">No hay residuos para ese filtro.</p>}</div>} />
        </>}
        {view === 'chains' && <Page items={chains} render={rows => <div className="structure-table"><table>
          <thead><tr><th>Cadena</th><th>Residuos</th><th>Átomos</th><th>Posiciones</th></tr></thead>
          <tbody>{rows.map(item => {
            const active = selection?.kind === 'chain' && selection.id === item.id;
            return <tr key={item.id} className={active ? 'selected-row' : ''}>
              <td><button className="structure-link" aria-pressed={active} onClick={() => {
                setSelection({ kind: 'chain', id: item.id });
                setChain(item.id);
              }}>{chainName(item)}</button></td>
              <td>{count(item.residues.length)}</td><td>{count(item.atoms.length)}</td>
              <td>{previewRanges(item.atoms.map(atom => atom.position))}</td>
            </tr>;
          })}</tbody>
        </table></div>} />}
        {view === 'index' && <IndexPanel key={loadedIndex?.id} loaded={loadedIndex} model={model} selected={indexSelection}
          select={id => setSelection({ kind: 'index', id })} mapped={mapped}
          setMapped={enabled => loadedIndex && setMapping({ id: loadedIndex.id, enabled })} />}
      </section>
      <section className="structure-card" aria-labelledby="viewer-heading">
        <div className="structure-subhead"><h2 id="viewer-heading">Vista molecular</h2>
          {selection && <button onClick={() => setSelection(undefined)}>Quitar selección</button>}
        </div>
        <div className="range-summary viewer-summary">
          <h3>{selectedName || 'Modelo completo'}</h3>
          <p><strong>{count(selected?.length ?? (selection ? 0 : atoms.length))} registros atómicos</strong>{summary && ' · Posiciones ' + summary}</p>
          {serials && <p><strong>Seriales PDB</strong> {serials}</p>}
          {selection?.kind === 'index' && !mapped && <small>Activá el mapeo del índice para resaltar este grupo.</small>}
        </div>
        <Viewer atoms={atoms} selection={selected} />
        {selected?.length ? <AtomTable key={selection?.kind + ':' + selection?.id} atoms={selected} model={model} /> : null}
        {!selection && <details className="structure-atom-details"><summary>Ver átomos del modelo</summary><AtomTable atoms={atoms} model={model} /></details>}
      </section>
    </div>
  </>;
}

export function Inspector({ visible, pdbInput, indexInput }: {
  visible: boolean;
  pdbInput: RefObject<HTMLInputElement | null>;
  indexInput: RefObject<HTMLInputElement | null>;
}) {
  const [structures, setStructures] = useState<LoadedPdb[]>([]);
  const [active, setActive] = useState({ structure: 0, model: 0 });
  const [index, setIndex] = useState<LoadedIndex | null>(null);
  const [standaloneGroup, setStandaloneGroup] = useState<number>();
  const [problems, setProblems] = useState<string[]>([]);
  const ids = useRef(0);
  const structure = structures.find(item => item.id === active.structure);
  const model = structure?.pdb.models[active.model];

  async function loadPdb(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;
    const results = await Promise.all(files.map(async file => {
      try { return { id: ++ids.current, name: file.name, pdb: parsePdb(await file.text()) }; }
      catch (error) { return file.name + ' · ' + (error as Error).message; }
    }));
    const loaded = results.filter((item): item is LoadedPdb => typeof item !== 'string');
    if (loaded.length) {
      setStructures(previous => [...previous, ...loaded]);
      setActive({ structure: loaded[0].id, model: 0 });
    }
    setProblems(results.filter((item): item is string => typeof item === 'string'));
  }

  async function loadIndex(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setIndex({ id: ++ids.current, name: file.name, groups: parseIndex(await file.text()) });
      setStandaloneGroup(undefined);
      setProblems([]);
    } catch (error) {
      setProblems([file.name + ' · ' + (error as Error).message]);
    }
  }

  return <main hidden={!visible} className="structures-workspace">
    <input hidden type="file" ref={pdbInput} accept=".pdb,.ent" multiple onChange={loadPdb} />
    <input hidden type="file" ref={indexInput} accept=".ndx" onChange={loadIndex} />
    <header className="structure-heading">
      <h2>Estructuras e índices</h2>
      <div className="structure-filters">
        {structure && <label>Archivo PDB<select value={active.structure} onChange={event => setActive({ structure: Number(event.target.value), model: 0 })}>
          {structures.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        {structure && structure.pdb.models.length > 1 && <label>Modelo<select value={active.model}
          onChange={event => setActive({ ...active, model: Number(event.target.value) })}>
          {structure.pdb.models.map((item, id) => <option key={id} value={id}>{item.label}</option>)}
        </select></label>}
      </div>
    </header>
    {problems.length > 0 && <ul className="errors" role="alert">{problems.map((message, i) => <li key={i}>{message}</li>)}</ul>}
    {model && structure ? <>
      {structure.pdb.title && <p className="structure-note">{structure.pdb.title}</p>}
      <ModelInspector key={structure.id + ':' + active.model} model={model} loadedIndex={index} />
    </> : <section className="structure-card">
      <p className="muted">Cargá un PDB para inspeccionar sus átomos o un NDX para revisar los grupos por separado.</p>
      {index && <IndexPanel key={index.id} loaded={index} selected={standaloneGroup} select={setStandaloneGroup} mapped={false} setMapped={() => {}} />}
    </section>}
  </main>;
}
