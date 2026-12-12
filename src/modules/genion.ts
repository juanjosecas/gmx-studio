import { fileArg, type CommandModule } from './types.ts';

export const genion = {
  id: 'genion',
  title: 'Agregar iones',
  description: 'Reemplazá moléculas de solvente por iones monoatómicos y actualizá el TOP.',
  fields: [
    { key: 'topologyOut', label: 'TOP actualizado (copia)', extensions: ['top'], help: 'Indicá una ruta en la misma carpeta del TOP original para conservar las rutas de los #include. Si queda vacío, -p actualiza el TOP de entrada.' },
    { key: 'input', label: 'TPR del sistema solvatado', required: true, artifact: 'runInput', extensions: ['tpr'] },
    { key: 'topology', label: 'Topología a actualizar', required: true, artifact: 'topology', extensions: ['top'] },
    { key: 'index', label: 'Índice de grupos (opcional)', extensions: ['ndx'] },
    { key: 'solventGroup', label: 'Grupo de solvente (opcional)', placeholder: 'SOL', help: 'Ingresá el nombre exacto o número. Si queda vacío, GROMACS pedirá el grupo en la terminal.' },
    { key: 'positive', label: 'Ion positivo', required: true, placeholder: 'NA' },
    { key: 'negative', label: 'Ion negativo', required: true, placeholder: 'CL' },
    { key: 'salt', label: 'Concentración de sal (mol/L, opcional)', placeholder: '0.15', help: 'Esta opción agrega sal según el volumen del TPR y no descuenta iones ya presentes.' },
    { key: 'neutral', label: 'Neutralizar la carga neta (-neutral)', checkbox: true },
    { key: 'output', label: 'Coordenadas de salida', required: true, initial: 'ionized.gro', extensions: ['gro'] },
  ],
  topologyCopy: true,
  outputs: { topologyOut: 'topology', output: 'structure' },
  args: v => [
    '-s', fileArg(v.input), '-p', fileArg(v.topologyOut || v.topology), '-o', fileArg(v.output),
    '-pname', v.positive, '-nname', v.negative,
    ...(v.index ? ['-n', fileArg(v.index)] : []),
    ...(v.salt ? ['-conc', v.salt.replace(',', '.')] : []),
    ...(v.neutral ? ['-neutral'] : []),
  ],
  stdin: v => v.solventGroup ? [v.solventGroup] : [],
  validate: v => {
    const errors = [];
    const salt = Number(v.salt.replace(',', '.'));
    if (v.salt && (!/^\d*(?:[.,]\d+)?$/.test(v.salt) || !Number.isFinite(salt) || salt < 0))
      errors.push('Ingresá una concentración de sal válida en mol/L.');
    else if (!v.neutral && !(salt > 0)) errors.push('Activá la neutralización o indicá una concentración de sal mayor que cero.');
    if ([v.positive, v.negative].some(value => value && !/^[A-Z][A-Z0-9]*$/.test(value)))
      errors.push('Usá los nombres de los iones en mayúsculas, sin signo.');
    if (v.positive && v.positive === v.negative) errors.push('Usá nombres distintos para el catión y el anión.');
    return errors;
  },
} satisfies CommandModule;
