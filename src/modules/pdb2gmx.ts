import { fileArg, type CommandModule } from './types.ts';

export const pdb2gmx = {
  id: 'pdb2gmx',
  title: 'Estructura y topología',
  description: 'Procesá una estructura con un campo de fuerza y generá coordenadas, topología y restricciones.',
  fields: [
    { key: 'input', label: 'Estructura de entrada', placeholder: 'estructuras/proteina.pdb', required: true, artifact: 'structure', extensions: ['pdb', 'gro', 'g96', 'brk', 'ent', 'esp'] },
    { key: 'output', label: 'Coordenadas de salida', initial: 'processed.gro', required: true, extensions: ['gro'] },
    { key: 'forceField', label: 'Campo de fuerza', placeholder: 'Nombre corto, p. ej. amber99sb-ildn', help: 'Para una carpeta nombre.ff, ingresá nombre.', required: true },
    { key: 'water', label: 'Modelo de agua', required: true, options: [
      ['', 'Elegí un modelo'], ['none', 'Sin agua'], ...['opc', 'opc3', 'spc', 'spce', 'tip3p', 'tip4p', 'tip4pew', 'tip5p', 'tips3p'].map(value => [value, value] as const),
    ] },
    { key: 'topology', label: 'Topología de salida', initial: 'topol.top', required: true, extensions: ['top'] },
    { key: 'restraints', label: 'Restricciones de posición', initial: 'posre.itp', required: true, extensions: ['itp'] },
    { key: 'ignoreHydrogens', label: 'Reconstruir hidrógenos (-ignh)', checkbox: true },
    { key: 'termini', label: 'Elegir terminales al ejecutar (-ter)', checkbox: true, help: 'El script pedirá las selecciones en la terminal.' },
  ],
  outputs: { output: 'structure', topology: 'topology', restraints: 'restraints' },
  args: v => [
    '-f', fileArg(v.input), '-o', fileArg(v.output), '-p', fileArg(v.topology), '-i', fileArg(v.restraints),
    '-ff', v.forceField, '-water', v.water,
    ...(v.ignoreHydrogens ? ['-ignh'] : []),
    ...(v.termini ? ['-ter'] : []),
  ],
  validate: v => v.forceField && (!/^[a-z0-9_][a-z0-9_.+-]*$/i.test(v.forceField) || /^(select)$|\.ff$/i.test(v.forceField))
    ? ['Ingresá el nombre corto del campo de fuerza, sin ruta ni extensión .ff.'] : [],
} satisfies CommandModule;
