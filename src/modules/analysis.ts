import { fileArg, type CommandModule, type Field, type Values } from './types.ts';

const timeFields: readonly Field[] = [
  { key: 'start', label: 'Tiempo inicial (ps)' },
  { key: 'end', label: 'Tiempo final (ps)' },
];

function timeArgs(v: Values): string[] {
  return [
    ...(v.start ? ['-b', v.start.replace(',', '.')] : []),
    ...(v.end ? ['-e', v.end.replace(',', '.')] : []),
  ];
}

function validateTime(v: Values): string[] {
  const [start, end] = [v.start, v.end].map(value => Number(value.replace(',', '.')));
  if ([v.start, v.end].some(value => value && !/^-?\d*(?:[.,]\d+)?$/.test(value)) || !Number.isFinite(start) || !Number.isFinite(end))
    return ['Ingresá tiempos válidos en ps.'];
  return v.start && v.end && end < start ? ['El tiempo final debe ser mayor o igual al inicial.'] : [];
}

const trajectoryFields: readonly Field[] = [
  { key: 'input', label: 'Trayectoria', required: true, artifact: 'trajectory', extensions: ['xtc', 'trr', 'tng', 'gro', 'g96', 'pdb'] },
  { key: 'reference', label: 'TPR compatible con la trayectoria', required: true, artifact: 'runInput', autoLink: false, extensions: ['tpr'], help: 'Usá una referencia con los mismos átomos y en el mismo orden que la trayectoria.' },
  { key: 'index', label: 'Índice de grupos (opcional)', extensions: ['ndx'] },
];

function trajectoryArgs(v: Values): string[] {
  return ['-f', fileArg(v.input), '-s', fileArg(v.reference), '-o', fileArg(v.output),
    ...(v.index ? ['-n', fileArg(v.index)] : []), ...timeArgs(v)];
}

export const rms = {
  id: 'rms',
  title: 'RMSD',
  description: 'Calculá el RMSD contra una referencia con grupos independientes de ajuste y cálculo.',
  fields: [
    ...trajectoryFields,
    { key: 'fit', label: 'Grupo de ajuste (opcional)' },
    { key: 'group', label: 'Grupo de cálculo (opcional)', help: 'Completá ambos grupos o elegilos en la terminal.' },
    ...timeFields,
    { key: 'output', label: 'RMSD de salida', required: true, initial: 'rmsd.xvg', extensions: ['xvg'] },
  ],
  outputs: { output: 'plot' },
  args: trajectoryArgs,
  stdin: v => v.fit && v.group ? [v.fit, v.group] : [],
  validate: v => [...validateTime(v), ...(Boolean(v.fit) !== Boolean(v.group) ? ['Completá ambos grupos o dejalos vacíos.'] : [])],
} satisfies CommandModule;

export const rmsf = {
  id: 'rmsf',
  title: 'RMSF',
  description: 'Calculá las fluctuaciones de la trayectoria por átomo o por residuo.',
  fields: [
    ...trajectoryFields,
    { key: 'group', label: 'Grupo de cálculo (opcional)' },
    { key: 'residue', label: 'Promediar por residuo', checkbox: true },
    ...timeFields,
    { key: 'output', label: 'RMSF de salida', required: true, initial: 'rmsf.xvg', extensions: ['xvg'] },
  ],
  outputs: { output: 'plot' },
  args: v => [...trajectoryArgs(v), ...(v.residue ? ['-res'] : [])],
  stdin: v => v.group ? [v.group] : [],
  validate: validateTime,
} satisfies CommandModule;

export const energy = {
  id: 'energy',
  title: 'Series de energía',
  description: 'Extraé observables del EDR y exportalos como XVG.',
  fields: [
    { key: 'input', label: 'Archivo de energías', artifact: 'energy', required: true, extensions: ['edr'] },
    { key: 'terms', label: 'Términos (opcional, separados por comas)', placeholder: 'Potential, Temperature', help: 'Ingresá los nombres o números del menú. Si queda vacío, elegilos en la terminal.' },
    ...timeFields,
    { key: 'output', label: 'Series de salida', required: true, initial: 'energy.xvg', extensions: ['xvg'] },
  ],
  outputs: { output: 'plot' },
  args: v => ['-f', fileArg(v.input), '-o', fileArg(v.output), ...timeArgs(v)],
  stdin: v => v.terms ? [...v.terms.split(',').map(term => term.trim()), '0'] : [],
  validate: v => [...validateTime(v), ...(v.terms && v.terms.split(',').some(term => !term.trim() || term.trim() === '0')
    ? ['Indicá términos separados por comas y dejá 0 para el cierre automático.'] : [])],
} satisfies CommandModule;
