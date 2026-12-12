import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { compile } from './compiler.ts';
import { getModule, modules } from './modules/index.ts';
import type { Field } from './modules/types.ts';
import { applyInputTopology, newProject, newStep, readProject, type Project, type Step } from './project.ts';
import { addProtocol, protocols, simulationExample, type ExportScope } from './protocol.ts';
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
  const [scope, setScope] = useState<ExportScope>('all');
  const [status, setStatus] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const importer = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLPreElement>(null);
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

  const openProject = (next: Project) => {
    setProject(next);
    setActiveId(next.steps[0]?.id ?? '');
    setScope('all');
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

  function add(moduleId: string) {
    const step = newStep(getModule(moduleId)!, project.steps);
    setProject({ ...project, steps: [...project.steps, step] });
    setActiveId(step.id);
  }

  function addBlock(protocolId: string) {
    const protocol = protocols.find(item => item.id === protocolId);
    if (!protocol) return;
    const steps = addProtocol(project, protocol);
    setProject({ ...project, steps: [...project.steps, ...steps] });
    setActiveId(steps[0].id);
  }

  function move(offset: number) {
    const steps = [...project.steps];
    [steps[activeIndex], steps[activeIndex + offset]] = [steps[activeIndex + offset], steps[activeIndex]];
    setProject({ ...project, steps });
  }

  function remove() {
    const steps = project.steps.filter(step => step.id !== activeId);
    setProject({ ...project, steps });
    setActiveId(steps[Math.min(activeIndex, steps.length - 1)]?.id ?? '');
    if (!steps.length) setScope('all');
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
    <header className="masthead">
      <div className="brand"><span className="brand-icon" aria-hidden="true">›_</span><div><h1>GROMACS <span>Script Studio</span></h1><p>Constructor de flujos Bash</p></div></div>
      <div className="toolbar">
        <button className="plain" onClick={() => loadExample('empty')}>Nuevo</button>
        <label className="example-picker">
          <select aria-label="Cargar ejemplo" value="" onChange={event => {
            const option = event.target.value;
            if (option === 'solvation' || option === 'ions' || option === 'simulation') loadExample(option);
          }}>
            <option value="" disabled>Cargar ejemplo</option>
            <option value="solvation">Proteína y caja solvatada</option>
            <option value="ions">Preparación con iones</option>
            <option value="simulation">Preparación y simulación</option>
          </select>
        </label>
        <button onClick={() => importer.current?.click()}>Abrir proyecto</button>
        <button onClick={() => { download('proyecto-gromacs.json', JSON.stringify(project, null, 2) + '\n'); setStatus('Proyecto exportado.'); }}>Guardar proyecto</button>
        <input ref={importer} type="file" accept=".json,application/json" hidden onChange={importProject} />
      </div>
    </header>
    <main className="workspace">
      <aside className="sidebar" aria-label="Flujo y catálogo">
        <section>
          <h2>Flujo <span className="count">{project.steps.length}</span></h2>
          {project.steps.length === 0 && <p className="muted">Agregá un módulo o comando.</p>}
          <ol className="steps">
            {project.steps.map((step, index) => <li key={step.id}>
              {step.block && (project.steps[index - 1]?.block?.id !== step.block.id) && <div className="block-label">{step.block.label}</div>}
              <button className={'step ' + (activeId === step.id ? 'active' : '')} aria-current={activeId === step.id ? 'step' : undefined} onClick={() => setActiveId(step.id)}>
                <span className="ordinal">{index + 1}</span>
                <span><strong>{getModule(step.moduleId)?.title}</strong><code>{step.moduleId}</code></span>
                {full.issues.some(issue => issue.stepId === step.id) && <span className="issue-dot" title="Revisar parámetros" aria-label="Revisar parámetros" />}
              </button>
            </li>)}
          </ol>
        </section>
        <section className="catalog">
          <h2>Agregar al flujo</h2>
          <select aria-label="Agregar módulo de protocolo" className="protocol-picker" value="" onChange={event => addBlock(event.target.value)}>
            <option value="" disabled>Módulo de protocolo</option>
            {protocols.map(protocol => <option key={protocol.id} value={protocol.id}>{protocol.title}</option>)}
          </select>
          <details className="command-list">
          <summary>Comandos individuales</summary>
          {modules.map(module => <button key={module.id} onClick={() => add(module.id)}>
            <span>{module.title}<code>{module.id}</code></span><span className="plus" aria-hidden="true">+</span>
          </button>)}
          </details>
        </section>
      </aside>
      <section className="editor" aria-label="Configuración del flujo">
        <details className="settings">
          <summary>Configuración del script</summary>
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
        </details>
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
        </article> : <p className="empty">Seleccioná un comando del catálogo para empezar.</p>}
      </section>
      <section className="output" aria-label="Vista previa y exportación">
        <div className="output-heading">
          <div><h2>Script Bash</h2><span className="muted">{filename}</span></div>
          <button disabled={!compiled.script} onClick={copy}>Copiar</button>
        </div>
        <div className="scope-picker">
          <label htmlFor="scope">Exportar</label>
          <select id="scope" value={scope} onChange={event => setScope(event.target.value as ExportScope)}>
            <option value="all">Protocolo completo</option>
            <option value="module" disabled={!active}>Módulo seleccionado</option>
            <option value="branch" disabled={!active}>Módulo y dependencias</option>
          </select>
        </div>
        <pre ref={preview} tabIndex={0} aria-label="Vista previa Bash">
          {compiled.preview.split('\n').map((line, index, lines) => <span className={line.startsWith('#') ? 'comment' : ''} key={index}>{line}{index < lines.length - 1 && '\n'}</span>)}
        </pre>
        <div className="output-bottom">
          {projectIssues.length > 0 && <ul className="errors">{projectIssues.map(issue => <li key={issue.message}>{issue.message}</li>)}</ul>}
          {scope === 'module' && <p>Las entradas enlazadas a otros módulos tienen que existir al ejecutar este script.</p>}
          {blockedSteps.size > 0 && <p>Revisá los pasos {project.steps.flatMap((step, index) => blockedSteps.has(step.id) ? [index + 1] : []).join(', ')}.</p>}
          <div className="export-row">
            <span className={compiled.script ? 'ready' : 'muted'}>{compiled.script ? 'Listo para exportar' : 'Revisá los parámetros del flujo'}</span>
            <button className="primary" disabled={!compiled.script} onClick={() => { download(filename, compiled.script); setStatus('Script exportado.'); }}>Descargar .sh</button>
          </div>
          <p>Para correrlo en tu terminal, usá <code>bash {filename}</code>.</p>
        </div>
      </section>
    </main>
    <footer className="footer" aria-live="polite">{status || (storageFailed ? 'Guardá el proyecto como JSON para conservarlo.' : '')}</footer>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
