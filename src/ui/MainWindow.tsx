import type { AnalysisView } from '../core/view'
import { BoatViews } from './BoatViews'
import { Results } from './Results'
import { HeelArmChart } from './Charts'
import { ForceRose } from './ForceRose'

export function MainWindow({ view, busy, error }: { view: AnalysisView | null; busy: boolean; error: string | null }) {
  if (!view) return <div className="window">{error ? <pre className="error">{error}</pre> : <div className="loading">Calculando el primer diseño…</div>}</div>
  return (
    <div className="window">
      {error && <pre className="error">{error}</pre>}
      <div className="main-top">
        <BoatViews v={view} />
        <aside className="side">
          <Results v={view} busy={busy} />
        </aside>
      </div>
      <div className="main-bottom">
        <section className="card">
          <h2>Estabilidad: curva GZ y brazos escorantes</h2>
          <HeelArmChart v={view} />
        </section>
        <section className="card">
          <h2>Equilibrio de fuerzas en planta</h2>
          <ForceRose v={view} />
        </section>
      </div>
    </div>
  )
}
