import { fileArg, type CommandModule } from './types.ts';

export const convertTpr = {
  id: 'convert-tpr',
  title: 'Extender TPR',
  description: 'Extendé el tiempo total del TPR. Para reanudar la corrida usá el checkpoint con mdrun.',
  fields: [
    { key: 'input', label: 'TPR original', required: true, extensions: ['tpr'], artifact: 'runInput' },
    { key: 'duration', label: 'Tiempo adicional (ps)', required: true, placeholder: '10000' },
    { key: 'output', label: 'TPR extendido', required: true, initial: 'extended.tpr', extensions: ['tpr'] },
  ],
  outputs: { output: 'runInput' },
  args: v => ['-s', fileArg(v.input), '-extend', v.duration.replace(',', '.'), '-o', fileArg(v.output)],
  validate: v => {
    const value = Number(v.duration.replace(',', '.'));
    return !v.duration || (/^\d*(?:[.,]\d+)?$/.test(v.duration) && Number.isFinite(value) && value > 0)
      ? [] : ['Ingresá un tiempo adicional positivo en ps.'];
  },
} satisfies CommandModule;
