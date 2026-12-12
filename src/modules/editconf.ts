import { fileArg, type CommandModule } from './types.ts';

export const editconf = {
  id: 'editconf',
  title: 'Conversión y caja',
  description: 'Convertí coordenadas a GRO o definí una caja periódica alrededor del soluto.',
  fields: [
    { key: 'input', label: 'Estructura de entrada', placeholder: 'estructuras/proteina.pdb', required: true, artifact: 'structure', extensions: ['pdb', 'gro', 'g96', 'brk', 'ent', 'esp', 'tpr'] },
    { key: 'output', label: 'Coordenadas de salida', initial: 'boxed.gro', required: true, extensions: ['gro'] },
    { key: 'box', label: 'Tipo de caja', options: [
      ['', 'Conservar caja de entrada'], ['cubic', 'Cúbica'], ['dodecahedron', 'Dodecaedro rómbico'],
      ['octahedron', 'Octaedro truncado'], ['triclinic', 'Triclínica'],
    ] },
    { key: 'distance', label: 'Distancia soluto–caja (nm)', placeholder: '1.0', required: true, visible: v => Boolean(v.box) },
  ],
  outputs: { output: 'structure' },
  args: v => [
    '-f', fileArg(v.input), '-o', fileArg(v.output),
    ...(v.box ? ['-bt', v.box, '-d', v.distance.replace(',', '.'), '-c'] : []),
  ],
  validate: v => {
    if (!v.box || !v.distance) return [];
    const distance = Number(v.distance.replace(',', '.'));
    return /^\d*(?:[.,]\d+)?$/.test(v.distance) && Number.isFinite(distance) && distance > 0
      ? [] : ['La distancia debe ser un número positivo en nm.'];
  },
} satisfies CommandModule;
