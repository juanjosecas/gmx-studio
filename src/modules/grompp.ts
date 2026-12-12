import { fileArg, type CommandModule } from './types.ts';

const coordinates = ['gro', 'g96', 'pdb', 'brk', 'ent', 'esp', 'tpr'];

export const grompp = {
  id: 'grompp',
  title: 'Preparar TPR',
  description: 'Combiná un MDP, coordenadas y topología para preparar una corrida o la inserción de iones.',
  fields: [
    { key: 'mdp', label: 'Parámetros MDP', required: true, extensions: ['mdp'], placeholder: 'ions.mdp, em.mdp, nvt.mdp…' },
    { key: 'input', label: 'Coordenadas de entrada', required: true, artifact: 'structure', extensions: coordinates, placeholder: 'solvated.gro' },
    { key: 'topology', label: 'Topología', required: true, artifact: 'topology', extensions: ['top'], placeholder: 'topol.top' },
    { key: 'index', label: 'Índice (opcional)', extensions: ['ndx'] },
    { key: 'reference', label: 'Referencia para restricciones (opcional)', artifact: 'structure', autoLink: false, extensions: coordinates, help: 'Indicá -r si la topología usa restricciones de posición.' },
    { key: 'state', artifact: 'checkpoint', autoLink: false, label: 'Checkpoint o trayectoria de continuación (opcional)', extensions: ['cpt', 'trr'], help: 'Usa -t para leer el estado. Configurá la continuación también en el MDP.' },
    { key: 'output', label: 'TPR de salida', required: true, initial: 'topol.tpr', extensions: ['tpr'] },
    { key: 'mdout', label: 'MDP procesado de salida', required: true, initial: 'mdout.mdp', extensions: ['mdp'] },
  ],
  outputs: { output: 'runInput', mdout: 'parameters' },
  args: v => [
    '-f', fileArg(v.mdp), '-c', fileArg(v.input), '-p', fileArg(v.topology),
    ...(v.index ? ['-n', fileArg(v.index)] : []),
    ...(v.reference ? ['-r', fileArg(v.reference)] : []),
    ...(v.state ? ['-t', fileArg(v.state)] : []),
    '-o', fileArg(v.output), '-po', fileArg(v.mdout),
  ],
} satisfies CommandModule;
