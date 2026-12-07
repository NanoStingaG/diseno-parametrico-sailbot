import { useRef, useState } from 'react'
import { GROUPS } from './params'
import { GroupCard, setAllGroups } from './Fields'
import { Results } from './Results'
import type { AnalysisView } from '../core/view'
import type { Design, Polar2D } from '../core/types'
import { nacaSymmetric, parsePolarCsv, parseSelig } from '../core/profile'
import { isNacaSymmetric } from './Fields'
import { HULL_MODELS, makeHull, hullTotalVolume, resolveHullModel } from '../core/hull'
import { MICRO_RUTA_ID, MICRO_RUTA_KEEL } from '../core/data/cascoMicroRuta'
import { guessFrame, importMesh, parseObj, parseStl, splitShells, UNIT_OPTIONS, type MeshFrame, type Shell } from '../core/meshHull'
import { foilFamilyName } from '../core/profile'

export function ParamsWindow({ design, onChange, view, busy }: { design: Design; onChange: (d: Design) => void; view: AnalysisView | null; busy: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div className="window with-side">
      <div>
        <div className="toolbar">
          <button className="btn small" onClick={() => setAllGroups(ref.current, true)}>
            Desplegar todos
          </button>
          <button className="btn small" onClick={() => setAllGroups(ref.current, false)}>
            Plegar todos
          </button>
          <span className="hint">Pulsa el título de un grupo para desplegarlo o cerrarlo.</span>
        </div>
      <div className="cards masonry" ref={ref}>
        {GROUPS.map((g) => (
          <GroupCard key={g.id} g={g} design={design} onChange={onChange}>
            {g.id === 'hull' && <HullModelLoader design={design} onChange={onChange} />}
            {g.id === 'sail' && <ProfileLoader design={design} onChange={onChange} />}
            {(g.id === 'keel' || g.id === 'rudder') && <AppendageProfileLoader which={g.id} design={design} onChange={onChange} />}
          </GroupCard>
        ))}
      </div>
      </div>
      <aside className="side">
        <Results v={view} busy={busy} compact />
      </aside>
    </div>
  )
}

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsText(file)
  })

