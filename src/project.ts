import { getModule } from './modules/index.ts';
import type { CommandModule, Values } from './modules/types.ts';

export type Link = { stepId: string; output: string };
export type Step = { id: string; moduleId: string; values: Values; links: Record<string, Link> };
export type Project = { version: 1; executable: string; directory: string; gmxlib: string; steps: Step[] };

export function newStep(module: CommandModule, steps: Step[] = []): Step {
  // A relative URL or a file URL may not expose crypto.randomUUID().
  const step: Step = {
    id: globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-'),
    moduleId: module.id,
    values: Object.fromEntries(module.fields.map(field => [field.key, field.initial ?? ''])),
    links: {},
  };
  const existingOutputs = new Set(steps.flatMap(previous => Object.keys(getModule(previous.moduleId)!.outputs)
    .map(key => previous.values[key].trim()).filter(Boolean)));
  for (const key of Object.keys(module.outputs)) {
    const initial = step.values[key];
    if (!initial) continue;
    const dot = initial.lastIndexOf('.');
    let suffix = 2;
    while (existingOutputs.has(step.values[key])) {
      step.values[key] = initial.slice(0, dot) + '-' + suffix + initial.slice(dot);
      suffix += 1;
    }
  }
  for (const field of module.fields) {
    if (!field.artifact || field.autoLink === false) continue;
    for (const previous of steps.slice().reverse()) {
      const source = getModule(previous.moduleId);
      const match = Object.entries(source?.outputs ?? {}).find(([key, kind]) => kind === field.artifact && previous.values[key].trim());
      if (match) {
        step.links[field.key] = { stepId: previous.id, output: match[0] };
        break;
      }
    }
  }
  return step;
}

export function newProject(example: 'solvation' | 'ions' | 'empty' | 'initial' = 'initial'): Project {
  const topology = newStep(getModule('pdb2gmx')!);
  const project: Project = { version: 1, executable: 'gmx', directory: '', gmxlib: '', steps: example === 'empty' ? [] : [topology] };
  if (example === 'solvation' || example === 'ions') {
    Object.assign(topology.values, { input: 'protein.pdb', forceField: 'amber99sb-ildn', water: 'tip3p' });
    const box = newStep(getModule('editconf')!, project.steps);
    Object.assign(box.values, { box: 'dodecahedron', distance: '1.0' });
    project.steps.push(box);
    const solvent = newStep(getModule('solvate')!, project.steps);
    solvent.values.solvent = 'spc216.gro';
    project.steps.push(solvent);
    if (example === 'ions') {
      const tpr = newStep(getModule('grompp')!, project.steps);
      Object.assign(tpr.values, { mdp: 'ions.mdp', output: 'ions.tpr', mdout: 'ions-mdout.mdp' });
      project.steps.push(tpr);
      const ions = newStep(getModule('genion')!, project.steps);
      Object.assign(ions.values, { positive: 'NA', negative: 'CL', neutral: 'yes' });
      project.steps.push(ions);
    }
  }
  return project;
}

export function readProject(input: string): Project {
  const fail = (): never => { throw new Error('El archivo no tiene un formato de proyecto compatible.'); };
  const data = JSON.parse(input);
  if (!data || data.version !== 1 || !Array.isArray(data.steps)) return fail();
  const { executable, directory, gmxlib } = data;
  if ([executable, directory, gmxlib].some(value => typeof value !== 'string')) return fail();
  const ids = new Set<string>();
  const steps = data.steps.map((step: Step): Step => {
    if (!step || typeof step.id !== 'string' || !/^[a-z0-9-]+$/i.test(step.id) || ids.has(step.id)) return fail();
    const module = getModule(step.moduleId);
    if (!module || !step.values || !step.links) return fail();
    ids.add(step.id);
    const values: Values = {};
    const links: Record<string, Link> = {};
    for (const field of module.fields) {
      const value = Object.hasOwn(step.values, field.key) ? step.values[field.key] : field.initial ?? '';
      const link = Object.hasOwn(step.links, field.key) ? step.links[field.key] : undefined;
      if (typeof value !== 'string') return fail();
      values[field.key] = value;
      if (link !== undefined) {
        if (!field.artifact || !link || typeof link.stepId !== 'string' || typeof link.output !== 'string') return fail();
        links[field.key] = { stepId: link.stepId, output: link.output };
      }
    }
    return { id: step.id, moduleId: module.id, values, links };
  });
  return { version: 1, executable, directory, gmxlib, steps };
}
