export type Atom = {
  position: number;
  residue: number;
  serial: string;
  name: string;
  element: string;
  record: 'ATOM' | 'HETATM';
  alternate: string;
  occupancy: number | null;
  x: number;
  y: number;
  z: number;
};

export type Residue = {
  id: number;
  name: string;
  number: string;
  insertion: string;
  chain: number;
  atoms: Atom[];
};

export type Chain = { id: number; name: string; segment: number; residues: Residue[]; atoms: Atom[] };

export type Model = {
  label: string;
  chains: Chain[];
  residues: Residue[];
  atoms: Atom[];
  hetero: number;
  alternate: number;
  repeatedSerials: number;
};

export type Pdb = { title: string; models: Model[] };
export type IndexGroup = { name: string; positions: number[]; duplicates: number };
export type Range = readonly [number, number];

export const chainName = (chain: Chain) => (chain.name || 'Sin ID') + (chain.segment > 1 ? ' · segmento ' + chain.segment : '');

export function parsePdb(text: string): Pdb {
  text = text.replace(/^\uFEFF/, '');
  const explicitModels = /^MODEL(?: |\r?$)/m.test(text);
  const models: Model[] = [];
  const title: string[] = [];
  let model: Model | undefined;
  let chain: Chain | undefined;
  let site: string | undefined;
  const segments = new Map<string, number>();
  const residues = new Map<string, Residue>();
  const serials = new Set<string>();

  function start(label: string): Model {
    const next: Model = { label, chains: [], residues: [], atoms: [], hetero: 0, alternate: 0, repeatedSerials: 0 };
    models.push(next);
    chain = undefined;
    site = undefined;
    segments.clear();
    residues.clear();
    serials.clear();
    return next;
  }

  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const record = line.slice(0, 6).trim();
    if (record === 'TITLE') title.push(line.slice(10).trim());
    if (record === 'MODEL') {
      if (model) throw new Error('PDB, línea ' + (index + 1) + ': falta ENDMDL antes de MODEL.');
      model = start(line.slice(10, 14).trim() || String(models.length + 1));
    } else if (record === 'ENDMDL') {
      if (!model || !explicitModels) throw new Error('PDB, línea ' + (index + 1) + ': ENDMDL sin MODEL.');
      model = undefined;
    } else if (record === 'TER') {
      chain = undefined;
    } else if (record === 'ATOM' || record === 'HETATM') {
      if (!model) {
        if (explicitModels) throw new Error('PDB, línea ' + (index + 1) + ': registro atómico fuera de MODEL.');
        model = start('1');
      }
      const serial = line.slice(6, 11).trim();
      const name = line.slice(12, 16).trim();
      const residueName = line.slice(17, 20).trim();
      const number = line.slice(22, 26).trim();
      const coordinates = [line.slice(30, 38), line.slice(38, 46), line.slice(46, 54)];
      const [x, y, z] = coordinates.map(Number);
      if (line.length < 54 || !serial || !name || !residueName || !number || coordinates.some(value => !value.trim()) || ![x, y, z].every(Number.isFinite)) {
        throw new Error('PDB, línea ' + (index + 1) + ': registro ' + record + ' incompleto o mal alineado.');
      }

      const chainId = line.slice(21, 22).trim();
      if (!chain || chain.name !== chainId) {
        const segment = (segments.get(chainId) ?? 0) + 1;
        segments.set(chainId, segment);
        chain = { id: model.chains.length, name: chainId, segment, residues: [], atoms: [] };
        model.chains.push(chain);
        site = undefined;
      }
      const insertion = line.slice(26, 27).trim();
      const residueSite = number + ':' + insertion;
      if (site !== residueSite) {
        residues.clear();
        site = residueSite;
      }
      const key = residueName;
      let residue = residues.get(key);
      if (!residue) {
        residue = { id: model.residues.length, name: residueName, number, insertion, chain: chain.id, atoms: [] };
        residues.set(key, residue);
        chain.residues.push(residue);
        model.residues.push(residue);
      }

      const alternate = line.slice(16, 17).trim();
      const occupancyText = line.slice(54, 60).trim();
      const occupancy = Number(occupancyText);
      const atom: Atom = {
        position: model.atoms.length + 1, residue: residue.id, serial, name, alternate, record, x, y, z,
        element: line.slice(76, 78).trim(),
        occupancy: occupancyText && Number.isFinite(occupancy) ? occupancy : null,
      };
      model.atoms.push(atom);
      chain.atoms.push(atom);
      residue.atoms.push(atom);
      if (record === 'HETATM') model.hetero++;
      if (alternate) model.alternate++;
      if (serials.has(serial)) model.repeatedSerials++;
      serials.add(serial);
    }
  }

  if (explicitModels && model) throw new Error('PDB incompleto: falta el ENDMDL final.');
  if (!models.length || models.some(item => !item.atoms.length)) throw new Error('No se encontraron registros ATOM o HETATM en todos los modelos.');
  return { title: title.filter(Boolean).join(' '), models };
}

export function parseIndex(text: string): IndexGroup[] {
  const groups: IndexGroup[] = [];
  let current: { name: string; positions: Set<number>; duplicates: number } | undefined;
  function finish() {
    if (current) groups.push({ ...current, positions: [...current.positions].sort((a, b) => a - b) });
  }

  for (const [index, row] of text.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
    const line = row.split(';', 1)[0].trim();
    if (!line) continue;
    const header = /^\[([^\[\]]+)\]$/.exec(line);
    if (header?.[1].trim()) {
      finish();
      current = { name: header[1].trim(), positions: new Set(), duplicates: 0 };
      continue;
    }
    if (!current) throw new Error('NDX, línea ' + (index + 1) + ': se esperaba un encabezado [ grupo ].');
    for (const token of line.split(/\s+/)) {
      const value = Number(token);
      if (!/^\d+$/.test(token) || !Number.isSafeInteger(value) || value < 1)
        throw new Error('NDX, línea ' + (index + 1) + ': número de átomo inválido (' + token + ').');
      if (current.positions.has(value)) current.duplicates++;
      current.positions.add(value);
    }
  }
  finish();
  if (!groups.length) throw new Error('El archivo NDX no contiene grupos.');
  return groups;
}

export function positionRanges(sortedPositions: Iterable<number>): Range[] {
  const ranges: [number, number][] = [];
  for (const position of sortedPositions) {
    const previous = ranges.at(-1);
    if (previous && position === previous[1] + 1) previous[1] = position;
    else ranges.push([position, position]);
  }
  return ranges;
}

export function formatRanges(ranges: readonly Range[]): string {
  return ranges.map(([first, last]) => first === last ? String(first) : first + '–' + last).join(', ');
}
