import { fileArg, type CommandModule } from './types.ts';

const formats = ['xtc', 'trr', 'gro', 'g96', 'pdb', 'tng'];
const decimal = /^-?\d*(?:[.,]\d+)?$/;

export const trjconv = {
  id: 'trjconv',
  title: 'Convertir trayectoria',
  description: 'Convertí, recortá o centrá una trayectoria y configurá el tratamiento de periodicidad.',
  fields: [
    { key: 'input', label: 'Trayectoria de entrada', required: true, artifact: 'trajectory', extensions: formats, placeholder: 'md.xtc' },
    { key: 'reference', label: 'TPR de referencia', required: true, artifact: 'runInput', autoLink: false, extensions: ['tpr'] },
    { key: 'index', label: 'Índice de grupos (opcional)', extensions: ['ndx'] },
    { key: 'output', label: 'Trayectoria de salida', required: true, initial: 'processed.xtc', extensions: formats },
    { key: 'start', label: 'Tiempo inicial (ps)', placeholder: '0' },
    { key: 'end', label: 'Tiempo final (ps)' },
    { key: 'pbc', label: 'Tratamiento de periodicidad', options: [['', 'Conservar'], ['mol', 'Por molécula'], ['nojump', 'Quitar saltos'], ['whole', 'Reconstruir moléculas']] },
    { key: 'outputGroup', label: 'Grupo de salida (opcional)', placeholder: 'System', help: 'Si se omiten los grupos, GROMACS los pide en la terminal.' },
    { key: 'center', label: 'Centrar la trayectoria (-center)', checkbox: true },
    { key: 'centerGroup', label: 'Grupo de centrado', placeholder: 'Protein', visible: v => v.center === 'yes' },
  ],
  outputs: { output: 'trajectory' },
  args: v => [
    '-f', fileArg(v.input), '-s', fileArg(v.reference), '-o', fileArg(v.output),
    ...(v.index ? ['-n', fileArg(v.index)] : []),
    ...(v.start ? ['-b', v.start.replace(',', '.')] : []),
    ...(v.end ? ['-e', v.end.replace(',', '.')] : []),
    ...(v.pbc ? ['-pbc', v.pbc] : []),
    ...(v.center ? ['-center'] : []),
  ],
  stdin: v => !v.outputGroup ? [] : v.center ? [v.centerGroup, v.outputGroup] : [v.outputGroup],
  validate: v => {
    const errors = [];
    const start = Number(v.start.replace(',', '.'));
    const end = Number(v.end.replace(',', '.'));
    if ([v.start, v.end].some(value => value && (!decimal.test(value) || !Number.isFinite(Number(value.replace(',', '.'))))))
      errors.push('Ingresá tiempos válidos en ps.');
    else if (v.start && v.end && end < start) errors.push('El tiempo final debe ser mayor o igual al inicial.');
    if (v.center && Boolean(v.centerGroup) !== Boolean(v.outputGroup))
      errors.push('Completá ambos grupos o dejalos vacíos para seleccionarlos en la terminal.');
    return errors;
  },
} satisfies CommandModule;
