import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chainName, formatRanges, parseIndex, parsePdb, positionRanges } from '../src/structures/formats.ts';

function atom(serial: string, residue = 'GLY', number = '42', chain = 'A', alternate = ' ', insertion = ' ', kind = 'ATOM') {
  return kind.padEnd(6) + serial.padStart(5) + '  CA ' + alternate + residue.padStart(3) + ' ' + chain +
    number.padStart(4) + insertion + '   ' + '0.500'.padStart(8) + '-3.000'.padStart(8) + '5.000'.padStart(8) + '  0.50 20.00           C';
}

test('PDB separa modelos, segmentos e inserciones y conserva los seriales y alternativos', () => {
  const pdb = parsePdb([
    'TITLE     PRUEBA',
    'MODEL        1', atom('7'), atom('10', 'GLY', '42', 'A', 'A'), atom('20', 'GLY', '42', 'A', 'B'),
    atom('23', 'GLY', '42', 'A', ' ', 'A'), 'TER', atom('A0000', 'LIG', '1', 'A', ' ', ' ', 'HETATM'),
    'ENDMDL', 'MODEL        2', atom('7', 'GLY', '42', ' '), 'ENDMDL', 'END',
  ].join('\r\n'));
  const [first, second] = pdb.models;
  assert.equal(pdb.title, 'PRUEBA');
  assert.deepEqual(first.atoms.map(item => [item.position, item.serial]), [[1, '7'], [2, '10'], [3, '20'], [4, '23'], [5, 'A0000']]);
  assert.equal(first.alternate, 2);
  assert.equal(first.hetero, 1);
  assert.equal(first.residues.length, 3);
  assert.equal(first.residues[1].insertion, 'A');
  assert.equal(first.chains[1].segment, 2);
  assert.equal(second.atoms[0].position, 1);
  assert.equal(chainName(second.chains[0]), 'Sin ID');
  assert.equal(first.atoms[0].y, -3);
  assert.equal(first.atoms[0].occupancy, .50);
});

test('PDB mantiene posiciones únicas incluso con seriales repetidos y separa residuos reciclados', () => {
  const [model] = parsePdb([atom('1', 'HOH', '1'), atom('1', 'HOH', '2'), atom('3', 'HOH', '1')].join('\n')).models;
  assert.equal(model.repeatedSerials, 1);
  assert.equal(model.residues.length, 3);
  assert.deepEqual(model.atoms.map(item => item.residue), [0, 1, 2]);
});

test('PDB informa registros inválidos para evitar numerar átomos de forma ambigua', () => {
  assert.throws(() => parsePdb('HEADER    vacío'), /ATOM o HETATM/);
  assert.throws(() => parsePdb(atom('12').slice(0, 51)), /línea 1/);
  assert.throws(() => parsePdb('MODEL        1\n' + atom('1')), /ENDMDL/);
});

test('NDX admite líneas y comentarios, detecta duplicados y conserva huecos entre los rangos', () => {
  const groups = parseIndex('; cabecera\n[ Soluto ]\n 10 4 3\n 2 10 ; duplicado\n[ vacío ]\n');
  assert.deepEqual(groups, [
    { name: 'Soluto', positions: [2, 3, 4, 10], duplicates: 1 },
    { name: 'vacío', positions: [], duplicates: 0 },
  ]);
  assert.equal(formatRanges(positionRanges(groups[0].positions)), '2–4, 10');
  for (const input of ['10', '[Grupo]\n0', '[Grupo]\n2.5', '[Grupo]\n-1', '[Grupo]\n1e2'])
    assert.throws(() => parseIndex(input), /NDX, línea/);
});
