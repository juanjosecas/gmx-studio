import type { KeyboardEvent, ReactNode } from 'react';
import { getModule } from './modules/index.ts';
import { protocols, type ExportScope } from './protocol.ts';
import type { Step } from './project.ts';

const tabs = [
  { id: 'project', label: 'Proyecto' },
  { id: 'structures', label: 'Estructuras' },
  { id: 'prepare', label: 'Preparación' },
  { id: 'simulate', label: 'Simulación' },
  { id: 'analyze', label: 'Análisis' },
  { id: 'export', label: 'Exportar' },
] as const;

export type Section = (typeof tabs)[number]['id'];
type Example = 'solvation' | 'ions' | 'simulation' | 'empty';
type CatalogSection = 'prepare' | 'simulate' | 'analyze';

const catalog = {
  prepare: {
    groups: [
      { label: 'Estructura', actions: [['import', 'Importar sistema'], ['protein', 'Parametrizar']] },
      { label: 'Sistema', actions: [['box', 'Definir caja'], ['solvation', 'Solvatar'], ['ions', 'Agregar iones']] },
    ],
    commands: ['import-system', 'pdb2gmx', 'editconf', 'solvate', 'genion'],
  },
  simulate: {
    groups: [
      { label: 'Etapas', actions: [['em', 'Minimización'], ['nvt', 'NVT'], ['npt', 'NPT'], ['md', 'Producción']] },
      { label: 'Continuación', actions: [['resume', 'Reanudar'], ['extend', 'Extender TPR y reanudar']] },
    ],
    commands: ['grompp', 'mdrun', 'convert-tpr'],
  },
  analyze: {
    groups: [
      { label: 'Trayectoria', actions: [['trajectory', 'Procesar trayectoria']] },
      { label: 'Mediciones', actions: [['rmsd', 'RMSD'], ['rmsf', 'RMSF'], ['energy', 'Energías']] },
    ],
    commands: ['trjconv', 'rms', 'rmsf', 'energy'],
  },
} as const;

export const scopeOptions = [
  ['all', 'Protocolo completo'],
  ['module', 'Módulo seleccionado'],
  ['branch', 'Módulo y dependencias'],
] as const;

export function sectionForStep(step: Step): CatalogSection {
  // The same grompp command also runs inside the ion-preparation module.
  if (step.block?.label === protocols.find(protocol => protocol.id === 'ions')?.title) return 'prepare';
  if (catalog.simulate.commands.some(command => command === step.moduleId)) return 'simulate';
  if (catalog.analyze.commands.some(command => command === step.moduleId)) return 'analyze';
  return 'prepare';
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return <div className="ribbon-group" role="group" aria-label={label}>
    <div className="ribbon-actions">{children}</div>
    <span className="group-label" aria-hidden="true">{label}</span>
  </div>;
}

function AddAction({ label, onClick }: { label: string; onClick: () => void }) {
  return <button className="ribbon-add" onClick={onClick}><span aria-hidden="true">+</span>{label}</button>;
}

export function Ribbon({ section, select, loadExample, open, save, addBlock, addCommand, scope, setScope,
  hasStep, canExport, copy, download, openPdb, openIndex }: {
  section: Section;
  select: (section: Section) => void;
  loadExample: (example: Example) => void;
  open: () => void;
  save: () => void;
  addBlock: (id: string) => void;
  addCommand: (id: string) => void;
  scope: ExportScope;
  setScope: (scope: ExportScope) => void;
  hasStep: boolean;
  canExport: boolean;
  copy: () => void;
  download: () => void;
  openPdb: () => void;
  openIndex: () => void;
}) {
  function navigate(event: KeyboardEvent, index: number) {
    const offsets = { ArrowLeft: -1, ArrowRight: 1, Home: -index, End: tabs.length - 1 - index };
    const offset = offsets[event.key as keyof typeof offsets];
    if (offset === undefined) return;
    event.preventDefault();
    const next = tabs[(index + offset + tabs.length) % tabs.length].id;
    select(next);
    document.getElementById('tab-' + next)?.focus();
  }

  const activeCatalog = section === 'prepare' || section === 'simulate' || section === 'analyze' ? catalog[section] : null;

  return <div className="ribbon">
    <div className="ribbon-tabs" role="tablist" aria-label="Secciones">
      {tabs.map(({ id, label }, index) => <button key={id} id={'tab-' + id} type="button" role="tab"
        aria-selected={section === id} aria-controls={'ribbon-' + id} tabIndex={section === id ? 0 : -1}
        onClick={() => select(id)} onKeyDown={event => navigate(event, index)}>{label}</button>)}
    </div>
    {tabs.map(({ id }) => <div key={id} id={'ribbon-' + id} role="tabpanel" aria-labelledby={'tab-' + id}
      className="ribbon-panel" hidden={section !== id}>
      {section === id && <>
        {id === 'project' && <>
          <Group label="Archivo">
            <button onClick={() => loadExample('empty')}>Nuevo</button>
            <button onClick={open}>Abrir JSON</button>
            <button onClick={save}>Guardar JSON</button>
          </Group>
          <Group label="Plantillas">
            <select aria-label="Cargar ejemplo" value="" onChange={event => loadExample(event.target.value as Example)}>
              <option value="" disabled>Cargar ejemplo</option>
              <option value="solvation">Proteína y caja solvatada</option>
              <option value="ions">Preparación con iones</option>
              <option value="simulation">Preparación y simulación</option>
            </select>
          </Group>
        </>}
        {id === 'structures' && <Group label="Archivos de estructura">
          <button onClick={openPdb}>Cargar PDB</button>
          <button onClick={openIndex}>Cargar índice NDX</button>
        </Group>}
        {activeCatalog && <>
          {activeCatalog.groups.map(group => <Group key={group.label} label={group.label}>
            {group.actions.map(([protocol, label]) => <AddAction key={protocol} label={label} onClick={() => addBlock(protocol)} />)}
          </Group>)}
          <Group label="Avanzado">
            <select aria-label="Agregar comando individual" value="" onChange={event => addCommand(event.target.value)}>
              <option value="" disabled>Comando individual</option>
              {activeCatalog.commands.map(command => <option key={command} value={command}>
                {command === 'import-system' ? getModule(command)?.title : command + ' · ' + getModule(command)?.title}
              </option>)}
            </select>
          </Group>
        </>}
        {id === 'export' && <>
          <Group label="Alcance del script">
            <select aria-label="Alcance del script" value={scope} onChange={event => setScope(event.target.value as ExportScope)}>
              {scopeOptions.map(([value, label]) => <option key={value} value={value} disabled={value !== 'all' && !hasStep}>{label}</option>)}
            </select>
          </Group>
          <Group label="Script Bash">
            <button disabled={!canExport} onClick={copy}>Copiar Bash</button>
            <button className="primary" disabled={!canExport} onClick={download}>Descargar .sh</button>
          </Group>
        </>}
      </>}
    </div>)}
  </div>;
}
