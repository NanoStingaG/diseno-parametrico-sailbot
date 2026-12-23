import { defaultDesign } from '../core/defaults'
import type { Design } from '../core/types'

function merge<T>(base: T, over: unknown): T {
  if (over === null || typeof over !== 'object' || Array.isArray(over) || base === null || typeof base !== 'object' || Array.isArray(base))
    return (over === undefined ? base : (over as T))
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    out[k] = k in out ? merge(out[k], v) : v
  }
  return out as T
}

/** Completa un diseño cargado con los valores por defecto (compatibilidad entre versiones). */
export function normalizeDesign(raw: unknown): Design {
  const r = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {}
  // v1: una sola polar en «sailPolar»; v2: varias polares por Reynolds en «sailPolars»
  if (r.sailPolar && !r.sailPolars) r.sailPolars = [r.sailPolar]
  delete r.sailPolar
  if (r.env && typeof r.env === 'object') {
    const env = { ...(r.env as Record<string, unknown>) }
    delete env.route
    r.env = env
  }
  delete r.limits
  // antes de la versión 5 el casco central era siempre paramétrico y las orzas, trapecios de espesor constante:
  // un diseño guardado sin esos datos se sigue calculando igual
  if (r.hull && typeof r.hull === 'object' && !('model' in r.hull)) r.hull = { ...(r.hull as object), model: null }
  for (const k of ['keel', 'rudder']) {
    const f = r[k]
    if (f && typeof f === 'object' && !('kink' in f)) {
      const t = (f as { thickness?: number }).thickness ?? defaultDesign()[k as 'keel'].thickness
      r[k] = { ...(f as object), tipThickness: t, kink: { enabled: false, depth: 0.25, chord: 0.15, sweep: 0, thickness: t } }
    }
  }
  const d = merge(defaultDesign(), r)
  if (!Array.isArray(d.sailPolars) || d.sailPolars.length === 0) delete d.sailPolars
  return d
}

export function encodeDesign(d: Design): string {
  const json = JSON.stringify(d)
  const bytes = new TextEncoder().encode(json)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeDesign(s: string): Design | null {
  try {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(b64)
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    return normalizeDesign(JSON.parse(new TextDecoder().decode(bytes)))
  } catch {
    return null
  }
}

/** Nombre del diseño sin los caracteres que no valen en un nombre de fichero. */
export const fileBase = (name: string) => name.replace(/[^\w\-áéíóúñ ]+/gi, '').trim().replace(/\s+/g, '_') || 'diseno'

export function downloadJson(d: Design) {
  const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${fileBase(d.name)}.json`
  a.click()
  URL.revokeObjectURL(a.href)
}

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => (typeof c === 'number' ? String(c) : `"${c.replace(/"/g, '""')}"`)).join(';')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
