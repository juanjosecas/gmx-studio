import { useEffect, useMemo, useRef, useState } from 'react';
import type { Atom } from './formats.ts';

const initialView = { yaw: -.6, pitch: .35, zoom: 1 };
const palette: Record<string, string> = { C: '#bdd3d8', N: '#81aaff', O: '#ff8877', S: '#ffd275', P: '#f7a15d', H: '#e6edf0' };

function sample<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  return Array.from({ length: count }, (_, index) => items[Math.round(index * (items.length - 1) / (count - 1))]);
}

export function Viewer({ atoms, selection }: { atoms: readonly Atom[]; selection?: readonly Atom[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [view, setView] = useState(initialView);
  const [centerSelection, setCenterSelection] = useState(false);
  const selected = useMemo(() => new Set(selection?.map(atom => atom.position)), [selection]);
  const focused = Boolean(centerSelection && selection?.length);
  const points = useMemo(() => {
    if (!selection?.length) return sample(atoms, 10000);
    const foreground = sample(selection, focused ? 10000 : 3500);
    return focused ? foreground : [...sample(atoms, 6500).filter(atom => !selected.has(atom.position)), ...foreground];
  }, [atoms, focused, selected, selection]);
  const bounds = useMemo(() => {
    const group = focused ? selection! : atoms;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const { x, y, z } of group) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      maxZ = Math.max(maxZ, z);
    }
    return {
      x: minX + (maxX - minX) / 2, y: minY + (maxY - minY) / 2, z: minZ + (maxZ - minZ) / 2,
      diameter: Math.max(1, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ)),
    };
  }, [atoms, focused, selection]);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context || !canvas.current) return;
    const { width, height } = canvas.current;
    const scale = Math.min(width, height) * .82 * view.zoom / bounds.diameter;
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const projected = points.map(atom => {
      const x = atom.x - bounds.x, y = atom.y - bounds.y, z = atom.z - bounds.z;
      const nextZ = z * cy - x * sy;
      return { atom, x: (x * cy + z * sy) * scale + width / 2, y: height / 2 - (y * cp - nextZ * sp) * scale, depth: y * sp + nextZ * cp };
    }).sort((a, b) => a.depth - b.depth);

    context.clearRect(0, 0, width, height);
    const radius = points.length < 800 ? 3 : 1.7;
    for (const point of projected) {
      const highlighted = selected.has(point.atom.position);
      context.fillStyle = highlighted ? '#ffcd79' : palette[point.atom.element.toUpperCase()] ?? '#b8bcca';
      context.globalAlpha = selected.size && !highlighted ? .33 : 1;
      context.beginPath();
      context.arc(point.x, point.y, highlighted ? radius + .7 : radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }, [bounds, points, selected, view]);

  function zoom(factor: number) {
    setView(current => ({ ...current, zoom: Math.min(12, Math.max(.3, current.zoom * factor)) }));
  }

  const poolSize = focused ? selection!.length : atoms.length;
  return <>
    <canvas ref={canvas} width={760} height={440} tabIndex={0} className="atom-viewer"
      aria-label="Vista molecular por átomos. Usá las flechas para girar."
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMove={event => {
        if (!drag.current) return;
        const dx = event.clientX - drag.current.x, dy = event.clientY - drag.current.y;
        drag.current = { x: event.clientX, y: event.clientY };
        setView(current => ({ ...current, yaw: current.yaw + dx * .012, pitch: current.pitch + dy * .012 }));
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const directions: Record<string, [number, number]> = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15] };
        const move = directions[event.key];
        if (!move) return;
        event.preventDefault();
        setView(current => ({ ...current, yaw: current.yaw + move[0], pitch: current.pitch + move[1] }));
      }} />
    <div className="viewer-tools">
      <button onClick={() => zoom(.8)} aria-label="Alejar">−</button>
      <button onClick={() => zoom(1.25)} aria-label="Acercar">+</button>
      <button onClick={() => setView(initialView)}>Restablecer vista</button>
      <label><input type="checkbox" checked={focused} disabled={!selection?.length} onChange={event => {
        setCenterSelection(event.target.checked);
        setView(initialView);
      }} /> Aislar selección</label>
    </div>
    <small>Arrastrá o usá las flechas para girar. La selección se resalta en ámbar.</small>
    {points.length < poolSize && <small>Muestra visual de {points.length.toLocaleString('es-AR')} de {poolSize.toLocaleString('es-AR')} registros atómicos.</small>}
  </>;
}
