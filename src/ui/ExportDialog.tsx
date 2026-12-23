import { useEffect, useRef, useState } from 'react'
import { downloadCsv, fileBase } from './io'
import { exportFiles, type ExportGroup } from './exports'

/** Ventana para elegir qué resultados se exportan a CSV. Al abrirse está marcado todo lo que hay calculado. */
export function ExportDialog({ groups, designName, onClose, onDone }: { groups: ExportGroup[]; designName: string; onClose: () => void; onDone: (files: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const allRef = useRef<HTMLInputElement>(null)
  const available = groups.flatMap((g) => g.items).filter((it) => it.rows)
  const [sel, setSel] = useState<Set<string>>(() => new Set(available.map((it) => it.id)))
  const [single, setSingle] = useState(false)
  const chosen = available.filter((it) => sel.has(it.id))
  const all = available.length > 0 && chosen.length === available.length

  useEffect(() => {
    const d = ref.current
    d?.showModal()
    return () => d?.close()
  }, [])
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = chosen.length > 0 && !all
  }, [chosen.length, all])

  const toggle = (id: string, on: boolean) => {
    const s = new Set(sel)
    if (on) s.add(id)
    else s.delete(id)
    setSel(s)
  }
  const run = () => {
    const files = exportFiles(chosen, fileBase(designName), single)
    // separadas en el tiempo: varios navegadores descartan las descargas simultáneas
    files.forEach((f, i) => setTimeout(() => downloadCsv(f.name, f.rows), i * 250))
    onDone(files.length)
  }

  return (
    <dialog ref={ref} className="export-dialog" aria-labelledby="export-title" onCancel={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
      >
        <h2 id="export-title">Exportar a CSV</h2>
        <label className="export-row all">
          <input ref={allRef} type="checkbox" checked={all} disabled={!available.length} onChange={(e) => setSel(new Set(e.target.checked ? available.map((it) => it.id) : []))} />
          <span>Todo lo calculado</span>
        </label>
        {groups.map((g) => (
          <fieldset key={g.title}>
            <legend>{g.title}</legend>
            {g.items.map((it) => (
              <label key={it.id} className={'export-row' + (it.rows ? '' : ' off')}>
                <input type="checkbox" checked={!!it.rows && sel.has(it.id)} disabled={!it.rows} onChange={(e) => toggle(it.id, e.target.checked)} />
                <span>
                  {it.label}
                  <small>{it.detail}</small>
                </span>
              </label>
            ))}
          </fieldset>
        ))}
        <fieldset>
          <legend>Ficheros</legend>
          <label className="export-row">
            <input type="radio" name="export-mode" checked={!single} onChange={() => setSingle(false)} />
            <span>Un CSV por cada resultado</span>
          </label>
          <label className="export-row">
            <input type="radio" name="export-mode" checked={single} onChange={() => setSingle(true)} />
            <span>Todo junto en un solo CSV</span>
          </label>
          {!single && chosen.length > 1 && <p className="hint">El navegador puede pedir permiso para descargar varios ficheros.</p>}
        </fieldset>
        <div className="export-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn primary" disabled={!chosen.length}>
            {single || chosen.length < 2 ? 'Exportar' : `Exportar ${chosen.length} ficheros`}
          </button>
        </div>
      </form>
    </dialog>
  )
}
