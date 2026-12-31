import { useEffect, useRef, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { calculateDuration, get_most_common, equipment_photos, getExerciseLabel, type WorkoutSession, type ExerciseSet, getSession, restoreDraft, saveLocal, removeLocal, update_session, type SessionExercise } from "../utils/workout"
import { ReturnTo, WorkoutLogo } from "./shared"
import "../css/workout.css"
import { IconArrowNarrowLeft, IconBarbell, IconBulb, IconCalendar, IconCheck, IconChevronRight, IconClock, IconFlag, IconHelpCircle, IconHome, IconLogs, IconMaximize, IconPlayerPause, IconPlayerPlay, IconStack2, IconTarget, IconTargetArrow, IconX } from "@tabler/icons-react"
import { parseDay } from "../utils/utils"
import { AnimatePresence, motion } from "framer-motion"
import * as Dialog from '@radix-ui/react-dialog'
import { Confetti } from "../utils/confetti"


export default function Workout() {
  const { id, session } = useParams()
  if (!id || !session) return null
  return <Session key={`${id}/${session}`} schemaId={id} sessionId={session} />
}

function Session({ schemaId, sessionId }: { schemaId: string, sessionId: string }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [loadError, setLoadError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [localError, setLocalError] = useState(false)
  const [syncError, setSyncError] = useState(false)
  const [finishError, setFinishError] = useState(false)
  const [ending, setEnding] = useState(false)
  const queue = useRef(Promise.resolve())
  const synced = useRef<WorkoutSession | null>(null)
  const latest = useRef<WorkoutSession | null>(null)
  const [ workout, setWorkout ] = useState<WorkoutSession | null>(null)
  const [ sessionState, setSessionState ] = useState<boolean>(true)
  const [ seconds, setSeconds ] = useState(0)
	const [ tab, setTab ] = useState(0)
  const [ restEndsAt, setRestEndsAt ] = useState<number | null>(null)
  const [ confirmFinish, setConfirmFinish ] = useState(false)
  const [ finished, setFinished ] = useState(false)
  const startTime = useRef<number | null>(null)
  const elapsedTime = useRef(0)
  const sectionRef = useRef<HTMLElement | null>(null)
  const stepsRef = useRef<HTMLDivElement | null>(null)
  const [ confettiParent, setConfettiParent ] = useState<HTMLDivElement | null>(null)
  const [ demonstration, setDemonstration ] = useState(false)

  const requested = Number(params.get("position"))
  const currentExercise = Math.max(1, (workout?.exercises.findIndex(e => e.position === requested) ?? -1) + 1)
  function setCurrentExercise(position: number) {
    const target = workout?.exercises[position - 1]
    if (target) setParams({ position: String(target.position) }, { replace: true })
  }

  function sync(snapshot: WorkoutSession, finish = false) {
    const task = queue.current.then(async () => {
      await update_session(snapshot, finish, synced.current)
      synced.current = snapshot
    })
    queue.current = task.catch(() => {})
    return task
  }

  function saveProgress(snapshot: WorkoutSession) {
    sync(snapshot).then(() => {
      if (latest.current !== snapshot) return
      setSyncError(false)
      saveLocal(snapshot, snapshot).catch(() => setLocalError(true))
    }, () => setSyncError(true))
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      const session = await getSession(schemaId)
      if (!session || session.id !== sessionId) throw new Error()
      const restored = await restoreDraft(session).catch(() => {
        if (!cancelled) setLocalError(true)
        return session
      })
      if (!!restored.started_at) {
        const startedAtMs = Date.parse(restored.started_at);

        if (Number.isFinite(startedAtMs)) {
          elapsedTime.current = Date.now() - startedAtMs;
        } 
      }
      if (cancelled) return
      synced.current = session
      latest.current = restored
      setWorkout(restored)
      if (restored !== session) saveProgress(restored)
    }
    load().catch(() => { if (!cancelled) setLoadError(true) })
    return () => { cancelled = true }
  }, [schemaId, sessionId, retry])

  useEffect(() => {
    if (!window.matchMedia("(max-width: 1024px)").matches) return
    const steps = stepsRef.current
    const selected = steps?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!steps || !selected) return
    steps.scrollTo({ left: selected.offsetLeft - steps.offsetLeft - (steps.clientWidth - selected.offsetWidth) / 2 })
  }, [currentExercise, workout])


  useEffect(() => {
    if (!sectionRef.current) return
    sectionRef.current.addEventListener("animationend", (e) => {
      if (e.animationName === "animateEnter") {
        sectionRef.current!.style.opacity = "1"
        sectionRef.current!.style.transform = "translateX(0)"
      }
    })
  }, [sectionRef])

  const running = !!workout && sessionState && !finished
  useEffect(() => {
    if (!running) return

    startTime.current = Date.now() - elapsedTime.current
    const interval = setInterval(() => {
      const elapsed = Date.now() - (startTime.current ? startTime.current : 0)
      elapsedTime.current = elapsed
      setSeconds(Math.floor(elapsed / 1000))
    }, 100)

    return () => clearInterval(interval)
  }, [running])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" })
  }, [finished])

  const group = workout && get_most_common(workout.exercises)
  const mostCommon = group === "full_body" ? "Całe ciało"
    : group === "abdominals" ? "Brzuch"
    : ["abductors", "calves", "glutes", "hamstrings", "quadriceps"].includes(group) ? "Nogi"
    : "Górna partia ciała"
  const setsCount = workout?.exercises.reduce((total, e) => total + e.sets.length, 0) ?? 0
  const minutes = Math.floor(seconds / 60)
  const sec = seconds % 60
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const s = sec

  async function animateExit() {
    sectionRef.current?.classList.add("session-exit")
    sectionRef.current?.addEventListener("animationend", (e) => {
      if (e.animationName === "animateExit") {
        navigate(`/workout/${workout!.schema_id}/start`)
      }
    })
  }

  function handleNext_Previous(next: boolean) {
    if (next) {
      if (currentExercise !== Number(workout?.exercises.length)) {
        setCurrentExercise(currentExercise + 1)
      }
    } else {
      if (currentExercise - 1 !== 0) {
        setCurrentExercise(currentExercise - 1)
      }
    }
  }

  function setSet<K extends keyof ExerciseSet>(id: string, field: K, value: ExerciseSet[K]) {
    if (!workout || ending) return
    const next = {
      ...workout,
      exercises: workout.exercises.map((exercise, index) => (
        index === currentExercise - 1 ? {
          ...exercise,
          sets: exercise.sets.map(set => set.id === id ? { ...set, [field]: value } : set)
        } : exercise
      ))
    }
    latest.current = next
    setWorkout(next)
    saveLocal(next, synced.current).catch(() => setLocalError(true))
    if (field === "completed") saveProgress(next)
  }

  function completeSet(id: string) {
    const exercise = workout?.exercises[currentExercise - 1]
    const set = exercise?.sets.find(set => set.id === id)
    if (!workout || !set || !exercise || set.completed || ending) return
    setSet(id, "completed", true)
    setRestEndsAt(seconds + (set.rest_seconds ?? exercise.rest_seconds ?? 90))
    if (exercise.sets.every(set => set.completed || set.id === id) && currentExercise < workout.exercises.length) {
      setCurrentExercise(currentExercise + 1)
    }
  }

  const completedSets = () => {
    let completed = 0
    workout?.exercises.forEach((ex) => (
      completed += ex.sets.filter(set => set.completed).length ?? 0
    ))
    return completed
  }

  const completedExercises = workout?.exercises.filter((ex) => (
    ex.sets.every(set => set.completed)
  )).length ?? 0

  const remainingRest = restEndsAt === null ? 0 : Math.max(0, restEndsAt - seconds)
  const remainingMinutes = Math.floor(remainingRest / 60)
  const remainingSeconds = remainingRest % 60

  const exerciseSetsCompleted = () => {
    return workout?.exercises[currentExercise - 1].sets.filter(set => set.completed).length ?? 0
  } 

  const volume = () => {
    let v = 0
    workout?.exercises.forEach((e) => {
      e.sets.forEach((s) => {
        v += (s.weight_kg ?? 0) * (s.reps ?? 0)
      })
    })
    return v
  }

  const exercisesCount = workout?.exercises.length ?? 0

  const progress = exercisesCount > 0 ? Math.round(completedExercises / exercisesCount * 100) : 0

  async function endWorkout() {
    if (!workout || ending) return
    setFinishError(false)
    setEnding(true)
    try {
      await sync(workout, true)
      latest.current = null
      await removeLocal(workout.id).catch(() => setLocalError(true))
      setFinished(true)
      setConfirmFinish(false)
    } catch {
      setFinishError(true)
    } finally {
      setEnding(false)
    }
  }

  function RenderEquipmentImg() {
    if (!workout) return

    const exercise : SessionExercise = workout.exercises[currentExercise - 1]
    let src = equipment_photos["dumbbell"] 
    
    switch (exercise.equipment) {
      case "barbell":
        src = equipment_photos["barbell"]
        break
      case "dumbbell":
        src = equipment_photos["dumbbell"]
        break
      case "machine":
      case "cable":
        src = equipment_photos["pulley"]
        break
      case "bodyweight":
        src = equipment_photos["pull-up"]
        break
      case "band":
        src = equipment_photos["bands"]
        break
    }
  
    return <img src={src} alt="Panel photo" />
  }

  return (
    <section className="session-section container" ref={sectionRef}>
      {loadError ? <div role="alert" className="alert">
        Nie udało się wczytać sesji. Sprawdź połączenie lub wybierz aktywny trening.
        <button onClick={() => { setLoadError(false); setRetry(n => n + 1) }}>Ponów</button>
        <Link to={`/workout/${schemaId}/start`}>Wróć do planu</Link>
      </div> : !workout && <p role="status">Wczytywanie sesji…</p>}
      {localError && <p role="alert">Problem z pamięcią lokalną. Kopia treningu może być nieaktualna.</p>}
      {syncError && workout && !finished && <div className="alert" role="alert">
        Nie udało się zapisać zmian na serwerze.
        <button onClick={() => saveProgress(workout)}>Ponów zapis</button>
      </div>}
      { finished ? 
      <>
      <div ref={setConfettiParent} className="workout-finished-container">
        { confettiParent && <Confetti parent={confettiParent} /> }
        <div className="workout-finished-top">
          <div className="workout-par"></div>
          <div className="workout-finished-icon">
            <IconCheck stroke={3} width={44} height={44} />
          </div>
          <h2>Trening ukończony!</h2>
          <p>Świetna robota!</p>
          <div className="workout-finished-stats">
            <div className="workout-finished-stat">
              <IconClock stroke={2} />
              <span>
                <strong>{ String(h).padStart(2, "0") }:{ String(m).padStart(2, "0") }:{ String(s).padStart(2, "0") }</strong>
                Całkowity czas
              </span>
            </div>
            <div className="workout-finished-stat">
              <IconBarbell stroke={2} />
              <span>
                <strong>{ completedExercises } / { workout?.exercises.length }</strong> 
                Ćwiczenia
              </span>
            </div>
            <div className="workout-finished-stat">
              <IconStack2 stroke={2} />
              <span>
                <strong> { completedSets() } / { setsCount }</strong>
                Serie
              </span>
            </div>
            <div className="workout-finished-stat">
              <IconTarget stroke={2} />
              <span>
                <strong>{ volume() } kg</strong>
                Objętość
              </span>
            </div>
          </div>
        </div>
        <Link to={"/"} className="workout-finished-home">
          <IconHome stroke={2} />
          Gotowe
        </Link>
      </div>
      </>
      :
      <>
      { workout ? 
      <>
			<header className="session-header">
        <ReturnTo where="" onClick={animateExit} />
        <div className="session-header-info">
          <WorkoutLogo />
          <div className="session-header-i">
            <h2>{ workout.workout_name }</h2>
            <div className="session-header-i-i">
              { workout.weekday &&
              <div className="session-h-i-c">
                <IconCalendar stroke={2} />
                <span>{ parseDay(workout.weekday) }</span>
                <span>·</span>
              </div>}
              <div className="session-h-i-c">
                <span>{ mostCommon }</span>
                <span>·</span>
              </div>
              <div className="session-h-i-c">
                <span>~{ calculateDuration(workout) }min</span>
              </div>
            </div>
          </div>

          <div className="session-uptime">
            <div className="session-state-icon" style={{ background: sessionState ? "var(--accent-green)" : "var(--accent-yellow)" }}></div>
            <div className="session-state-text">
              <span>{ sessionState ? "Sesja w toku" : "Sesja przerwana" }</span>
              <p>{ String(minutes).padStart(2, "0") }:{ String(sec).padStart(2, "0") }</p>
            </div>      
            <div className="session-uptime-c" onClick={() => {setSessionState(prev => !prev)}}>
                { sessionState ? 
                <IconPlayerPause stroke={2} /> :
                <IconPlayerPlay stroke={2} />}
            </div>
          </div>
        </div>
        <div className="navigator">
          <div className="navigator-top">
            <span className="bold">Twój trening, krok po kroku</span>
            <span>{ "Ćwiczenie " + currentExercise + " z " + workout.exercises.length }</span>
          </div>
          <div className="exercise-steps" ref={stepsRef}>
            { workout.exercises.map((e, index) => (
              <button key={e.position} aria-label={`Ćwiczenie ${e.position}: ${e.exercise_name}`} aria-current={currentExercise === index + 1 ? "step" : undefined} className={ currentExercise === index + 1 ? "exercise-step selected" : "exercise-step"} onClick={() => {setCurrentExercise(index + 1)}}>
                <div className="step-number">{ e.position }</div>
                <p className="step-name">{ e.exercise_name }</p>
              </button>
            ))}
          </div>
        </div>
      </header> 
      <main className="session-main">
        <section className="session-panel">
          <div className="exercise-top">
            <div className="exercise-title">
              <p>Ćwiczenie { String(currentExercise).padStart(2, "0") }</p>
              <h2>{ workout?.exercises[currentExercise - 1].exercise_name }</h2>
              <p>{ /* exercise's name translation */ }</p>
              <div className="exercise-tags">
                <div className="exercise-tag">
                  <IconTargetArrow stroke={2} />
                  <span>{ workout?.exercises[currentExercise - 1].muscle_group }</span>
                </div>
                {/* <div className="exercise-tag">
                  <IconTargetArrow stroke={2} />
                  <span>{ workout?.exercises[currentExercise - 1]. }</span> // equipment
                </div> */}
                <div className="exercise-tag">
                  <IconClock stroke={2} />
                  <span>{ workout?.exercises[currentExercise - 1].rest_seconds }s</span>
                </div>
              </div>
            </div>
            <div className="exercise-count">
              <span>{ String(currentExercise).padStart(2, "0") } </span> / { String(workout?.exercises.length).padStart(2, "0") }
            </div>
          </div>
          <div className="session-h" onClick={() => {setDemonstration(true)}}>
            { RenderEquipmentImg() }
            <div className="controls">
              <span className="i-play">
                <IconPlayerPlay stroke={2} />
              </span>
              <span className="controls-text">
                <strong>Zobacz, jak wykonać ćwiczenie</strong>
                <span>Prawidłowa technika to podstawa</span>
              </span>
              <span className="i-chevron">
                <IconChevronRight stroke={2} />
              </span>
            </div>
            <span className="i-maximise">
              <IconMaximize stroke={2} />
            </span>
          </div>

					<div className="exercise-detail">
            <header className="detail-tabs">
              <motion.button onClick={() => {setTab(0)}} className={tab === 0 ? "tab active" : "tab"}>
                <IconLogs stroke={2} />
                <span>Serie i powtórzenia</span>
                <div className="detail-count">{ workout.exercises[currentExercise - 1].target_sets }</div>
                { tab === 0 && <motion.div className="tab-indicator" layoutId="tab" transition={{ type: "spring", stiffness: 800, damping: 40 }}></motion.div>}
              </motion.button>
              <motion.button onClick={() => {setTab(1)}} className={tab === 1 ? "tab active" : "tab"}>
                <IconHelpCircle stroke={2} />
                <span>Jak wykonać</span>
                { tab === 1 && <motion.div className="tab-indicator" layoutId="tab" transition={{ type: "spring", stiffness: 800, damping: 40 }}></motion.div>}
              </motion.button>
            </header>

            <main className="sets-content">
              <AnimatePresence mode="wait">
                { tab === 0 ?
                <motion.div key={"sets"} initial={{ transform: "translateX(0)", opacity: 1 }} animate={{ transform: "translateX(0)", opacity: 1 }} exit={{ transform: "translateX(-40px)", opacity: 0 }} transition={{ duration: 0.3 }}>
                  <div key={"sets-caption"} className="sets-caption">
                    <strong>{ workout.exercises[currentExercise - 1].target_sets } serie</strong>
                    <span> × </span>
                    <span>{ workout.exercises[currentExercise - 1].target_reps_min }-{workout.exercises[currentExercise - 1].target_reps_max } powtórzeń</span>
                  </div>
                  <div key={"sets-content"} className="sets-content">
                    <table className="sets-table">
                      <thead>
                        <tr className="table-header">
                          <th>Seria</th>
                          <th>Ciężar (kg)</th>
                          <th>Powtórzenia</th>
                          <th>Gotowe</th>
                        </tr>
                      </thead>
                      <tbody>
                        { workout.exercises[currentExercise - 1].sets.map((set) => (
                          <tr className={set.completed ? "set-row completed" : "set-row"} key={set.id}>
                            <td className="set-number"><span>{ set.set_number }</span></td>
                            <td><input className="set-weight" inputMode="decimal" aria-label={`Ciężar w kg, seria ${set.set_number}`} readOnly={set.completed} type="number" min={0} max={1000} value={set.weight_kg ?? ""} onChange={(e) => {setSet(set.id, "weight_kg", e.target.value === "" ? undefined : Number(e.target.value))}} /></td>
                            <td><input className="set-reps" inputMode="numeric" aria-label={`Powtórzenia, seria ${set.set_number}`} readOnly={set.completed} type="number" min={1} max={500} value={set.reps ?? ""} onChange={(e) => {setSet(set.id, "reps", e.target.value === "" ? undefined : Number(e.target.value))}} /></td>
                            <td>
                              <button className="set-check" aria-label={`Ukończ serię ${set.set_number}`} disabled={set.completed} onClick={() => {completeSet(set.id)}}>
                                <IconCheck stroke={2} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      
                    </table>
                  </div>
                </motion.div>
                :
                <motion.div style={{ paddingBlock: "12px" }} key={"video"} initial={{ transform: "translateX(0)", opacity: 1 }} animate={{ transform: "translateX(0)", opacity: 1 }} exit={{ transform: "translateX(-40px)", opacity: 0 }} transition={{ duration: 0.3 }}>
                  <iframe className="exercise-demonstration" title="Exercise demonstration" allowFullScreen={true} src={workout.exercises[currentExercise - 1].video_url.replace("watch?v=", "embed/")} />
                </motion.div>
                }
              </AnimatePresence>
              <AnimatePresence>
                { remainingRest > 0 &&
                <motion.div className="rest-banner">
                  <IconClock stroke={2} width={24} height={24} />
                  <div>
                    <strong>Czas na oddech</strong>
                    <span>Odpocznij przed kolejną serią</span>
                  </div>
                  <span className="remaining-rest">{ String(remainingMinutes).padStart(2, "0") }:{ String(remainingSeconds).padStart(2, "0") }</span>
                  <button onClick={() => {setRestEndsAt(null)}}>
                    Pomiń
                    <IconChevronRight stroke={2} width={13} height={13} />
                  </button>
                </motion.div>}
              </AnimatePresence>
              <p className="sets-note">
                <IconBulb stroke={2} />
                <span>Dobierz ciężar tak, by ostatnie powtórzenia były wyzwaniem</span>
              </p>
            </main>
					</div>

          <footer className="exercise-footer">
            <button className="previous-b" disabled={currentExercise - 1 === 0} onClick={() => {handleNext_Previous(false)}}>
              <IconArrowNarrowLeft stroke={2} width={16} height={16} />
              Poprzednie
            </button>
            <span>{ exerciseSetsCompleted() } z { workout.exercises[currentExercise - 1].sets.length } serii ukończone</span>
            <button className="next-b" disabled={currentExercise === Number(workout?.exercises.length)} onClick={() => {handleNext_Previous(true)}}>
              Następne ćwiczenie
              <IconChevronRight stroke={2} width={16} height={16} />
            </button>
          </footer>
        </section>
									
        <aside className="session-aside">
          <section id="progress">
            <strong className="progress-header">Postęp treningu</strong>
            <div className="progress-body">
              <div className="progress-ring">
                <svg viewBox="0 0 110 110">
                  <circle className="ring-track" cx={55} cy={55} r={47}></circle>
                  <circle className="ring-value" cx={55} cy={55} r={47} pathLength={100} strokeDasharray={`${progress}, 100`}></circle>
                </svg>
                <div>
                  <strong>{ progress }<span>%</span></strong>
                  <span>ukończono</span>
                </div>
              </div>  
              <div className="progress-stats">
                <div>
                  <IconBarbell stroke={2} style={{ rotate: "45deg" }}/>
                  <p>
                    <strong>{ completedExercises } <span>/ { workout?.exercises.length }</span></strong>
                    <span>ćwiczeń</span>
                  </p>
                </div>
                <div>
                  <IconClock stroke={2} />
                  <p>
                    <strong>{ minutes }<span> min</span></strong>
                    <span>czas treningu</span>
                  </p>
                </div>
                <div>
                  <IconCheck stroke={2} />
                  <p>
                    <strong>{ completedSets() } <span>/ { setsCount }</span></strong>
                    <span>ukończonych serii</span>
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section id="plan">
            <div className="plan-heading">
              <strong>Plan treningu</strong>
							<small>{ getExerciseLabel(workout!.exercises) }</small>
            </div>
            <div className="plan-list">
							{ workout?.exercises.map((exercise, index) => (
								<button key={exercise.position} className={currentExercise === index + 1 ? "plan-item plan-active" : "plan-item"} onClick={() => {setCurrentExercise(index + 1)}}>
									<span className="plan-position">{ exercise.position }</span>
									<img src={ exercise.image_url } alt="" />
									<span className="plan-item-text">
										<strong>{ exercise.exercise_name }</strong>
										<span>{ exercise.target_sets } serie · { exercise.target_reps_min }-{ exercise.target_reps_max } powt.</span>
									</span>
									{ currentExercise === index + 1 ? <span className="active-dot"></span> : <IconChevronRight className="plan-chevron" stroke={2} />}
								</button>
							))}
            </div>
						<div className="plan-total">
							<IconClock stroke={2} />
							<span>Szacowany czas</span>
							<strong>~{ calculateDuration(workout) }min</strong>
						</div>
          </section>

          <button className="finish-workout" onClick={() => {setFinishError(false); setConfirmFinish(true)}}>
            <IconFlag stroke={2} width={22} height={22} />
            <span>Zakończ trening</span>
          </button>
        </aside>
      </main>
			</>
			:
      <></>}
      </>
      }
      <Dialog.Root open={confirmFinish}>
        <AnimatePresence>
          { confirmFinish && 
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div className="d-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}></motion.div>
              </Dialog.Overlay>
              <div className="dialog-wrapper workout-dialog-wrapper">
                <Dialog.Content className="d-content" asChild forceMount>
                  <motion.div initial={{ transform: "scale(0.95)", opacity: 0 }} 
                  animate={{ transform: "scale(0.95)", opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                    <header className="d-header">
                      <Dialog.Close className="dialog-close" disabled={ending} onClick={() => {setConfirmFinish(false)}}>
                        <IconX stroke={2} />
                      </Dialog.Close>
                      <div className="d-flag">
                        <IconFlag stroke={2} width={32} height={32} />
                      </div>
                      <div className="d-i-h">
                        <h2>Zakończyć trening?</h2>
                        <p>Świetna robota! Zanim zakończysz, sprawdź swoje postępy</p>
                      </div>
                    </header>
                    <main>
                      <div className="x">
                        <IconBarbell stroke={2} width={32} height={32} />
                        <strong>{ completedExercises } / { workout?.exercises.length }</strong>
                        <span>Ukończone ćwiczenia</span>
                      </div>
                      <div className="x">
                        <IconStack2 stroke={2} width={32} height={32} />
                        <strong>{ completedSets() } / { setsCount }</strong>
                        <span>Ukończone serie</span>
                      </div>
                    </main>
                    {finishError && <p role="alert">Nie udało się potwierdzić zakończenia treningu. Spróbuj ponownie.</p>}
                    <footer>
                      <button className="e" disabled={ending} onClick={endWorkout}>{ending ? "Zapisywanie…" : "Zakończ trening"}</button>
                      <button className="r" disabled={ending} onClick={() => {setConfirmFinish(false)}}>Wróć do treningu</button>
                    </footer>
                  </motion.div>
                </Dialog.Content>
              </div>
            </Dialog.Portal>}
            { demonstration &&
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div className="d-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}></motion.div>
              </Dialog.Overlay>
              <div className="dialog-wrapper workout-dialog-wrapper" onClick={() => {setDemonstration(false)}}>
                <Dialog.Content asChild forceMount>
                  { workout ? <iframe className="exercise-demonstration-overlay" title="Exercise demonstration" allowFullScreen={true} src={workout.exercises[currentExercise - 1].video_url.replace("watch?v=", "embed/")} /> : <span>Nie udało się załadować filmu</span>}
                </Dialog.Content>
              </div>
            </Dialog.Portal>}
        </AnimatePresence>
      </Dialog.Root>
    </section>
  )
}