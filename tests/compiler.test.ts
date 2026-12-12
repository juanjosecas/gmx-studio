import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compile } from '../src/compiler.ts';
import { getModule } from '../src/modules/index.ts';
import { newProject, newStep, readProject } from '../src/project.ts';

test('encadena el ejemplo y propaga cambios en las rutas de salida', () => {
  const project = newProject('solvation');
  project.steps[0].values.output = "preparación/mi proteína.gro";
  project.steps[1].values.distance = '1,25';
  const result = compile(readProject(JSON.stringify(project)));
  assert.deepEqual(result.issues, []);
  assert.match(result.script, /pdb2gmx .* -o 'preparación\/mi proteína.gro'/);
  assert.match(result.script, /editconf -f 'preparación\/mi proteína.gro' -o boxed.gro -bt dodecahedron -d 1\.25 -c/);
  assert.match(result.script, /solvate -cp boxed.gro -cs spc216.gro -o "\$draft_gro" -p "\$draft_top"/);
  assert.equal(spawnSync('bash', ['-n'], { input: result.script }).status, 0);
});

test('bloquea exportación con parámetros faltantes, referencias inválidas o colisión de salidas', () => {
  assert.equal(compile(newProject()).script, '');
  const project = newProject('solvation');
  const [topology, box, solvent] = project.steps;
  project.steps = [box, topology, solvent];
  assert.equal(compile(project).script, '');
  assert.match(compile(project).issues[0].message, /paso anterior/);
  project.steps = [topology, box, solvent];
  box.values.output = './processed.gro';
  assert.match(compile(project).issues[0].message, /coincide/);
  assert.equal(compile(project).script, '');
  topology.values.water = 'none';
  assert.match(compile(project).issues.map(issue => issue.message).join(' '), /sin modelo de agua/);
});

test('Bash preserva cada argumento y detiene el flujo si falla un paso', () => {
  const directory = mkdtempSync(join(tmpdir(), "gmx studio's "));
  try {
    const executable = join(directory, "mi gmx");
    writeFileSync(executable, '#!/usr/bin/env bash\nprintf "<%s>\\n" "$PWD" "$@"\n[[ "$1" != editconf ]]\n', { mode: 0o700 });
    const project = newProject('solvation');
    const input = "mi proteína 'A'; \$(false).pdb";
    project.steps[0].values.input = input;
    project.directory = directory;
    project.executable = executable;
    const { script } = compile(project);
    const result = spawnSync('bash', [], { input: script, encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stdout.includes('<' + directory + '>'));
    assert.ok(result.stdout.includes('<' + input + '>'));
    assert.ok(result.stdout.includes('<editconf>'));
    assert.ok(!result.stdout.includes('<solvate>'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('prepara iones con topología enlazada y preserva el grupo como dato de entrada', () => {
  const project = newProject('ions');
  const ions = project.steps[4];
  ions.values.solventGroup = 'SOL';
  ions.values.salt = '0,15';
  const { script, issues } = compile(project);
  assert.deepEqual(issues, []);
  assert.match(script, /grompp -f ions.mdp -c solvated.gro -p solvated.top -o ions.tpr -po ions-mdout.mdp/);
  assert.ok(script.includes("printf '%s\\n' SOL | GMX_MAXBACKUP=-1 gmx genion -s ions.tpr -p \"$draft_top\" -o \"$draft_gro\" -pname NA -nname CL -conc 0.15 -neutral"));
  assert.equal(spawnSync('bash', ['-n'], { input: script }).status, 0);
  ions.values.salt = '-1';
  assert.equal(compile(project).script, '');
});

test('prepara la corrida y enlaza la trayectoria, con selección de dos grupos', () => {
  const project = newProject('ions');
  const em = newStep(getModule('grompp')!, project.steps);
  Object.assign(em.values, { mdp: 'em.mdp', output: 'em.tpr' });
  project.steps.push(em);
  const md = newStep(getModule('mdrun')!, project.steps);
  Object.assign(md.values, { prefix: 'em', nonbonded: 'gpu', threads: '4', trajectory: 'em.xtc', checkpoint: 'resume.cpt' });
  project.steps.push(md);
  const trajectory = newStep(getModule('trjconv')!, project.steps);
  trajectory.links.reference = { stepId: em.id, output: 'output' };
  Object.assign(trajectory.values, { start: '10', end: '100,5', center: 'yes', outputGroup: 'System', centerGroup: 'Protein', pbc: 'mol' });
  project.steps.push(trajectory);

  const { script, issues } = compile(project);
  assert.deepEqual(issues, []);
  assert.match(script, /grompp -f em.mdp -c ionized.gro -p ionized.top -o em.tpr/);
  assert.match(script, /gmx mdrun -s em.tpr -deffnm em -c final.gro -x em.xtc -cpi resume.cpt -ntomp 4 -nb gpu/);
  assert.match(script, /\[\[ -f resume.cpt \]\]/);
  assert.ok(script.includes("printf '%s\\n' Protein System | gmx trjconv -f em.xtc -s em.tpr -o processed.xtc -b 10 -e 100.5 -pbc mol -center"));
  assert.equal(spawnSync('bash', ['-n'], { input: script }).status, 0);
  const second = newStep(getModule('mdrun')!, project.steps);
  assert.equal(second.values.output, 'final-2.gro');
  second.values.prefix = './em';
  project.steps.push(second);
  assert.match(compile(project).issues[0].message, /prefijo/);
});

test('bloquea un recorte invertido y selecciones de centrado incompletas', () => {
  const project = newProject('empty');
  const trajectory = newStep(getModule('trjconv')!);
  Object.assign(trajectory.values, { input: 'md.xtc', reference: 'md.tpr', start: '100', end: '1', center: 'yes', outputGroup: 'System' });
  project.steps.push(trajectory);
  const { issues, script } = compile(project);
  assert.equal(script, '');
  assert.equal(issues.length, 2);
});
