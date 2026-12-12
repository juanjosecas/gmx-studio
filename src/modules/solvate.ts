import { fileArg, type CommandModule } from './types.ts';

export const solvate = {
  id: 'solvate',
  title: 'Solvatación',
  description: 'Agregá solvente a una estructura con caja periódica.',
  fields: [
    { key: 'topologyOut', label: 'TOP actualizado (copia)', extensions: ['top'], help: 'Indicá una ruta en la misma carpeta del TOP original para conservar las rutas de los #include. Si queda vacío, -p actualiza el TOP de entrada.' },
    { key: 'input', label: 'Soluto con caja', placeholder: 'boxed.gro', required: true, artifact: 'structure', extensions: ['pdb', 'gro', 'g96', 'brk', 'ent', 'esp', 'tpr'] },
    { key: 'solvent', label: 'Coordenadas del solvente', placeholder: 'spc216.gro', required: true, extensions: ['pdb', 'gro', 'g96', 'brk', 'ent', 'esp', 'tpr'], help: 'Elegí coordenadas compatibles con el solvente definido en la topología.' },
    { key: 'output', label: 'Coordenadas de salida', initial: 'solvated.gro', required: true, extensions: ['gro'] },
    { key: 'topology', label: 'Topología a actualizar (opcional)', placeholder: 'topol.top', artifact: 'topology', extensions: ['top'], help: 'Con -p, GROMACS actualiza el número de moléculas de solvente en este archivo.' },
  ],
  topologyCopy: true,
  outputs: { topologyOut: 'topology', output: 'structure' },
  args: v => [
    '-cp', fileArg(v.input), '-cs', fileArg(v.solvent), '-o', fileArg(v.output),
    ...(v.topology ? ['-p', fileArg(v.topologyOut || v.topology)] : []),
  ],
} satisfies CommandModule;
