import { useState } from 'react'
import type { AnalysisView } from '../core/view'
import { DEG, KNOT } from '../core/math'
import { tailMarginText } from './Charts'

/** Indicador con su explicación: se muestra al pasar el ratón o al pulsarlo (también con el teclado). */
function Stat({ label, value, unit, sub, info }: { label: string; value: string; unit?: string; sub?: string; info: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div
      className={'stat' + (open ? ' open' : '')}
      tabIndex={0}
      role="button"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setOpen(!open)}
      onMouseLeave={() => setOpen(false)}
      onBlur={() => setOpen(false)}
    >
      <div className="stat-label">
        {label} <span className="stat-i" aria-hidden>i</span>
      </div>
      <div className="stat-value">
        {value}
        {unit && <span className="stat-unit"> {unit}</span>}
      </div>
      {sub && <div className="stat-sub">{sub}</div>}
      <div className="stat-tip" role="tooltip">
        <b>{label}.</b> {info}
      </div>
    </div>
  )
}

const f = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—')

export function Results({ v, busy, compact }: { v: AnalysisView | null; busy: boolean; compact?: boolean }) {
  if (!v) return <div className="results">{busy ? 'Calculando…' : 'Sin resultados'}</div>
  const c = v.condition
  const d = v.design
  const share = v.upright.buoyancyShare
  const modeText = d.control.mode === 'alpha' ? 'impuesto' : d.control.mode === 'optimize' ? 'optimizado' : `cola ${f(c.tail, 1)}°`
  return (
    <div className={'results' + (busy ? ' busy' : '')}>
      <h3>Navegación</h3>
      <div className="stats">
        <Stat
          label="Velocidad"
          value={f(c.V / KNOT)}
          unit="nudos"
          sub={`${f(c.V)} m/s`}
          info="Velocidad del barco en la que el empuje de la vela iguala la resistencia total (agua y aire) con la escora, la deriva y el ángulo de la vela en equilibrio a la vez."
        />
        <Stat
          label="Escora"
          value={f(c.phi / DEG, 1)}
          unit="°"
          info="Inclinación lateral de equilibrio: el ángulo al que el momento adrizante de la curva GZ iguala el momento escorante de la vela y del viento sobre los cascos. Positiva hacia estribor (sotavento)."
        />
        <Stat
          label="Deriva"
          value={f(c.lambda / DEG, 1)}
          unit="°"
          info="Ángulo entre la proa y la dirección en la que avanza el barco. Quilla, timón y casco necesitan este ángulo para generar la fuerza lateral que equilibra la de la vela."
        />
        <Stat
          label="Ángulo de ataque"
          value={f(c.alpha, 1)}
          unit="°"
          sub={modeText}
          info="Ángulo entre la cuerda de la vela y el viento aparente a la altura de referencia (45 % de la altura de la vela). Lo fija la cola (vela autoorientable), se impone o se optimiza según el modo de manejo."
        />
        <Stat
          label="Viento aparente"
          value={f(c.aws / KNOT, 1)}
          unit="nudos"
          sub={`${f(c.awa, 0)}° desde proa`}
          info="Viento que siente la vela: suma del viento real y del viento creado por el avance del barco, a la altura de referencia de la vela. El ángulo se mide desde la proa."
        />
        <Stat
          label="Margen vela-cola"
          value={tailMarginText(c, d.control.mode)}
          info="Distancia del punto neutro del conjunto vela-cola por detrás del eje de giro, en % de la cuerda media. Positivo: la vela vuelve sola a su ángulo de equilibrio tras una racha. Sólo tiene sentido en el modo de ángulo de cola."
        />
      </div>
      {!compact && (
        <>
          <h3>Fuerzas</h3>
          <div className="stats">
            <Stat
              label="Propulsión"
              value={f(c.drive, 2)}
              unit="N"
              info="Componente de la fuerza aerodinámica (vela, cola y resistencia al viento de cascos y equipos) en la dirección de la proa. En el equilibrio es igual a la resistencia total."
            />
            <Stat
              label="Resistencia"
              value={f(c.resistance.hydroTotal, 2)}
              unit="N"
              info="Resistencia al avance en el agua: fricción de los cascos (ITTC-57 con factor de forma), olas (integral de Michell), fricción de quilla, timón y bulbo y resistencia inducida por la deriva."
            />
            <Stat
              label="Fuerza lateral vela"
              value={f(c.sail.Fy, 2)}
              unit="N"
              info="Componente de la fuerza de la vela perpendicular a crujía, hacia sotavento. La compensan quilla, timón y casco con la deriva, y produce el momento escorante."
            />
            <Stat
              label="Momento escorante"
              value={f(c.heelMoment, 2)}
              unit="N·m"
              info="Fuerza lateral aerodinámica por la distancia vertical entre el centro de esfuerzo de la vela y el centro de resistencia lateral del agua. Lo equilibra el momento adrizante."
            />
          </div>
        </>
      )}
      <h3>Estabilidad y flotación</h3>
      <div className="stats">
        <Stat
          label="Desplazamiento"
          value={f(v.mass, 2)}
          unit="kg"
          info="Suma de todas las masas del barco (partidas de la ventana Centro de gravedad, vela, cola, contrapeso y bulbo). Es la masa de agua que desalojan los cascos y apéndices."
        />
        <Stat
          label="Calado casco central"
          value={f(v.upright.draftMain * 100, 1)}
          unit="cm"
          sub={`francobordo ${f(v.upright.freeboardMain * 100, 1)} cm`}
          info="Profundidad del casco central bajo la flotación en su sección media, en adrizado y sin apéndices. El francobordo es la altura de la cubierta sobre el agua en ese punto."
        />
        <Stat
          label="Momento adrizante máx."
          value={f(v.stability.rmMax, 1)}
          unit="N·m"
          sub={`a ${v.stability.phiGzMax}°`}
          info="Máximo de Δ·g·GZ en la curva de estabilidad. Ningún momento escorante mayor que éste puede equilibrarse: el barco vuelca."
        />
        <Stat
          label="GM inicial"
          value={f(v.stability.gm, 2)}
          unit="m"
          info="Altura metacéntrica para escoras pequeñas: pendiente inicial de la curva GZ. Cuanto mayor, más rígido es el barco al empezar a escorar."
        />
        <Stat
          label="Viento de vuelco"
          value={f(v.capsize.trimmed / KNOT, 1)}
          unit="nudos"
          sub={`en bandera ${f(v.capsize.feathered / KNOT, 0)} nudos`}
          info="Viento real de través que vuelca el barco parado con la vela orientada a su máxima fuerza sin pérdida. En bandera: con la vela alineada con el viento (sólo su resistencia y la de los cascos)."
        />
        <Stat
          label="Reserva del patín"
          value={f(v.amaReserve, 0)}
          unit="%"
          info="Empuje de un patín totalmente sumergido en % del desplazamiento. Por encima del 100 % el patín de sotavento puede sostener todo el barco sin hundirse."
        />
        <Stat
          label="Reparto del empuje"
          value={`${f(share.main * 100, 0)} / ${f(share.amas * 100, 0)}`}
          unit="%"
          sub={`casco / patines; apéndices ${f(share.appendages * 100, 0)} %`}
          info="Qué parte del peso sostiene cada elemento en adrizado: casco central, los dos patines juntos y los apéndices (quilla, timón y bulbo)."
        />
        <Stat
          label="Eslora total"
          value={f(v.loa.aligned, 2)}
          unit="m"
          sub={`girando ${f(v.loa.rotating, 2)} m`}
          info="Longitud total con la vela y la cola alineadas a crujía. «Girando» es la máxima que alcanza el conjunto vela-cola al orientarse, útil para el reglamento y el transporte."
        />
      </div>
      <div className="timing">Cálculo: {f(v.timings.total ?? 0, 0)} ms</div>
    </div>
  )
}

