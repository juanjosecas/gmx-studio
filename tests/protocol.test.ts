import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compile } from '../src/compiler.ts';
import { getModule } from '../src/modules/index.ts';
import { newProject, newStep, readProject, type Project } from '../src/project.ts';
import { addProtocol, protocols, simulationExample } from '../src/protocol.ts';

function append(project: Project, id: string) {
  const steps = addProtocol(project, protocols.find(protocol => protocol.id === id)!);
  project.steps.push(...steps);
  return steps;
}

test('expone salidas por etapa y conserva CPT y topología al encadenar la simulación', () => {
  const project = readProject(JSON.stringify(simulationExample()));
  const full = compile(project);
  assert.deepEqual(full.issues, []);
  assert.match(full.script, /grompp -f npt.mdp -c nvt.gro -p ions.top -t nvt.cpt/);
  assert.match(full.script, /mdrun -s npt.tpr -deffnm npt -c npt.gro -cpo npt.cpt -e npt.edr -g npt.log/);
  assert.match(full.script, /grompp -f md.mdp -c npt.gro -p ions.top -t npt.cpt/);
  const npt = project.steps.find(step => step.block?.label === 'Equilibrado NPT')!;
  const single = compile(project, 'module', npt.id);
  assert.deepEqual(single.issues, []);
  assert.match(single.script, /\[\[ -f nvt.cpt \]\]/);
  assert.match(single.script, /mdrun -s npt.tpr/);
  assert.doesNotMatch(single.script, /grompp -f (nvt|md).mdp/);
  const branch = compile(project, 'branch', npt.id);
  assert.match(branch.script, /grompp -f nvt.mdp/);
  assert.doesNotMatch(branch.script, /grompp -f md.mdp/);
});

test('una rama independiente usa la topología que corresponde a su TPR de iones', () => {
  const project = newProject('empty');
  const [imported] = append(project, 'import');
  Object.assign(imported.values, { structure: 'source/box.gro', topology: 'source/base.top' });
  const [first] = append(project, 'solvation');
  first.values.solvent = 'spc216.gro';
  const [second] = append(project, 'solvation');
  second.values.solvent = 'spc216.gro';
  second.links.input = { stepId: imported.id, output: 'structure' };
  second.links.topology = { stepId: imported.id, output: 'topology' };
  assert.equal(first.values.topologyOut, 'source/solvation.top');
  const [prep, ions] = append(project, 'ions');
  prep.values.mdp = 'ions.mdp';
  Object.assign(ions.values, { positive: 'NA', negative: 'CL', neutral: 'yes' });
  const branch = compile(project, 'branch', ions.id);
  assert.deepEqual(branch.issues, []);
  assert.match(branch.script, /grompp -f ions.mdp -c solvation-2.gro -p source\/solvation-2.top/);
  assert.doesNotMatch(branch.script, /dest_top=source\/solvation.top\n/);
  ions.links.topology = { stepId: first.id, output: 'topologyOut' };
  assert.match(compile(project).issues.find(issue => issue.stepId === ions.id)!.message, /mismo sistema/);
});

test('Bash publica GRO y TOP juntos y preserva el original si falla solvate o si la salida ya existe', () => {
  const directory = mkdtempSync(join(tmpdir(), 'gmx protocolo '));
  try {
    const project = newProject('empty');
    const [source] = append(project, 'import');
    Object.assign(source.values, { structure: 'source.gro', topology: 'top files/base.top' });
    const [solvent] = append(project, 'solvation');
    solvent.values.solvent = 'spc216.gro';
    project.directory = directory;
    project.executable = './gmx stub';

    const data = '#include "solute.itp"\n';
    mkdirSync(join(directory, 'top files'));
    writeFileSync(join(directory, 'top files/base.top'), data);
    writeFileSync(join(directory, 'top files/solute.itp'), 'dummy');
    writeFileSync(join(directory, 'source.gro'), 'dummy');
    const script = compile(project).script;
    assert.ok(script);
    assert.equal(spawnSync('bash', ['-n'], { input: script }).status, 0);
    writeFileSync(join(directory, 'gmx stub'), [
      '#!/usr/bin/env bash', 'set -eu', 'shift',
      'while (( $# )); do case "$1" in -p) top=$2 ;; -o) gro=$2 ;; esac; shift 2; done',
      '[[ -f "$(dirname -- "$top")/solute.itp" ]]',
      'printf "SOL 1\\n" >> "$top"', 'printf "resultado\\n" > "$gro"',
      'exit "${GMX_STUB_STATUS:-0}"', '',
    ].join('\n'), { mode: 0o700 });

    const fail = spawnSync('bash', [], { input: script, env: { ...process.env, GMX_STUB_STATUS: '9' }, encoding: 'utf8' });
    assert.equal(fail.status, 9, fail.stderr);
    assert.equal(readFileSync(join(directory, 'top files/base.top'), 'utf8'), data);
    assert.deepEqual(readdirSync(join(directory, 'top files')).sort(), ['base.top', 'solute.itp']);
    assert.equal(existsSync(join(directory, 'solvation.gro')), false);
    const success = spawnSync('bash', [], { input: script, encoding: 'utf8' });
    assert.equal(success.status, 0, success.stderr);
    assert.equal(readFileSync(join(directory, 'top files/solvation.top'), 'utf8'), data + 'SOL 1\n');
    assert.equal(readFileSync(join(directory, 'top files/base.top'), 'utf8'), data);
    assert.ok(existsSync(join(directory, 'solvation.gro')));
    const repeat = spawnSync('bash', [], { input: script, encoding: 'utf8' });
    assert.equal(repeat.status, 1);
    assert.match(repeat.stderr, /ya existe/);
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test('reanuda un TPR extendido y permite importar proyectos de comandos anteriores', () => {
  const project = newProject('empty');
  const [extend, resume] = append(project, 'extend');
  Object.assign(extend.values, { input: 'md.tpr', duration: '1000,5' });
  resume.values.prefix = 'md';
  assert.equal(compile(project).script, '');
  resume.values.checkpoint = 'md.cpt';
  const script = compile(project).script;
  assert.match(script, /convert-tpr -s md.tpr -extend 1000.5 -o extended.tpr/);
  assert.match(script, /mdrun -s extended.tpr -deffnm md -c final.gro -cpi md.cpt/);
  const old = newProject('solvation');
  delete old.steps[2].values.topologyOut;
  assert.match(compile(readProject(JSON.stringify(old))).script, /-o solvated.gro -p topol.top/);
});

test('un módulo de análisis acepta archivos locales o enlaza las salidas de una corrida', () => {
  const project = simulationExample();
  const [energy] = append(project, 'energy');
  energy.values.terms = 'Potential, Temperature';
  const selected = compile(project, 'module', energy.id);
  assert.match(selected.script, /\[\[ -f md.edr \]\]/);
  assert.ok(selected.script.includes("printf '%s\\n' Potential Temperature 0 | gmx energy -f md.edr -o energy.xvg"));
  assert.doesNotMatch(selected.script, /gmx mdrun/);

  const [rms] = append(project, 'rmsd');
  Object.assign(rms.values, { input: 'trajectory.xtc', reference: 'external.tpr', fit: 'Backbone', group: 'Protein' });
  const independent = compile(project, 'branch', rms.id);
  assert.ok(independent.script.includes("printf '%s\\n' Backbone Protein | gmx rms -f trajectory.xtc -s external.tpr -o rmsd.xvg"));
  assert.doesNotMatch(independent.script, /gmx mdrun/);
});
