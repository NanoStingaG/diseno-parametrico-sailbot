import type { FoilAppendage, FoilFamily, Polar2D } from './types'
import { pchip } from './math'

/** Coordenadas de un NACA 00xx (contorno cerrado, formato Selig). */
export function nacaSymmetric(t: number, n = 60): { x: number; y: number }[] {
  const yt = (x: number) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)
  const pts: { x: number; y: number }[] = []
  for (let i = n; i >= 0; i--) {
    const x = 0.5 * (1 - Math.cos((Math.PI * i) / n))
    pts.push({ x, y: yt(x) })
  }
  for (let i = 1; i <= n; i++) {
    const x = 0.5 * (1 - Math.cos((Math.PI * i) / n))
    pts.push({ x, y: -yt(x) })
  }
  return pts
}

/**
 * Semiespesor del NACA 63A010 (Abbott y von Doenhoff, 1959, apéndice I), en % de la cuerda.
 * La serie 63A tiene el último 20 % recto y el borde de salida con espesor finito.
 */
const NACA63A010: [number, number][] = [
  [0, 0], [0.5, 0.829], [0.75, 0.997], [1.25, 1.272], [2.5, 1.756], [5, 2.405], [7.5, 2.902], [10, 3.316],
  [15, 3.95], [20, 4.41], [25, 4.719], [30, 4.92], [35, 5.009], [40, 4.982], [45, 4.855], [50, 4.642],
  [55, 4.358], [60, 4.024], [65, 3.648], [70, 3.229], [75, 2.778], [80, 2.302], [85, 1.809], [90, 1.304],
  [95, 0.795], [100, 0.29],
]

let yt63: ((x: number) => number) | null = null

/**
 * Coordenadas de un NACA 63A-0xx (contorno en formato Selig): ordenadas del 63A010 escaladas
 * linealmente con el espesor, interpoladas con PCHIP en √x para respetar el radio del borde de ataque.
 */
export function naca63A(t: number, n = 60): { x: number; y: number }[] {
  if (!yt63) {
    const f = pchip(NACA63A010.map(([x]) => Math.sqrt(x / 100)), NACA63A010.map(([, y]) => y / 100))
    yt63 = (x: number) => f(Math.sqrt(Math.min(1, Math.max(0, x))))
  }
  const yt = (x: number) => (t / 0.1) * yt63!(x)
  const pts: { x: number; y: number }[] = []
  for (let i = n; i >= 0; i--) {
    const x = 0.5 * (1 - Math.cos((Math.PI * i) / n))
    pts.push({ x, y: yt(x) })
  }
  for (let i = 1; i <= n; i++) {
    const x = 0.5 * (1 - Math.cos((Math.PI * i) / n))
    pts.push({ x, y: -yt(x) })
  }
  return pts
}

/** Nombre de un perfil de la familia y espesor dados (p. ej. «NACA 0012», «NACA 63A010»). */
export function foilFamilyName(family: FoilFamily, t: number): string {
  const tt = String(Math.round(t * 100)).padStart(2, '0')
  return family === 'naca63a' ? `NACA 63A0${tt}` : `NACA 00${tt}`
}

/** Contorno (cuerda unidad, formato Selig) del perfil de una quilla o un timón. */
export function appendageProfile(f: FoilAppendage, n = 60): { x: number; y: number }[] {
  if (f.family === 'custom' && f.profile && f.profile.length >= 10) return f.profile
  const t = Math.max(0.02, f.thickness)
  return f.family === 'naca63a' ? naca63A(t, n) : nacaSymmetric(t, n)
}

/** Sección de una orza a una profundidad bajo la raíz: 1/4 de cuerda, cuerda y espesor relativo. */
export interface FoilStation {
  depth: number
  xqc: number
  chord: number
  tc: number
}

/** La planta tiene quiebro (dos tramos) válido. */
export function hasKink(f: FoilAppendage): boolean {
  const k = f.kink
  return !!k && k.enabled && k.depth > 0.02 * f.span && k.depth < 0.98 * f.span && k.chord > 0
}

/** Secciones que definen la planta: raíz, quiebro (si lo hay) y punta. */
export function foilStations(f: FoilAppendage): FoilStation[] {
  const tan = (deg: number) => Math.tan((deg * Math.PI) / 180)
  const tcR = f.thickness
  const tcT = f.family === 'custom' ? f.thickness : (f.tipThickness ?? f.thickness)
  const st: FoilStation[] = [{ depth: 0, xqc: f.x, chord: f.rootChord, tc: tcR }]
  if (hasKink(f)) {
    const k = f.kink!
    const xk = f.x - k.depth * tan(f.sweep)
    const tcK = f.family === 'custom' ? f.thickness : Number.isFinite(k.thickness) ? k.thickness : tcR + (k.depth / f.span) * (tcT - tcR)
    st.push({ depth: k.depth, xqc: xk, chord: k.chord, tc: tcK })
    st.push({ depth: f.span, xqc: xk - (f.span - k.depth) * tan(k.sweep), chord: f.tipChord, tc: tcT })
  } else st.push({ depth: f.span, xqc: f.x - f.span * tan(f.sweep), chord: f.tipChord, tc: tcT })
  return st
}

/**
 * Sección a una profundidad: cuerda y 1/4 de cuerda lineales en cada tramo, y espesor absoluto lineal (superficie
 * reglada entre las secciones), de modo que el espesor relativo no lo es si la cuerda cambia.
 */