/** Botón de avisos con su número; al pulsarlo despliega la lista. */
export function WarningsButton({ v }: { v: AnalysisView | null }) {
  const [open, setOpen] = useState(false)
  const w = v?.warnings ?? []
  const worst = w.some((x) => x.level === 'error') ? 'error' : w.some((x) => x.level === 'warn') ? 'warn' : w.length ? 'info' : 'ok'
  return (
    <div className="warn-btn-wrap">
      <button className={'warn-btn ' + worst} onClick={() => setOpen(!open)} aria-expanded={open} title="Avisos del cálculo">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 3 L22 20 H2 Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="M12 9 v5 M12 16.5 v1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span>{w.length === 0 ? 'Sin avisos' : `${w.length} aviso${w.length > 1 ? 's' : ''}`}</span>
      </button>
      {open && (
        <div className="warn-pop" role="dialog" aria-label="Avisos">
          {w.length === 0 && <div className="warn ok">Sin avisos: el diseño no incumple ningún criterio en esta condición.</div>}
          {w.map((x, i) => (
            <div key={i} className={'warn ' + x.level}>
              {x.text}
            </div>
          ))}
          <button className="btn small" onClick={() => setOpen(false)}>
            Cerrar
          </button>
        </div>
      )}
    </div>
  )
}
