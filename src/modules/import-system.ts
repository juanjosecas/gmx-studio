import type { CommandModule } from './types.ts';

export const importSystem = {
  id: 'import-system',
  title: 'Importar sistema',
  description: 'Registrá coordenadas y una topología existentes. Conservá los ITP y demás archivos que referencia el TOP.',
  fields: [
    { key: 'structure', label: 'Coordenadas del sistema', required: true, extensions: ['gro', 'pdb', 'g96'] },
    { key: 'topology', label: 'Topología principal', required: true, extensions: ['top'] },
  ],
  outputs: { structure: 'structure', topology: 'topology' },
  imports: true,
  args: () => [],
  requiredFiles: v => [v.structure, v.topology],
} satisfies CommandModule;
