import type { CommandModule } from './types.ts';
import { pdb2gmx } from './pdb2gmx.ts';
import { editconf } from './editconf.ts';
import { solvate } from './solvate.ts';

import { grompp } from './grompp.ts';
import { genion } from './genion.ts';
import { mdrun } from './mdrun.ts';
import { trjconv } from './trjconv.ts';

import { importSystem } from './import-system.ts';
import { convertTpr } from './convert-tpr.ts';
import { energy, rms, rmsf } from './analysis.ts';

export const modules: readonly CommandModule[] = [importSystem, pdb2gmx, editconf, solvate, grompp, genion, mdrun, convertTpr, trjconv, rms, rmsf, energy];

export function getModule(id: string): CommandModule | undefined {
  return modules.find(module => module.id === id);
}
