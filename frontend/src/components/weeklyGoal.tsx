import { useEffect, useRef, useState, type ReactNode } from "react"
import { IconCheck, IconFlame, IconTarget } from "@tabler/icons-react"
import "../css/weeklyGoal.css"

const labels = {
  no_goal: "Ustaw cel",
  ahead: "Wyprzedzasz plan",
  on_track: "Zgodnie z planem",
  behind: "Poniżej planu",
  achieved: "Cel osiągnięty!",
  exceeded: "Cel przekroczony!"
}
const days = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"]

interface Goal {
  target: number | null
  completed: number
  status: keyof typeof labels
  progress: number
  daily: number[]
  scheduled: number[]
  today: number
  week_start: string
  streak: number
  consistency: number | null
  weeks_tracked: number
  volume_kg: number
  duration_minutes: number
  completed_sets: number
  total_sets: number
}

async function requestGoal(signal: AbortSignal, target?: number): Promise<Goal> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  const res = await fetch(`${import.meta.env.VITE_BACKEND_ADDRESS}/api/workouts/weekly-goal?tz=${encodeURIComponent(tz)}`, {
    method: target ? "PUT" : "GET",
    headers: {
      Authorization: `Bearer ${localStorage.getItem("access-token")}`,
      ...(target && { "Content-Type": "application/json" })
    },
    body: target ? JSON.stringify({ target }) : undefined,
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
  })
  if (!res.ok) throw new Error()
  return res.json()
}

function range(start: string) {
  const date = new Date(start + "T12:00:00")
  const format = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short" })
  const from = format.format(date)
  date.setDate(date.getDate() + 6)
  return `${from} – ${format.format(date)}`
}

export default function WeeklyGoal({ children }: { children?: (summary: string) => ReactNode }) {
  const [goal, setGoal] = useState<Goal | null>(null)
  const [draft, setDraft] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const pending = useRef<AbortController | null>(null)

  function load(target?: number) {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    requestGoal(controller.signal, target).then(result => {
      if (controller.signal.aborted) return
      setGoal(result)
      setError("")
      if (target) setDraft(null)
    }).catch(() => {
      if (!controller.signal.aborted) setError(target ? "Nie udało się zapisać celu." : "Nie udało się pobrać celu.")
    }).finally(() => {
      if (!controller.signal.aborted) setSaving(false)
    })
  }

  function save(target: number) {
    setError("")
    setSaving(true)
    load(target)
  }

  useEffect(() => {
    load()
    return () => pending.current?.abort()
  }, [])

  useEffect(() => {
    if (saving || draft !== null) return
    const refresh = () => { if (!document.hidden) load() }
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const timer = setTimeout(refresh, midnight.getTime() - now.getTime() + 1000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [goal, draft, saving])

  const remaining = goal?.target ? goal.target - goal.completed : 0
  return <>
    {children?.(goal?.target ? `${goal.completed}/${goal.target}` : "—")}
    <section className="weekly-goal" aria-label="Cel tygodniowy">
      <div className="wg-row">
        <h3><IconTarget size={21} /> Cel tygodniowy</h3>
        {goal && <small>{range(goal.week_start)}</small>}
      </div>
      {error && <div role="alert">{error} {draft === null && <button onClick={() => load()}>Ponów</button>}</div>}
      {!goal && !error && <div role="status">Wczytywanie celu…</div>}
      {goal && (draft !== null ? (
        <form onSubmit={e => { e.preventDefault(); save(draft) }}>
          <fieldset disabled={saving}>
            <legend>Ile treningów chcesz ukończyć w tygodniu?</legend>
            <div className="wg-grid">
              {days.map((day, i) => <button key={day} type="button" aria-pressed={draft === i + 1}
                onClick={() => setDraft(i + 1)}>{i + 1}</button>)}
            </div>
            <small>Zmiana obowiązuje od bieżącego tygodnia. Liczymy zakończone treningi z co najmniej jedną ukończoną serią roboczą.</small>
            <div className="wg-row">
              <button type="button" onClick={() => { setError(""); setDraft(null) }}>Anuluj</button>
              <button className="wg-primary" type="submit">{saving ? "Zapisywanie…" : "Zapisz cel"}</button>
            </div>
          </fieldset>
        </form>
      ) : goal.target ? <>
        <div className="wg-row">
          <strong>{goal.completed} / {goal.target} <small>{goal.target === 1 ? "trening" : goal.target < 5 ? "treningi" : "treningów"}</small></strong>
          <b>{goal.progress}%</b>
        </div>
        <progress value={goal.progress} max={100} aria-label="Realizacja celu" />
        <div className="wg-grid">
          {goal.daily.map((count, i) => {
            const scheduled = goal.scheduled.includes(i + 1)
            return <div key={days[i]} aria-current={goal.today === i + 1 ? "date" : undefined}>
              {days[i]}
              <span className={count ? "wg-done" : scheduled ? "wg-plan" : ""}
                aria-label={`Ukończone treningi: ${count}${scheduled ? ", dzień treningowy" : ""}`}>
                {count === 1 ? <IconCheck size={17} /> : count || (scheduled ? "○" : "–")}
              </span>
            </div>
          })}
        </div>
        <div className="wg-row" role="status">
          <b>{labels[goal.status]}</b>
          {remaining > 0 && <small>Do celu {remaining} {remaining === 1 ? "trening" : remaining < 5 ? "treningi" : "treningów"}</small>}
        </div>
        <div className="wg-row">
          <span className="wg-streak"><IconFlame size={18} /> {goal.streak} tyg. z rzędu</span>
          <button onClick={() => { setError(""); setDraft(goal.target) }}>Zmień cel</button>
        </div>
        <details>
          <summary>Statystyki treningowe</summary>
          <dl>
            <dt>Regularność ({goal.weeks_tracked} minionych tyg.)</dt>
            <dd>{goal.consistency === null ? "—" : goal.consistency + "%"}</dd>
            <dt>Objętość</dt><dd>{goal.volume_kg.toLocaleString("pl-PL")} kg</dd>
            <dt>Czas od startu do końca</dt><dd>{goal.duration_minutes} min</dd>
            <dt>Serie robocze</dt><dd>{goal.completed_sets} / {goal.total_sets} {goal.total_sets > 0 && `(${Math.round(goal.completed_sets / goal.total_sets * 100)}%)`}</dd>
          </dl>
          <small>Regularność to odsetek tygodni z osiągniętym celem w ostatnich 8 zakończonych tygodniach od ustawienia celu.</small>
        </details>
      </> : <div className="wg-row">
        <small>Wybierz liczbę treningów na tydzień.</small>
        <button className="wg-primary" onClick={() => { setError(""); setDraft(3) }}>Ustaw cel</button>
      </div>)}
    </section>
  </>
}
