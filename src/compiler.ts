import { getModule } from './modules/index.ts';
import { fileArg, type Values } from './modules/types.ts';
import { pairedTopology, type Project } from './project.ts';
import { exportedSteps, type ExportScope } from './protocol.ts';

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

function parent(path: string): string {
  return path.slice(0, path.lastIndexOf('/') + 1) || './';
}

function requireFile(path: string): string {
  return '[[ -f ' + quote(path) + ' ]] || { printf ' + quote('No se encontró el archivo %s.\\n') + ' ' + quote(path) + ' >&2; exit 1; }';
}

function requireNew(path: string): string {
  return '[[ ! -e ' + quote(path) + ' && ! -L ' + quote(path) + ' ]] || { printf ' + quote('El archivo de salida %s ya existe.\\n') + ' ' + quote(path) + ' >&2; exit 1; }';
}

function copyTopologyScript(values: Values, command: string): string[] {
  return [
  requireFile(values.topology),
  requireNew(values.topologyOut),
  requireNew(values.output),
  '(',
  '  dest_top=' + quote(values.topologyOut),
  '  dest_gro=' + quote(values.output),
  '  draft_top=$(mktemp -- ' + quote(fileArg(parent(values.topologyOut) + '.gmx-studio.XXXXXXXX.top')) + ')',
  '  draft_gro=""',
  "  trap 'if [[ -n \"$draft_gro\" && \"$draft_gro\" -ef \"$dest_gro\" && ! \"$draft_top\" -ef \"$dest_top\" ]]; then rm -f -- \"$dest_gro\"; fi; rm -f -- \"$draft_top\" \"$draft_gro\"' EXIT",
  '  draft_gro=$(mktemp -- ' + quote(fileArg(parent(values.output) + '.gmx-studio.XXXXXXXX.gro')) + ')',
  '  cp -- ' + quote(values.topology) + ' "$draft_top"',
  '  ' + command,
  '  [[ -s "$draft_gro" && -s "$draft_top" ]] || { printf "%s\\n" "GROMACS no generó las dos salidas." >&2; exit 1; }',
  '  ln -T -- "$draft_gro" "$dest_gro"',
  '  ln -T -- "$draft_top" "$dest_top"',
  ')',
  ];
}