export function stationAt(st: FoilStation[], depth: number): FoilStation {
  let i = 0
  while (i < st.length - 2 && st[i + 1].depth < depth) i++
  const a = st[i]
  const b = st[i + 1]
  const w = Math.min(1, Math.max(0, (depth - a.depth) / Math.max(1e-12, b.depth - a.depth)))
  const chord = a.chord + w * (b.chord - a.chord)
  const t = a.tc * a.chord + w * (b.tc * b.chord - a.tc * a.chord)
  return { depth, xqc: a.xqc + w * (b.xqc - a.xqc), chord, tc: chord > 0 ? t / chord : a.tc }
}

/** Espesor relativo medio de la orza ponderado con la cuerda (el que dan sus polares). */
export function effectiveThickness(f: FoilAppendage): number {
  const st = foilStations(f)
  if (st.every((s) => Math.abs(s.tc - f.thickness) < 1e-9)) return f.thickness
  const N = 60
  let a = 0
  let b = 0
  for (let i = 0; i < N; i++) {
    const s = stationAt(st, ((i + 0.5) / N) * f.span)
    a += s.tc * s.chord
    b += s.chord
  }
  return b > 0 ? a / b : f.thickness
}

/** Área (por c²) y perímetro (por c) de la sección de un perfil de cuerda unidad. */
export function sectionProperties(pts: { x: number; y: number }[]): { area: number; perimeter: number } {
  let a = 0
  let per = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p.x * q.y - q.x * p.y
    per += Math.hypot(q.x - p.x, q.y - p.y)
  }
  return { area: Math.abs(a) / 2, perimeter: per }
}

/** Lee un fichero de coordenadas Selig o Lednicer. Devuelve nombre, puntos y espesor relativo. */
export function parseSelig(text: string): { name: string; points: { x: number; y: number }[]; thickness: number } | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0)
  if (lines.length < 5) return null
  let name = ''
  const pts: { x: number; y: number }[] = []
  for (const l of lines) {
    const parts = l.split(/[\s,;]+/).map(Number)
    if (parts.length >= 2 && parts.slice(0, 2).every(Number.isFinite)) {
      // Lednicer: primera línea numérica son los recuentos (> 1)
      if (pts.length === 0 && parts[0] > 1.5 && parts[1] > 1.5) continue
      pts.push({ x: parts[0], y: parts[1] })
    } else if (!name && pts.length === 0) name = l
  }
  if (pts.length < 5) return null
  // normalizar cuerda
  const xmin = Math.min(...pts.map((p) => p.x))
  const xmax = Math.max(...pts.map((p) => p.x))
  const c = xmax - xmin
  if (c <= 0) return null
  const norm = pts.map((p) => ({ x: (p.x - xmin) / c, y: p.y / c }))
  // espesor: máxima distancia vertical entre extradós e intradós por bandas de x
  let tmax = 0
  for (let k = 1; k < 100; k++) {
    const x = k / 100
    const ys = norm.filter((p) => Math.abs(p.x - x) < 0.02).map((p) => p.y)
    if (ys.length >= 2) tmax = Math.max(tmax, Math.max(...ys) - Math.min(...ys))
  }
  return { name, points: norm, thickness: tmax > 0 ? tmax : 0.12 }
}

/** Lee una polar en CSV o en el formato de salida de XFOIL: columnas alfa (grados), cl, cd. */
export function parsePolarCsv(text: string, fileName = ''): Polar2D | null {
  const lines = text.split(/\r?\n/)
  const pts: { alpha: number; cl: number; cd: number; cm?: number }[] = []
  let iA = 0
  let iCl = 1
  let iCd = 2
  let iCm = -1
  let re: number | undefined
  for (const raw of lines) {
    const l = raw.trim()
    if (!l) continue
    // XFOIL: "Re =     0.050 e 6"; otros: "Re = 50000", "Re=5e4"
    const mRe = l.match(/Re\s*=\s*([\d.]+)\s*e\s*\+?(\d+)/i) ?? l.match(/Re\s*=\s*([\d.]+(?:e[+-]?\d+)?)/i)
    if (mRe && re === undefined) re = mRe[2] !== undefined ? Number(mRe[1]) * 10 ** Number(mRe[2]) : Number(mRe[1])
    const cols = l.split(/[\s,;]+/)
    const lower = cols.map((c) => c.toLowerCase())
    if (lower.includes('cl') && lower.includes('cd')) {
      iA = lower.findIndex((c) => c.startsWith('alpha') || c === 'a' || c === 'aoa')
      if (iA < 0) iA = 0
      iCl = lower.indexOf('cl')
      iCd = lower.indexOf('cd')
      iCm = lower.indexOf('cm')
      continue
    }
    const nums = cols.map((c) => Number(c.replace(',', '.')))
    if (nums.length > Math.max(iA, iCl, iCd) && [nums[iA], nums[iCl], nums[iCd]].every(Number.isFinite)) {
      const cm = iCm >= 0 && Number.isFinite(nums[iCm]) ? nums[iCm] : undefined
      pts.push({ alpha: nums[iA], cl: nums[iCl], cd: nums[iCd], ...(cm !== undefined ? { cm } : {}) })
    }
  }
  if (pts.length < 3) return null
  if (re === undefined) {
    // Reynolds en el nombre del fichero: "..._Re50000.csv", "re_5e4"
    const m = fileName.match(/re[_\-=]?([\d.]+(?:e[+-]?\d+)?)(k)?/i)
    if (m) re = Number(m[1]) * (m[2] ? 1000 : 1)
  }
  pts.sort((a, b) => a.alpha - b.alpha)
  return { points: pts, reynolds: re, name: fileName || undefined }
}
