import { getModule } from './modules/index.ts';
import { fileArg } from './modules/types.ts';
import type { Project } from './project.ts';

export type Issue = { message: string; stepId?: string };

function quote(value: string): string {
  if (value && /^[a-zA-Z0-9_./:+@=-]+$/.test(value)) return value;
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

function pathKey(path: string, directory: string): string {
  const absolute = path.startsWith('/') ? path : (directory || '/__working_directory__') + '/' + path;
  const parts: string[] = [];
  for (const part of absolute.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return '/' + parts.join('/');
}

function invalidText(value: string): boolean {
  return /[\x00-\x1f\x7f]/.test(value);
}

export function compile(project: Project): { script: string; preview: string; issues: Issue[] } {
  const issues: Issue[] = [];
  const executable = project.executable.trim();
  const directory = project.directory.trim();
  const gmxlib = project.gmxlib.trim();
  if (!executable || [executable, directory, gmxlib].some(invalidText)) {
    issues.push({ message: 'Ingresá un ejecutable válido y rutas sin saltos de línea ni caracteres de control.' });
  }
  if (!project.steps.length) issues.push({ message: 'Agregá un paso para generar el script.' });

  const binary = executable.includes('/') ? fileArg(executable) : executable;
  if (binary.startsWith('-')) issues.push({ message: 'Un ejecutable cuyo nombre empieza con - requiere una ruta explícita.' });

  const header = ['#!/usr/bin/env bash', 'set -euo pipefail'];
  if (directory) header.push('cd -- ' + quote(directory.startsWith('/') ? directory : './' + directory));
  if (gmxlib) header.push('export GMXLIB=' + quote(gmxlib));
  if (executable) {
    header.push('command -v -- ' + quote(binary) + " >/dev/null || { printf '%s\\n' 'No se encontró el ejecutable de GROMACS.' >&2; exit 127; }");
  }

  const body: string[] = [];
  const written = new Set<string>();
  const runPrefixes = new Set<string>();
  for (const [index, step] of project.steps.entries()) {
    const module = getModule(step.moduleId)!;
    const messages: string[] = [];
    const values = Object.fromEntries(Object.entries(step.values).map(([key, value]) => [key, value.trim()]));

    for (const field of module.fields) {
      if (field.visible && !field.visible(values)) continue;
      const link = step.links[field.key];
      if (link) {
        const previous = project.steps.slice(0, index).find(item => item.id === link.stepId);
        const source = previous && getModule(previous.moduleId);
        if (previous && source && Object.hasOwn(source.outputs, link.output) && source.outputs[link.output] === field.artifact) {
          values[field.key] = previous.values[link.output].trim();
          if (step.moduleId === 'solvate' && field.key === 'topology' && previous.moduleId === 'pdb2gmx' && previous.values.water === 'none') {
            messages.push('La topología enlazada se generaría sin modelo de agua. Revisá la definición del solvente.');
          }
        } else {
          values[field.key] = '';
          messages.push(field.label + ' debe enlazar a una salida compatible de un paso anterior.');
          continue;
        }
      }
      const value = values[field.key] ?? '';
      if (field.required && !value) messages.push('Completá ' + field.label.toLowerCase() + '.');
      else if (invalidText(value)) messages.push(field.label + ' contiene caracteres de control.');
      else if (value && field.extensions && !field.extensions.some(extension => value.toLowerCase().endsWith('.' + extension)))
        messages.push(field.label + ' admite ' + field.extensions.map(extension => '.' + extension).join(', ') + '.');
      else if (field.options && !field.options.some(([option]) => option === value))
        messages.push('Elegí una opción válida para ' + field.label.toLowerCase() + '.');
      else if (field.checkbox && value !== '' && value !== 'yes')
        messages.push(field.label + ' tiene un valor inválido.');
    }
    messages.push(...(module.validate?.(values) ?? []));
    if (module.id === 'mdrun' && values.prefix) {
      const prefix = pathKey(values.prefix, directory);
      if (runPrefixes.has(prefix)) messages.push('Ya hay una corrida con este prefijo de archivos.');
      runPrefixes.add(prefix);
    }

    const inputs = new Set(module.fields.filter(field => field.extensions && !Object.hasOwn(module.outputs, field.key) && values[field.key])
      .map(field => pathKey(values[field.key], directory)));
    for (const key of Object.keys(module.outputs)) {
      if (!values[key]) continue;
      const output = pathKey(values[key], directory);
      if (inputs.has(output)) messages.push('La salida ' + values[key] + ' coincide con un archivo de entrada del paso.');
      if (written.has(output)) messages.push('Ya hay una salida con la ruta ' + values[key] + '.');
      written.add(output);
    }

    issues.push(...messages.map(message => ({ message, stepId: step.id })));
    body.push('', '# Paso ' + (index + 1) + ' · ' + module.title);
    if (messages.length || !executable || invalidText(executable)) {
      body.push('# Completá los parámetros de este paso.');
    } else {
      for (const file of module.requiredFiles?.(values) ?? []) {
        body.push('[[ -f ' + quote(file) + ' ]] || { printf ' + quote('No se encontró el archivo %s.\\n') + ' ' + quote(file) + ' >&2; exit 1; }');
      }
      const command = [binary, module.id, ...module.args(values)].map(quote).join(' ');
      const stdin = module.stdin?.(values) ?? [];
      body.push(stdin.length ? ['printf', quote('%s\\n'), ...stdin.map(quote)].join(' ') + ' | ' + command : command);
    }
  }

  const preview = [...header, ...body, ''].join('\n');
  return { preview, script: issues.length ? '' : preview, issues };
}
