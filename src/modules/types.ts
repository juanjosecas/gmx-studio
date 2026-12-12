export type ArtifactKind = 'structure' | 'topology' | 'restraints' | 'runInput' | 'trajectory' | 'parameters' | 'checkpoint' | 'energy' | 'plot' | 'log';

export type Field = {
  key: string;
  label: string;
  initial?: string;
  placeholder?: string;
  help?: string;
  options?: readonly (readonly [string, string])[];
  checkbox?: boolean;
  required?: boolean;
  artifact?: ArtifactKind;
  autoLink?: boolean;
  extensions?: readonly string[];
  visible?: (values: Values) => boolean;
};

export type Values = Record<string, string>;

export type CommandModule = {
  id: string;
  title: string;
  description: string;
  fields: readonly Field[];
  outputs: Readonly<Record<string, ArtifactKind>>;
  args: (values: Values) => string[];
  imports?: boolean;
  topologyCopy?: boolean;
  requiredFiles?: (values: Values) => string[];
  stdin?: (values: Values) => string[];
  validate?: (values: Values) => string[];
};

export function fileArg(path: string): string {
  return path.startsWith('-') ? './' + path : path;
}