export function ProfileLoader({ design, onChange }: { design: Design; onChange: (d: Design) => void }) {
  const [msg, setMsg] = useState('')
  const polars = design.sailPolars ?? []
  const setPolars = (p: Polar2D[]) => onChange({ ...design, sailPolars: p.length ? p : undefined })
  return (
    <div className="loader">
      <div className="loader-row">
        <span>
          Perfil: <b>{design.sail.profileName}</b> (t/c {(design.sail.thickness * 100).toFixed(1)} %)
        </span>
      </div>
      <div className="loader-row">
        <label className="btn small">
          Cargar perfil .dat
          <input
            type="file"
            accept=".dat,.txt"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              const p = parseSelig(await readFile(f))
              if (!p) return setMsg('No se pudo leer el fichero de coordenadas (formato Selig o Lednicer).')
              onChange({ ...design, sail: { ...design.sail, profileName: p.name || f.name, thickness: p.thickness }, sailProfile: p.points })
              setMsg(`Perfil cargado: espesor ${(p.thickness * 100).toFixed(1)} %. Sus polares se calculan con el método de paneles 2D si no cargas polares.`)
            }}
          />
        </label>
        <button
          className="btn small"
          onClick={() => {
            onChange({ ...design, sail: { ...design.sail, profileName: 'NACA 0012', thickness: 0.12 }, sailProfile: nacaSymmetric(0.12) })
            setMsg('Perfil NACA 0012: se usa la tabla de polares de XFOIL incluida. Cambia el espesor arriba para otro NACA 00xx.')
          }}
        >
          NACA 0012
        </button>
      </div>
      <div className="loader-row">
        <label className="btn small">
          Cargar polares XFOIL / CSV
          <input
            type="file"
            accept=".csv,.txt,.dat,.pol"
            multiple
            hidden
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ''
              const added: Polar2D[] = []
              const bad: string[] = []
              for (const f of files) {
                const p = parsePolarCsv(await readFile(f), f.name)
                if (p) added.push(p)
                else bad.push(f.name)
              }
              if (added.length) setPolars([...polars, ...added])
              setMsg(
                `${added.length} polar(es) cargada(s).` +
                  (added.some((p) => !p.reynolds) ? ' Indica el Reynolds de las que no lo traen.' : '') +
                  (bad.length ? ` No se pudieron leer: ${bad.join(', ')} (hacen falta columnas alpha, CL, CD).` : ''),
              )
            }}
          />
        </label>
        {polars.length > 0 && (
          <button className="btn small" onClick={() => setPolars([])}>
            Quitar todas
          </button>
        )}
      </div>
      {polars.length > 0 && (
        <table className="table compact">
          <thead>
            <tr>
              <th>Polar</th>
              <th>Reynolds</th>
              <th>Puntos</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {polars.map((p, i) => (
              <tr key={i}>
                <td>{p.name ?? `Polar ${i + 1}`}</td>
                <td>
                  <input
                    className="re-input"
                    type="number"
                    step={1000}
                    value={p.reynolds ?? ''}
                    placeholder="Re"
                    onChange={(e) => setPolars(polars.map((q, j) => (j === i ? { ...q, reynolds: Number(e.target.value) || undefined } : q)))}
                  />
                </td>
                <td>{p.points.length}</td>
                <td>
                  <button className="btn tiny" title="Quitar" onClick={() => setPolars(polars.filter((_, j) => j !== i))}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="hint">
        {polars.length > 0
          ? 'Se usan las polares cargadas, interpoladas en log(Re) para el Reynolds de cada franja.'
          : isNacaSymmetric(design)
            ? Math.abs(design.sail.thickness - 0.12) < 1e-3
              ? 'Sin polares cargadas: tabla XFOIL del NACA 0012 (10 Reynolds, Ncrit 9), con post-pérdida de placa plana hasta 90°.'
              : `Sin polares cargadas: tabla XFOIL del NACA 0012 corregida al ${(design.sail.thickness * 100).toFixed(1)} % de espesor con la diferencia del método de paneles 2D entre ambos espesores.`
            : 'Sin polares cargadas: polares calculadas con el método de paneles 2D con capa límite.'}{' '}
        {design.numeric.polarSource === 'panel' && 'La ventana Resolución fuerza ahora el método de paneles 2D.'} {msg}
      </div>
    </div>
  )
}

/** Perfil de la quilla o del timón: nombre y carga de un .dat (el dibujo está en Curvas de diseño). */
export function AppendageProfileLoader({ which, design, onChange }: { which: 'keel' | 'rudder'; design: Design; onChange: (d: Design) => void }) {
  const [msg, setMsg] = useState('')
  const f = design[which]
  const where = which === 'keel' ? 'la quilla' : 'el timón'
  return (
    <div className="loader">
      <div className="loader-row">
        <span>
          Perfil de {where}: <b>{f.profileName}</b> (t/c {(f.thickness * 100).toFixed(1)} %{f.sweep ? `, flecha ${f.sweep.toFixed(0)}°` : ''})
        </span>
      </div>
      <div className="loader-row">
        <label className="btn small">
          Cargar perfil .dat
          <input
            type="file"
            accept=".dat,.txt"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              const p = parseSelig(await readFile(file))
              if (!p) return setMsg('No se pudo leer el fichero de coordenadas (formato Selig o Lednicer).')
              const name = p.name || file.name
              onChange({ ...design, [which]: { ...f, family: 'custom', profile: p.points, customName: name, customThickness: p.thickness, profileName: name, thickness: p.thickness } })
              setMsg(`Perfil cargado: espesor ${(p.thickness * 100).toFixed(1)} %. Sus polares se calculan con el método de paneles 2D.`)
            }}
          />
        </label>
      </div>
      <div className="hint">
        {f.family === 'naca00' && design.numeric.polarSource !== 'panel'
          ? Math.abs(f.thickness - 0.12) < 1e-3
            ? 'Polares: tabla XFOIL del NACA 0012.'
            : `Polares: tabla XFOIL del NACA 0012 corregida al ${(f.thickness * 100).toFixed(1)} % con el método de paneles 2D.`
          : 'Polares: método de paneles 2D con capa límite (se calculan al cambiar el perfil, tarda unos segundos).'}{' '}
        {msg}
      </div>
    </div>
  )
}

/** Aplica a la orza los parámetros sacados de un modelo 3D (perfil NACA de la familia detectada). */
function withKeel(design: Design, k: Partial<Design['keel']>): Design {
  const keel = { ...design.keel, ...k, kink: { ...design.keel.kink!, ...(k.kink ?? {}) } }
  if (keel.family !== 'custom') keel.profileName = foilFamilyName(keel.family, keel.thickness)
  return { ...design, keel }
}

/** Casco central: modelo 3D incluido, OBJ / STL cargado o forma paramétrica. */
export function HullModelLoader({ design, onChange }: { design: Design; onChange: (d: Design) => void }) {
  const [msg, setMsg] = useState('')
  const [mesh, setMesh] = useState<{ shells: Shell[]; frame: MeshFrame; name: string } | null>(null)
  const [withOrza, setWithOrza] = useState(true)
  const model = resolveHullModel(design.hull)
  const builtIn = typeof design.hull.model === 'string'
  const info = model
    ? (() => {
        const h = makeHull('c', design.hull, 0, 0, 0)
        let B = 0
        for (let i = 0; i <= 200; i++) B = Math.max(B, h.B((i / 200) * model.L))
        return { L: model.L, B, D: Math.max(...model.zTop), V: hullTotalVolume(h, 160) }
      })()
    : null
  const apply = (m: { shells: Shell[]; frame: MeshFrame; name: string }, orza: boolean) => {
    const r = importMesh(m.shells, m.frame, m.name)
    let d: Design = { ...design, hull: { ...design.hull, model: r.hull, L: r.hull.L } }
    if (orza && r.keel) d = withKeel(d, r.keel)
    onChange(d)
    setMsg(
      `${m.name}: ${m.shells.length} pieza(s); casco de ${r.info.L.toFixed(3)} × ${r.info.B.toFixed(3)} × ${r.info.D.toFixed(3)} m y ${(r.info.volume * 1000).toFixed(1)} L hasta cubierta. ` +
        (r.keel ? (orza ? `Orza tomada del modelo (${r.keel.kink?.enabled ? 'dos tramos' : 'un tramo'}, calado ${r.keel.span?.toFixed(3)} m).` : 'La orza del modelo no se ha tomado.') : 'No se ha encontrado una orza como pieza aparte.') +
        ' Comprueba las vistas: si la proa o el fondo salen al revés, cámbialos abajo.',
    )
  }
  const setFrame = (f: Partial<MeshFrame>) => {
    if (!mesh) return
    const m = { ...mesh, frame: { ...mesh.frame, ...f } }
    setMesh(m)
    apply(m, withOrza)
  }
  return (
    <div className="loader">
      <div className="loader-row">
        <span>
          {model ? (
            <>
              Modelo 3D: <b>{model.name}</b> ({info!.L.toFixed(3)} × {info!.B.toFixed(3)} m, puntal {info!.D.toFixed(3)} m, {(info!.V * 1000).toFixed(1)} L hasta cubierta)
            </>
          ) : (
            <>
              Casco <b>paramétrico</b>
            </>
          )}
        </span>
      </div>
      <div className="loader-row">
        <button
          className="btn small"
          disabled={builtIn && design.hull.model === MICRO_RUTA_ID}
          onClick={() => {
            onChange(withKeel({ ...design, hull: { ...design.hull, model: MICRO_RUTA_ID, L: HULL_MODELS[MICRO_RUTA_ID].L } }, MICRO_RUTA_KEEL))
            setMesh(null)
            setMsg('Casco y orza del modelo «Casco con Orza_Micro_Ruta».')
          }}
        >
          Casco y orza Micro Ruta
        </button>
        <label className="btn small">
          Cargar OBJ / STL
          <input
            type="file"
            accept=".obj,.stl"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                const m = /\.stl$/i.test(file.name) ? parseStl(await file.arrayBuffer()) : parseObj(await file.text())
                const shells = splitShells(m).filter((s) => s.tris.length >= 36)
                if (!shells.length) return setMsg('El fichero no tiene triángulos.')
                const next = { shells, frame: guessFrame(shells), name: file.name.replace(/\.(obj|stl)$/i, '') }
                setMesh(next)
                apply(next, withOrza)
              } catch {
                setMsg('No se pudo leer el fichero (OBJ de texto o STL binario / de texto).')
              }
            }}
          />
        </label>
        <button
          className="btn small"
          disabled={!model}
          onClick={() => {
            onChange({ ...design, hull: { ...design.hull, model: null } })
            setMesh(null)
            setMsg('Casco paramétrico: edita sus medidas arriba.')
          }}
        >
          Paramétrico
        </button>
      </div>
      <label className="field check">
        <input type="checkbox" checked={withOrza} onChange={(e) => setWithOrza(e.target.checked)} />
        <span>Al cargar, tomar también la orza si el modelo la trae como pieza aparte</span>
      </label>
      {mesh && (
        <div className="loader-row">
          <label>
            Unidades{' '}
            <select value={mesh.frame.scale} onChange={(e) => setFrame({ scale: Number(e.target.value) })}>
              {UNIT_OPTIONS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </label>
          <button className="btn small" onClick={() => setFrame({ bow: mesh.frame.bow === 1 ? -1 : 1 })}>
            Invertir proa-popa
          </button>
          <button className="btn small" onClick={() => setFrame({ up: mesh.frame.up === 1 ? -1 : 1 })}>
            Invertir arriba-abajo
          </button>
        </div>
      )}
      <div className="hint">
        La malla se corta en {model ? model.x.length : 61} cuadernas; la eslora, la manga y el puntal salen del modelo. La orza ha de ser una pieza
        separada del casco en el fichero. {!builtIn && model ? 'El modelo cargado se guarda con el diseño (JSON y enlace).' : ''} {msg}
      </div>
    </div>
  )
}
