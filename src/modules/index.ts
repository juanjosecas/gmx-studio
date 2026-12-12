import type { CommandModule } from './types.ts';
import { pdb2gmx } from './pdb2gmx.ts';
import { editconf } from './editconf.ts';
import { solvate } from './solvate.ts';

import { grompp } from './grompp.ts';
import { genion } from './genion.ts';
import { mdrun } from './mdrun.ts';
import { trjconv } from './trjconv.ts';

export const modules: readonly CommandModule[] = [pdb2gmx, editconf, solvate, grompp, genion, mdrun, trjconv];

export function getModule(id: string): CommandModule | undefined {
  return modules.find(module => module.id === id);
}