export function compile(project: Project, scope: ExportScope = 'all', activeId = ''): { script: string; preview: string; issues: Issue[] } {
  const issues: Issue[] = [];
  const executable = project.executable.trim();
  const directory = project.directory.trim();
  const gmxlib = project.gmxlib.trim();
  const included = exportedSteps(project, scope, activeId);
  const needsGmx = project.steps.some(step => included.has(step.id) && !getModule(step.moduleId)!.imports);
  if ((needsGmx && !executable) || [executable, directory, gmxlib].some(invalidText)) {
    issues.push({ message: 'Ingresá un ejecutable válido y rutas sin saltos de línea ni caracteres de control.' });
  }
  if (!included.size) issues.push({ message: 'Agregá un paso para generar el script.' });

  const binary = executable.includes('/') ? fileArg(executable) : executable;
  if (needsGmx && binary.startsWith('-')) issues.push({ message: 'Un ejecutable cuyo nombre empieza con - requiere una ruta explícita.' });

  const header = ['#!/usr/bin/env bash', 'set -euo pipefail'];
  if (directory) header.push('cd -- ' + quote(directory.startsWith('/') ? directory : './' + directory));
  if (gmxlib) header.push('export GMXLIB=' + quote(gmxlib));
  if (needsGmx && executable && !invalidText(executable)) {
    header.push('command -v -- ' + quote(binary) + " >/dev/null || { printf '%s\\n' 'No se encontró el ejecutable de GROMACS.' >&2; exit 127; }");
  }

  const body: string[] = [];
  const written = new Set<string>();
  const runPrefixes = new Set<string>();
  for (const [index, step] of project.steps.entries()) {
    if (!included.has(step.id)) continue;
    const module = getModule(step.moduleId)!;
    const messages: string[] = [];
    const externalLinks = new Set<string>();
    const values = Object.fromEntries(Object.entries(step.values).map(([key, value]) => [key, value.trim()]));

    for (const field of module.fields) {
      if (field.visible && !field.visible(values)) continue;
      const link = step.links[field.key];
      if (link) {
        const previous = project.steps.slice(0, index).find(item => item.id === link.stepId);
        const source = previous && getModule(previous.moduleId);
        if (previous && source && Object.hasOwn(source.outputs, link.output) && source.outputs[link.output] === field.artifact) {
          values[field.key] = previous.values[link.output].trim();
          if (!values[field.key]) {
            messages.push(field.label + ' está enlazado a una salida sin ruta.');
            continue;
          }
          if (!included.has(previous.id)) externalLinks.add(values[field.key]);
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
    if (module.topologyCopy && values.topologyOut) {
      if (!values.topology) messages.push('Indicá el TOP de entrada para guardar una copia actualizada.');
      else if (pathKey(parent(values.topology), directory) !== pathKey(parent(values.topologyOut), directory))
        messages.push('Guardá la copia en la misma carpeta que el TOP de entrada para conservar los #include.');
    }
    if (['solvate', 'grompp', 'genion'].includes(module.id) && step.links.input && step.links.topology) {
      const source = project.steps.find(previous => previous.id === step.links.input.stepId);
      const expected = source && pairedTopology(source, project.steps.slice(0, project.steps.indexOf(source)));
      const topology = typeof expected === 'string' ? expected : expected &&
        project.steps.find(previous => previous.id === expected.stepId)?.values[expected.output];
      if (topology && values.topology && pathKey(topology.trim(), directory) !== pathKey(values.topology, directory))
        messages.push('Las entradas enlazadas deben corresponder al mismo sistema. Si preparaste otro TOP compatible, ingresá su ruta manualmente.');
    }
    if (module.id === 'grompp' && step.links.input && step.links.state && step.links.input.stepId !== step.links.state.stepId)
      messages.push('Las coordenadas y el checkpoint enlazados deben venir de la misma etapa. Para usar otro estado, ingresá la ruta manualmente.');
    if (module.id === 'mdrun' && values.prefix) {
      const prefix = pathKey(values.prefix, directory);
      if (runPrefixes.has(prefix) && !values.resume) messages.push('Ya hay una corrida con este prefijo de archivos.');
      runPrefixes.add(prefix);
    }

    const inputs = new Set(module.fields.filter(field => field.extensions && !Object.hasOwn(module.outputs, field.key) && values[field.key])
      .map(field => pathKey(values[field.key], directory)));
    for (const key of Object.keys(module.outputs)) {
      if (!values[key]) continue;
      const output = pathKey(values[key], directory);
      if (inputs.has(output) && !(module.id === 'mdrun' && values.resume && key === 'checkpointOut'
        && pathKey(values.checkpoint, directory) === output))
        messages.push('La salida ' + values[key] + ' coincide con un archivo de entrada del paso.');
      if (written.has(output) && !(module.id === 'mdrun' && values.resume))
        messages.push('Ya hay una salida con la ruta ' + values[key] + '.');
      written.add(output);
    }

    issues.push(...messages.map(message => ({ message, stepId: step.id })));
    body.push('', '# Paso ' + (index + 1) + ' · ' + (step.block ? step.block.label + ' / ' : '') + module.title);
    if (messages.length || (!module.imports && (!executable || invalidText(executable)))) {
      body.push('# Completá los parámetros de este paso.');
      continue;
    }
    for (const file of new Set([...externalLinks, ...(module.requiredFiles?.(values) ?? [])])) {
      body.push(requireFile(file));
    }
    if (module.imports) continue;

    const args = module.args(values);
    const copyTopology = module.topologyCopy && values.topologyOut;
    const command = [binary, module.id].map(quote).concat(args.map((arg, index) => {
      if (copyTopology && args[index - 1] === '-p') return '"$draft_top"';
      if (copyTopology && args[index - 1] === '-o') return '"$draft_gro"';
      return quote(arg);
    })).join(' ');
    const stdin = module.stdin?.(values) ?? [];
    const pipe = stdin.length ? ['printf', quote('%s\\n'), ...stdin.map(quote)].join(' ') + ' | ' : '';
    if (copyTopology) {
      body.push(...copyTopologyScript(values, pipe + 'GMX_MAXBACKUP=-1 ' + command));
    } else {
      body.push(pipe + command);
    }
  }

  const preview = [...header, ...body, ''].join('\n');
  return { preview, script: issues.length ? '' : preview, issues };
}
