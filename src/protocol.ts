import { getModule } from './modules/index.ts';
import type { Values } from './modules/types.ts';
import { newId, newProject, newStep, type Project, type Step } from './project.ts';

export type Protocol = { id: string; title: string; commands: readonly string[] };

export const protocols: readonly Protocol[] = [
  { id: 'protein', title: 'Parametrizar estructura', commands: ['pdb2gmx'] },
  { id: 'import', title: 'Importar sistema existente', commands: ['import-system'] },
  { id: 'box', title: 'Definir caja', commands: ['editconf'] },
  { id: 'solvation', title: 'Solvatar con copia del TOP', commands: ['solvate'] },
  { id: 'ions', title: 'Agregar iones', commands: ['grompp', 'genion'] },
  { id: 'em', title: 'Minimización', commands: ['grompp', 'mdrun'] },
  { id: 'nvt', title: 'Equilibrado NVT', commands: ['grompp', 'mdrun'] },
  { id: 'npt', title: 'Equilibrado NPT', commands: ['grompp', 'mdrun'] },
  { id: 'md', title: 'Producción', commands: ['grompp', 'mdrun'] },
  { id: 'resume', title: 'Reanudar desde CPT', commands: ['mdrun'] },
  { id: 'extend', title: 'Extender y reanudar', commands: ['convert-tpr', 'mdrun'] },
  { id: 'trajectory', title: 'Procesar trayectoria', commands: ['trjconv'] },
  { id: 'rmsd', title: 'Calcular RMSD', commands: ['rms'] },
  { id: 'rmsf', title: 'Calcular RMSF', commands: ['rmsf'] },
  { id: 'energy', title: 'Extraer energías', commands: ['energy'] },
];

export function addProtocol(project: Project, protocol: Protocol): Step[] {
  const context = [...project.steps];
  const block = { id: newId(), label: protocol.title };
  // Use a distinct stem if another stage or command has already claimed these names.
  const files = new Set(context.flatMap(step => Object.values(step.values)));
  let stem = protocol.id;
  for (let index = 2; ['', '.tpr', '.top', '.gro', '.edr', '.log', '.cpt', '-mdout.mdp'].some(ext => files.has(stem + ext)); index++)
    stem = protocol.id + '-' + index;

  const params: Record<string, Values> = {};
  if (protocol.id === 'ions') {
    params.grompp = { output: stem + '.tpr', mdout: stem + '-mdout.mdp' };
    params.genion = { output: stem + '.gro', topologyOut: stem + '.top' };
  }
  if (protocol.commands.includes('mdrun') && protocol.commands.includes('grompp')) {
    params.grompp = { output: stem + '.tpr', mdout: stem + '-mdout.mdp' };
    params.mdrun = { prefix: stem, output: stem + '.gro', energy: stem + '.edr', log: stem + '.log' };
    if (protocol.id !== 'em') params.mdrun.checkpointOut = stem + '.cpt';
  }
  if (protocol.id === 'solvation') params.solvate = { topologyOut: stem + '.top', output: stem + '.gro' };
  if (protocol.id === 'resume' || protocol.id === 'extend') params.mdrun = { resume: 'yes' };

  const added: Step[] = [];
  for (const command of protocol.commands) {
    const step = newStep(getModule(command)!, context);
    step.block = block;
    Object.assign(step.values, params[command]);
    if (step.values.topologyOut) {
      const linked = step.links.topology;
      const source = linked && context.find(previous => previous.id === linked.stepId);
      const path = source && linked ? source.values[linked.output] : step.values.topology;
      if (path) step.values.topologyOut = path.slice(0, path.lastIndexOf('/') + 1) + step.values.topologyOut;
    }
    const source = context.find(previous => previous.id === step.links.input?.stepId);
    // An equilibrated structure and its checkpoint must come from the same completed stage.
    if (command === 'grompp' && ['nvt', 'npt', 'md'].includes(protocol.id) && source?.values.checkpointOut)
      step.links.state = { stepId: source.id, output: 'checkpointOut' };
    // A checkpoint for a resumed run is selected explicitly, alongside the output names of that run.
    added.push(step);
    context.push(step);
  }
  return added;
}

export type ExportScope = 'all' | 'module' | 'branch';

export function exportedSteps(project: Project, scope: ExportScope, activeId: string): Set<string> {
  if (scope === 'all') return new Set(project.steps.map(step => step.id));
  const active = project.steps.find(step => step.id === activeId);
  if (!active) return new Set();
  const included = new Set(project.steps.filter(step => step.id === active.id ||
    (active.block && step.block?.id === active.block.id)).map(step => step.id));
  if (scope === 'branch') {
    for (const step of project.steps.slice().reverse()) {
      if (!included.has(step.id)) continue;
      const module = getModule(step.moduleId)!;
      for (const field of module.fields) {
        const link = step.links[field.key];
        if (link && (!field.visible || field.visible(step.values))) included.add(link.stepId);
      }
    }
  }
  return included;
}

export function simulationExample(): Project {
  const project = newProject('empty');
  for (const id of ['protein', 'box', 'solvation', 'ions', 'em', 'nvt', 'npt', 'md']) {
    const block = addProtocol(project, protocols.find(protocol => protocol.id === id)!);
    for (const step of block) {
      if (step.moduleId === 'pdb2gmx') Object.assign(step.values, { input: 'protein.pdb', forceField: 'amber99sb-ildn', water: 'tip3p' });
      if (step.moduleId === 'editconf') Object.assign(step.values, { box: 'dodecahedron', distance: '1.0' });
      if (step.moduleId === 'solvate') step.values.solvent = 'spc216.gro';
      if (step.moduleId === 'grompp') step.values.mdp = id + '.mdp';
      if (step.moduleId === 'genion') Object.assign(step.values, { positive: 'NA', negative: 'CL', neutral: 'yes' });
    }
    project.steps.push(...block);
  }
  return project;
}
