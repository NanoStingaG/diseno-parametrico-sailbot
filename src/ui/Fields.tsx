import { useState, type ReactNode } from 'react'
import type { Field, Group } from './params'
import { NumberField } from './NumberField'
import { getPath, setPath } from '../core/path'
import type { Design } from '../core/types'
import { foilFamilyName } from '../core/profile'
import { resolveHullModel } from '../core/hull'

/** Perfil NACA simétrico (sin perfil cargado o con nombre NACA 00xx): su espesor se puede cambiar. */
export function isNacaSymmetric(d: Design) {
  return !d.sailProfile || d.sailProfile.length <= 10 || /naca\s*00\d\d/i.test(d.sail.profileName)
}

/** Campos que no aplican con el estado actual del diseño (tampoco se ofrecen al optimizador). */
export function isDisabled(d: Design, path: string) {
  if (path.startsWith('bulb.') && path !== 'bulb.enabled') return !d.bulb.enabled
  if (path.startsWith('hull.')) return !!resolveHullModel(d.hull)
  if (path === 'ama.targetVolume') return !d.ama.volumeMode
  if (path === 'ama.B.q2') return d.ama.volumeMode
  if (path.startsWith('keel.kink.') && path !== 'keel.kink.enabled') return !d.keel.kink?.enabled || (path === 'keel.kink.thickness' && d.keel.family === 'custom')
  if (path === 'keel.tipThickness') return d.keel.family === 'custom'
  if (path === 'sail.thickness') return !isNacaSymmetric(d)
  if (path === 'keel.thickness') return d.keel.family === 'custom'
  if (path === 'rudder.thickness') return d.rudder.family === 'custom'
  if (path === 'numeric.sailChord' || path === 'numeric.tailChord') return d.numeric.aeroMethod !== 'vlm'
  return false
}

/** Cambios que arrastran otros: el espesor de un NACA 00xx renombra el perfil y descarta sus puntos. */
function applyField(d: Design, path: string, v: unknown): Design {
  const out = setPath(d, path, v)
  if (path === 'sail.thickness') {
    const t = Number(v)
    return { ...out, sail: { ...out.sail, profileName: `NACA 00${String(Math.round(t * 100)).padStart(2, '0')}` }, sailProfile: undefined }
  }
  for (const k of ['keel', 'rudder'] as const) {
    const f = out[k]
    if (path === `${k}.thickness` || path === `${k}.family`) {
      // un perfil cargado sólo se elige si hay uno; las familias NACA toman su nombre del espesor
      if (f.family === 'custom' && !(f.profile && f.profile.length >= 10)) return d
      if (f.family !== 'custom') return { ...out, [k]: { ...f, profileName: foilFamilyName(f.family, f.thickness) } }
      return { ...out, [k]: { ...f, profileName: f.customName || 'Perfil cargado', thickness: f.customThickness ?? f.thickness } }
    }
  }
  return out
}

/** Campos que se ocultan (consigna del modo de manejo que no está activo). */
function isHidden(d: Design, path: string) {
  return (path === 'control.alpha' && d.control.mode !== 'alpha') || (path === 'tail.angle' && d.control.mode !== 'tail')
}

export function FieldView({ f, design, onChange }: { f: Field; design: Design; onChange: (d: Design) => void }) {
  const set = (v: unknown) => onChange(applyField(design, f.path, v))
  if (isHidden(design, f.path)) return null
  if (f.kind === 'number')
    return (
      <NumberField
        label={f.label}
        unit={f.unit}
        value={Number(getPath(design, f.path)) / (f.factor ?? 1)}
        min={f.min}
        max={f.max}
        step={f.step}
        help={f.help}
        disabled={isDisabled(design, f.path)}
        onChange={(v) => set(v * (f.factor ?? 1))}
      />
    )
  if (f.kind === 'bool')
    return (
      <label className="field check" title={f.help}>
        <input type="checkbox" checked={Boolean(getPath(design, f.path))} disabled={isDisabled(design, f.path)} onChange={(e) => set(e.target.checked)} />
        <span>{f.label}</span>
      </label>
    )
  return (
    <label className="field" title={f.help}>
      <span className="field-label">{f.label}</span>
      <select value={String(getPath(design, f.path))} onChange={(e) => set(e.target.value)}>
        {f.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

const OPEN_KEY = 'sailbot-closed-groups'

function readClosed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

/** Grupo de parámetros desplegable; recuerda en el navegador los grupos plegados. */
export function GroupCard({ g, design, onChange, children }: { g: Group; design: Design; onChange: (d: Design) => void; children?: ReactNode }) {
  const [open, setOpen] = useState(() => !readClosed().includes(g.id))
  const toggle = (o: boolean) => {
    setOpen(o)
    try {
      const c = new Set(readClosed())
      if (o) c.delete(g.id)
      else c.add(g.id)
      localStorage.setItem(OPEN_KEY, JSON.stringify([...c]))
    } catch {
      /* sin almacenamiento */
    }
  }
  return (
    <details className="card group-card" open={open} onToggle={(e) => toggle((e.currentTarget as HTMLDetailsElement).open)} data-group={g.id}>
      <summary>
        <h2>{g.title}</h2>
        <span className="count">{g.fields.length} parámetros</span>
      </summary>
      {g.note && <p className="hint">{g.note}</p>}
      {g.fields.map((f) => (
        <FieldView key={f.path} f={f} design={design} onChange={onChange} />
      ))}
      {children}
    </details>
  )
}

/** Abre o cierra todos los grupos de una ventana. */
export function setAllGroups(root: HTMLElement | null, open: boolean) {
  root?.querySelectorAll('details.group-card').forEach((d) => {
    ;(d as HTMLDetailsElement).open = open
  })
}
