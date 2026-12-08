import type { Design } from './types'
import { foilFamilyName } from './profile'
import { resolveHullModel } from './hull'

/** Densidad del plomo para dimensionar el bulbo (kg/m³). */
export const LEAD_DENSITY = 11340

/**
 * Valores fijos de la versión 2: los parámetros que ya no se editan se fuerzan aquí, de modo que
 * los diseños antiguos (JSON o enlaces) se calculan igual que los nuevos.
 */
export function applyFixed(src: Design): Design {
  const d: Design = structuredClone(src)
  d.hull.symmetric = true
  d.hull.n = 2
  // casco de un modelo 3D: la eslora es la suya
  const model = resolveHullModel(d.hull)
  if (model) d.hull.L = model.L
  else d.hull.model = null
  d.ama.symmetric = true
  d.ama.n = 2
  // patines de tubo de sección circular con puntas de proa y popa de 30 cm como máximo (desde la versión 5)
  d.ama.section = 'circle'
  d.ama.tipLength = Math.min(0.3, d.ama.L / 2, Math.max(0.02, Number.isFinite(d.ama.tipLength) ? (d.ama.tipLength as number) : 0.3))
  d.ama.B.q2 = Math.max(0.01, Number.isFinite(d.ama.B.q2) ? d.ama.B.q2 : 0.14)
  d.ama.model = null
  d.hull.section = 'superellipse'
  d.rudder.tipChord = d.rudder.rootChord
  // perfil y flecha de quilla y timón: editables desde la versión 4
  for (const f of [d.keel, d.rudder]) {
    if (f.family !== 'naca63a' && f.family !== 'custom') f.family = 'naca00'
    if (f.family === 'custom' && (!f.profile || f.profile.length < 10)) f.family = 'naca00'
    if (f.family === 'custom') {
      f.profileName = f.customName || f.profileName || 'Perfil cargado'
      if (f.customThickness) f.thickness = f.customThickness
    } else {
      f.thickness = Math.min(0.3, Math.max(0.04, Number.isFinite(f.thickness) ? f.thickness : 0.12))
      f.profileName = foilFamilyName(f.family, f.thickness)
    }
    f.sweep = Math.min(60, Math.max(-30, Number.isFinite(f.sweep) ? f.sweep : 0))
    // espesor en la punta y planta quebrada (desde la versión 5, sólo en la quilla)
    const clampT = (t: number | undefined) => (f.family === 'custom' ? f.thickness : Math.min(0.3, Math.max(0.04, Number.isFinite(t) ? (t as number) : f.thickness)))
    f.tipThickness = clampT(f.tipThickness)
    const k = f.kink ?? { enabled: false, depth: f.span / 2, chord: 0.5 * (f.rootChord + f.tipChord), sweep: f.sweep, thickness: f.thickness }
    f.kink = {
      enabled: !!k.enabled,
      depth: Math.min(0.95 * f.span, Math.max(0.05 * f.span, Number.isFinite(k.depth) ? k.depth : f.span / 2)),
      chord: Math.max(0.005, Number.isFinite(k.chord) ? k.chord : f.rootChord),
      sweep: Math.min(60, Math.max(-30, Number.isFinite(k.sweep) ? k.sweep : 0)),
      thickness: clampT(k.thickness),
    }
  }
  d.rudder.kink!.enabled = false
  d.rudder.tipThickness = d.rudder.thickness
  d.bulb.dx = 0
  // diámetro del bulbo (esferoide alargado) a partir de su masa de plomo y su longitud
  const V = Math.max(d.bulb.mass, 0) / LEAD_DENSITY
  d.bulb.diameter = d.bulb.length > 0 ? Math.sqrt((6 * V) / (Math.PI * d.bulb.length)) : 0
  d.sail.gap = 0
  d.sail.sweep = 0
  d.sail.twist = 0
  d.tail.height = 0.3
  d.tail.thickness = 0.12
  d.env.gradient = true
  d.env.zRef = 10
  d.env.z0 = 0.0002
  d.env.rhoAir = 1.225
  d.env.rhoWater = 1025
  d.control.maxHeel = 20
  d.resistanceFactor = 1
  d.windageCdA = 0.04
  d.windageZ = 0.3
  d.mass.simple = false
  d.limits = { amaReserveMin: 100, maxHeelWarn: 20 }
  return d
}
