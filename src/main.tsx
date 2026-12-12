import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { compile } from './compiler.ts';
import { getModule } from './modules/index.ts';
import type { Field } from './modules/types.ts';
import { applyInputTopology, newProject, newStep, readProject, type Project, type Step } from './project.ts';
import { addProtocol, protocols, simulationExample, type ExportScope } from './protocol.ts';
import { Ribbon, scopeOptions, sectionForStep, type Section } from './ribbon.tsx';
import { Inspector } from './structures/Inspector.tsx';
import './style.css';

const storageKey = 'gromacs-script-studio-v1';

function initialProject(): Project {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return readProject(saved);
  } catch {
    // Storage is optional for a local HTML file.
  }
  return newProject();
}

function download(filename: string, contents: string) {
  const href = URL.createObjectURL(new Blob([contents], { type: 'text/plain;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function StepField({ field, step, previous, update }: {
  field: Field;
  step: Step;
  previous: Step[];
  update: (step: Step) => void;
}) {
  const id = step.id + '-' + field.key;
  const link = step.links[field.key];
  const choices = previous.flatMap((source, index) =>
    Object.entries(getModule(source.moduleId)!.outputs)
      .filter(([key, kind]) => kind === field.artifact && source.values[key].trim())
      .map(([key]) => ({
        id: source.id + ':' + key,
        name: (index + 1) + '. ' + (source.block?.label ?? source.moduleId) + ' · ' + source.values[key],
      })));
  const linkId = link ? link.stepId + ':' + link.output : '';
  const value = step.values[field.key] ?? '';
  const updateValue = (value: string) => update({ ...step, values: { ...step.values, [field.key]: value } });

  if (field.visible && !field.visible(step.values)) return null;
  if (field.checkbox) return <div className="check-field">
    <label><input type="checkbox" checked={value === 'yes'} onChange={event => updateValue(event.target.checked ? 'yes' : '')} />{field.label}</label>
    {field.help && <small>{field.help}</small>}
  </div>;

  return <div className="field">
    <label htmlFor={id}>{field.label}{field.required && <span className="required" aria-hidden="true"> *</span>}</label>
    {field.options
      ? <select id={id} value={value} onChange={event => updateValue(event.target.value)}>
        {field.options.map(([option, label]) => <option key={option} value={option}>{label}</option>)}
      </select>
      : <input id={id} type="text" className={field.extensions ? 'path' : undefined} value={link ? choices.find(choice => choice.id === linkId)?.name ?? 'Enlace sin resolver' : value} disabled={Boolean(link)} spellCheck={false} placeholder={field.placeholder} onChange={event => updateValue(event.target.value)} />}
    {field.artifact && (choices.length > 0 || link) && <select className="link-picker" aria-label={'Origen de ' + field.label.toLowerCase()} value={linkId} onChange={event => {
      const links = { ...step.links };
      const [stepId, output] = event.target.value.split(':');
      if (stepId) links[field.key] = { stepId, output };
      else delete links[field.key];
      const next = { ...step, links, values: { ...step.values } };
      if (field.key === 'input') {
        applyInputTopology(next, previous);
        if (next.moduleId === 'grompp' && next.links.state) {
          const source = previous.find(item => item.id === stepId);
          if (source?.values.checkpointOut) next.links.state = { stepId, output: 'checkpointOut' };
          else delete next.links.state;
        }
      }
      update(next);
    }}>
      <option value="">Archivo existente</option>
      {link && !choices.some(choice => choice.id === linkId) && <option value={linkId}>Enlace sin resolver</option>}
      {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
    </select>}
    {field.help && <small>{field.help}</small>}
  </div>;
}

function App() {
  const [project, setProject] = useState(initialProject);
  const [activeId, setActiveId] = useState(() => project.steps[0]?.id ?? '');
  const [section, setSection] = useState<Section>(() => project.steps[0] ? sectionForStep(project.steps[0]) : 'prepare');
  const [scope, setScope] = useState<ExportScope>('all');
  const [status, setStatus] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const importer = useRef<HTMLInputElement>(null);
  const pdbInput = useRef<HTMLInputElement>(null);
  const indexInput = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLPreElement>(null);
  const stepList = useRef<HTMLOListElement>(null);
  const selectedStep = useRef<HTMLButtonElement>(null);
  const lastSteps = useRef<Partial<Record<Section, string>>>({});
  const activeIndex = project.steps.findIndex(step => step.id === activeId);
  const active = project.steps[activeIndex];
  const module = active && getModule(active.moduleId);
  const full = compile(project);
  const compiled = scope === 'all' ? full : compile(project, scope, activeId);
  const filename = scope === 'all' ? 'protocolo.sh' : scope === 'module' ? 'modulo.sh' : 'rama.sh';
  const activeIssues = (scope === 'all' ? full : compiled).issues.filter(issue => issue.stepId === activeId);
  const projectIssues = compiled.issues.filter(issue => !issue.stepId);
  const blockedSteps = new Set(compiled.issues.flatMap(issue => issue.stepId && issue.stepId !== activeId ? [issue.stepId] : []));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(project));
    } catch {
      setStorageFailed(true);
    }
  }, [project]);

  useEffect(() => {
    const list = stepList.current;
    const selected = selectedStep.current;
    if (!list || !selected) return;
    const viewport = list.getBoundingClientRect();
    const bounds = selected.getBoundingClientRect();
    if (bounds.top < viewport.top) list.scrollTop += bounds.top - viewport.top - 3;
    if (bounds.bottom > viewport.bottom) list.scrollTop += bounds.bottom - viewport.bottom + 3;
  }, [activeId, activeIndex]);

  const openProject = (next: Project) => {
    lastSteps.current = {};
    setProject(next);
    setActiveId(next.steps[0]?.id ?? '');
    setScope('all');
    setSection(next.steps[0] ? sectionForStep(next.steps[0]) : 'prepare');
  };

  async function importProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const incoming = readProject(await file.text());
      openProject(incoming);
      setStatus('Proyecto abierto.');
    } catch {
      setStatus('El archivo no tiene un formato de proyecto compatible.');
    }
  }

  function selectSection(next: Section) {
    setSection(next);
    if (active) lastSteps.current[sectionForStep(active)] = active.id;
    if (next === 'project' || next === 'export' || next === 'structures' || (active && sectionForStep(active) === next)) return;
    const remembered = project.steps.find(step => step.id === lastSteps.current[next]);
    const step = remembered ?? project.steps.find(item => sectionForStep(item) === next);
    if (step) setActiveId(step.id);
  }

  function selectStep(step: Step) {
    setActiveId(step.id);
    if (section !== 'export') setSection(sectionForStep(step));
  }

  function add(moduleId: string) {
    const step = newStep(getModule(moduleId)!, project.steps);
    setProject({ ...project, steps: [...project.steps, step] });
    selectStep(step);
  }

  function addBlock(protocolId: string) {
    const protocol = protocols.find(item => item.id === protocolId);
    if (!protocol) return;
    const steps = addProtocol(project, protocol);
    setProject({ ...project, steps: [...project.steps, ...steps] });
    selectStep(steps[0]);
  }

  function move(offset: number) {
    const steps = [...project.steps];
    [steps[activeIndex], steps[activeIndex + offset]] = [steps[activeIndex + offset], steps[activeIndex]];
    setProject({ ...project, steps });
  }

  function remove() {
    const steps = project.steps.filter(step => step.id !== activeId);
    setProject({ ...project, steps });
    const next = steps[Math.min(activeIndex, steps.length - 1)];
    if (next) selectStep(next);
    else {
      setActiveId('');
      setScope('all');
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(compiled.script);
      setStatus('Script copiado.');
    } catch {
      if (preview.current) {
        const range = document.createRange();
        range.selectNodeContents(preview.current);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setStatus('Texto seleccionado. Usá Ctrl+C o ⌘C para copiar.');
    }
  }

  function loadExample(example: 'solvation' | 'ions' | 'simulation' | 'empty') {
    const hasSteps = project.steps.length > 0 && (project.steps.length > 1 || project.steps[0].moduleId !== 'pdb2gmx'
      || project.steps.some(step => step.block || getModule(step.moduleId)!.fields.some(field => step.values[field.key] !== (field.initial ?? ''))));
    const hasEdits = hasSteps || project.executable !== 'gmx' || Boolean(project.directory || project.gmxlib);
    if (hasEdits && !window.confirm('¿Reemplazar el flujo actual? Podés guardar el proyecto antes.')) return;
    openProject(example === 'simulation' ? simulationExample() : newProject(example));
    setStatus(example === 'empty' ? 'Proyecto nuevo.' : 'Ejemplo cargado con parámetros ilustrativos.');
  }

  return <>
    <header className="workspace-header">
      <div className="masthead">
        <div className="brand"><span className="brand-icon" aria-hidden="true">›_</span><h1>GMX <span>Studio</span></h1></div>
      </div>
      <Ribbon section={section} select={selectSection} loadExample={loadExample}
        open={() => importer.current?.click()}
        save={() => { download('proyecto-gromacs.json', JSON.stringify(project, null, 2) + '\n'); setStatus('Proyecto exportado.'); }}
        addBlock={addBlock} addCommand={add} scope={scope} setScope={setScope}
        hasStep={Boolean(active)} canExport={Boolean(compiled.script)} copy={copy}
        openPdb={() => pdbInput.current?.click()} openIndex={() => indexInput.current?.click()}
        download={() => { download(filename, compiled.script); setStatus('Script exportado.'); }} />
      <input ref={importer} type="file" accept=".json,application/json" hidden onChange={importProject} />
    </header>
    <Inspector visible={section === 'structures'} pdbInput={pdbInput} indexInput={indexInput} />
    <main className="workspace" hidden={section === 'structures'}>
      <aside className="sidebar" aria-label="Pasos del protocolo">
        <section>
          <h2>Protocolo <span className="count">{project.steps.length}</span></h2>
          {project.steps.length === 0 && <p className="muted">Agregá un módulo o comando.</p>}
          <ol ref={stepList} className="steps">
            {project.steps.map((step, index) => <li key={step.id}>
              {step.block && (project.steps[index - 1]?.block?.id !== step.block.id) && <div className="block-label">{step.block.label}</div>}
              <button className={'step ' + (activeId === step.id ? 'active' : '')} aria-current={activeId === step.id ? 'step' : undefined} ref={activeId === step.id ? selectedStep : undefined} onClick={() => selectStep(step)}>
                <span className="ordinal">{index + 1}</span>
                <span><strong>{getModule(step.moduleId)?.title}</strong><code>{step.moduleId}</code></span>
                {full.issues.some(issue => issue.stepId === step.id) && <span className="issue-dot" title="Revisar parámetros" aria-label="Revisar parámetros" />}
              </button>
            </li>)}
          </ol>
        </section>
      </aside>
      <section className="editor" aria-label="Configuración del flujo">
        {section === 'project' && <section className="settings" aria-labelledby="settings-heading">
          <h2 id="settings-heading">Configuración del script</h2>
          <div className="fields">
            {([
              ['executable', 'Ejecutable de GROMACS', 'gmx'],
              ['directory', 'Directorio de trabajo (opcional)', '/home/usuario/simulacion'],
              ['gmxlib', 'GMXLIB (opcional)', '/ruta/a/top'],
            ] as const).map(([key, label, placeholder]) => <div className="field" key={key}>
              <label htmlFor={key}>{label}</label>
              <input id={key} className="path" spellCheck={false} value={project[key]} placeholder={placeholder} onChange={event => setProject({ ...project, [key]: event.target.value })} />
            </div>)}
            <small>Las rutas relativas se resuelven en el directorio de trabajo. Si lo dejás vacío, se usa el directorio desde el que llamás a Bash.</small>
          </div>
        </section>}
        {active && module ? <article className="form-card">
          <header className="form-heading">
            <div><code>{module.imports ? 'Archivos de entrada' : 'gmx ' + module.id}</code><h2>{module.title}</h2>{active.block && <small>{active.block.label}</small>}</div>
            <div className="step-actions">
              <button className="icon" aria-label="Subir paso" title="Subir paso" disabled={activeIndex === 0} onClick={() => move(-1)}>↑</button>
              <button className="icon" aria-label="Bajar paso" title="Bajar paso" disabled={activeIndex === project.steps.length - 1} onClick={() => move(1)}>↓</button>
              <button className="icon remove" aria-label="Quitar paso" title="Quitar paso" onClick={remove}>×</button>
            </div>
          </header>
          <p className="description">{module.description}</p>
          <div className="fields">
            {module.fields.map(field => <StepField key={field.key} field={field} step={active} previous={project.steps.slice(0, activeIndex)} update={step => {
              setProject({ ...project, steps: project.steps.map(item => item.id === step.id ? step : item) });
            }} />)}
          </div>
          {activeIssues.length > 0 && <ul className="errors">{activeIssues.map(issue => <li key={issue.message}>{issue.message}</li>)}</ul>}
        </article> : <p className="empty">Elegí una sección en la barra superior para agregar pasos al protocolo.</p>}
      </section>
      <section className="output" aria-label="Vista previa y exportación">
        <div className="output-heading">
          <div><h2>Script Bash</h2><span className="muted">{filename}</span></div>
          {section !== 'export' && <button className="preview-export" onClick={() => {
            selectSection('export');
            document.getElementById('tab-export')?.focus();
          }}>Exportar</button>}
        </div>
        <p className="output-scope">{scopeOptions.find(([value]) => value === scope)?.[1]}</p>
        <pre ref={preview} tabIndex={0} aria-label="Vista previa Bash">
          {compiled.preview.split('\n').map((line, index, lines) => <span className={line.startsWith('#') ? 'comment' : ''} key={index}>{line}{index < lines.length - 1 && '\n'}</span>)}
        </pre>
        <div className="output-bottom">
          {projectIssues.length > 0 && <ul className="errors">{projectIssues.map(issue => <li key={issue.message}>{issue.message}</li>)}</ul>}
          {scope === 'module' && <p>Las entradas enlazadas a otros módulos tienen que existir al ejecutar este script.</p>}
          {blockedSteps.size > 0 && <p>Revisá los pasos {project.steps.flatMap((step, index) => blockedSteps.has(step.id) ? [index + 1] : []).join(', ')}.</p>}
          <span className={compiled.script ? 'ready' : 'muted'}>{compiled.script ? 'Listo para exportar' : 'Revisá los parámetros del flujo'}</span>
          <p>Para correrlo en tu terminal, usá <code>bash {filename}</code>.</p>
        </div>
      </section>
    </main>
    <footer className="footer" aria-live="polite" hidden={section === 'structures'}>{status || (storageFailed ? 'Guardá el proyecto como JSON para conservarlo.' : '')}</footer>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
