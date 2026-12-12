import { fileArg, type CommandModule } from './types.ts';

export const mdrun = {
  id: 'mdrun',
  title: 'Preparar corrida',
  description: 'Generá el comando de minimización, equilibrado o producción definido por el TPR.',
  fields: [
    { key: 'input', label: 'TPR de entrada', required: true, artifact: 'runInput', extensions: ['tpr'] },
    { key: 'prefix', label: 'Prefijo de archivos de la corrida', required: true, placeholder: 'em, nvt, npt, md…' },
    { key: 'output', label: 'Coordenadas finales', required: true, initial: 'final.gro', extensions: ['gro'] },
    { key: 'trajectory', label: 'Trayectoria comprimida (opcional)', extensions: ['xtc', 'tng'], help: 'En formatos comprimidos, el MDP debe habilitar la escritura de la trayectoria.' },
    { key: 'checkpoint', label: 'Checkpoint de continuación (opcional)', extensions: ['cpt'], help: 'El script verifica que el CPT exista antes de llamar a mdrun.' },
    { key: 'threads', label: 'Hilos OpenMP por rank (opcional)', placeholder: '4' },
    { key: 'nonbonded', label: 'Interacciones no enlazadas', options: [['', 'Automático'], ['cpu', 'CPU'], ['gpu', 'GPU']] },
  ],
  outputs: { output: 'structure', trajectory: 'trajectory' },
  args: v => [
    '-s', fileArg(v.input), '-deffnm', fileArg(v.prefix), '-c', fileArg(v.output),
    ...(v.trajectory ? ['-x', fileArg(v.trajectory)] : []),
    ...(v.checkpoint ? ['-cpi', fileArg(v.checkpoint)] : []),
    ...(v.threads ? ['-ntomp', v.threads] : []),
    ...(v.nonbonded ? ['-nb', v.nonbonded] : []),
  ],
  requiredFiles: v => v.checkpoint ? [v.checkpoint] : [],
  validate: v => {
    const errors = [];
    if (v.threads && (!/^[1-9]\d*$/.test(v.threads) || Number(v.threads) > 2147483647))
      errors.push('Ingresá un número entero positivo de hilos.');
    if (v.prefix.endsWith('/')) errors.push('El prefijo debe terminar en un nombre, no en una barra.');
    return errors;
  },
} satisfies CommandModule;
