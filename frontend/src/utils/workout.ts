const API_URL = import.meta.env.VITE_BACKEND_ADDRESS

type ApiError = {
  detail: string;
}

export const WORKOUT_TIPS: string[] = [
  "Zacznij od kilku minut lekkiego ruchu i serii przygotowawczych. Rozgrzewka powinna przygotować Cię do dzisiejszych ćwiczeń.",
  "Wykonuj powtórzenia w kontrolowany sposób. Jeśli nie możesz utrzymać stabilnej techniki, zmniejsz ciężar.",
  "Oddychaj swobodnie i nie wstrzymuj oddechu dłużej, niż wymaga tego ruch. Przy ciężkich ćwiczeniach napnij tułów, by utrzymać stabilną pozycję.",
  "Dobierz zakres ruchu do ćwiczenia i swoich możliwości. Nie wymuszaj pozycji, która powoduje ból.",
  "W seriach roboczych zostaw zwykle kilka powtórzeń w zapasie. Nie musisz doprowadzać każdej serii do całkowitego zmęczenia.",
  "Odpoczywaj między seriami na tyle długo, by móc wykonać kolejną z dobrą techniką.",
  "Zapisuj ciężary i powtórzenia. To pomaga ocenić postępy i rozsądnie planować kolejne treningi.",
  "Gdy wszystkie serie wykonujesz pewnie i zgodnie z planem, stopniowo zwiększaj liczbę powtórzeń lub ciężar.",
  "Nie musisz zmieniać ćwiczeń co tydzień. Powtarzanie podobnego planu ułatwia naukę techniki i śledzenie postępów.",
  "Dostosuj trening do samopoczucia. Gorszy dzień może oznaczać lżejszy ciężar lub mniej serii.",
  "Zmęczenie mięśni podczas wysiłku jest częste, ale ostry lub narastający ból to sygnał, by przerwać ćwiczenie.",
  "Po treningu nie musisz od razu pić odżywki. Zadbaj o wystarczającą ilość białka i energii w ciągu dnia.",
  "Sen i regularne dni odpoczynku wspierają regenerację. Potrzebna ilość snu zależy od wieku i indywidualnych potrzeb.",
  "Spacer w dzień wolny to dobry sposób na lekką aktywność, jeśli masz na niego ochotę.",
  "Regularność jest ważniejsza niż idealny trening. Wróć do planu po przerwie bez nadrabiania wszystkiego naraz.",
  "Porównuj swoje wyniki przede wszystkim z własnymi wcześniejszymi treningami.",
  "Po treningu odłóż sprzęt na miejsce i zostaw stanowisko gotowe dla kolejnej osoby."
]

export type WorkoutSessionStatus = "in_progress" | "finished" | "planned";

export interface WorkoutSession {
  id: string
  schema_id: string
  workout_name: string
  started_at: string | null
  completed_at?: string
  status: WorkoutSessionStatus
  weekday?: number 
  exercises: SessionExercise[]
}

export interface SessionExercise {
  id: string
  exercise_name: string
  position: number
  image_url: string
  muscle_group: string
  target_sets: number
  target_reps_min: number
  target_reps_max: number
  rest_seconds: number
  completed_at?: string
  sets: ExerciseSet[]
}

export interface ExerciseSet {
  id: string
  set_number: number
  completed: boolean
  reps?: number
  weight_kg?: number
  rest_seconds?: number
  is_warmup?: boolean
  completed_at?: string
}

export interface Workout {
  id: string,
  name: string,
  created_at?: string,
  updated_at?: string,
  weekday?: number
  exercises: Exercises[]
}

export interface Exercises {
  exercise_name: string,
  position: number,
  muscle_group: string,
  target_sets: number,
  rest_seconds: number,
  target_reps_min: number,
  target_reps_max: number,
  image_url: string
}

export function get_most_common(exercises: SessionExercise[]) {
  const values = new Map()

  for (const e of exercises) {
    const value = e.muscle_group
    values.set(value, (values.get(value) || 0) + 1)
  }

  let most_commmon = null
  let max_count = 0

  for (const [e, c] of values) {
    if (c > max_count) {
      max_count = c
      most_commmon = e
    }
  }

  return most_commmon
}

async function sessionRequest(path: string, options: RequestInit = {}) {
  const token = localStorage.getItem("access-token")
  if (!token) throw new Error("Zaloguj się ponownie")
  const response = await fetch(`${API_URL}/session${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) {
    const error: ApiError | null = await response.json().catch(() => null)
    throw new Error(typeof error?.detail === "string" ? error.detail : "Błąd połączenia z bazą")
  }
  return response
}

export async function getSession(schemaId: string, create = false): Promise<WorkoutSession | null> {
  const response = create
    ? await sessionRequest(`?schema_id=${encodeURIComponent(schemaId)}`, { method: "POST" })
    : await sessionRequest(`/${encodeURIComponent(schemaId)}`)
  const session: WorkoutSession | null = await response.json()
  if (session === null && !create) return null
  if (!session?.id || session.schema_id !== schemaId || session.status !== "in_progress" ||
      !session.exercises?.length || session.exercises.some(e => !e.sets?.length)) {
    throw new Error("Nieprawidłowe dane treningu")
  }
  return session
}

// Edits replace only the changed set object. Unchanged sets share the server snapshot.
function changedExercises(workout: WorkoutSession, baseline: WorkoutSession | null) {
  const saved = new Set(baseline?.exercises.flatMap(e => e.sets))
  return workout.exercises.map(e => ({
    id: e.id, sets: e.sets.filter(set => !saved.has(set))
  })).filter(e => e.sets.length)
}

export async function update_session(workout: WorkoutSession, finished: boolean, baseline: WorkoutSession | null) {
  await sessionRequest(`/${workout.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ exercises: changedExercises(workout, baseline), finished })
  })
}

export async function evaluate_body_part() {
  return null
}

export function calculateDuration(workout: WorkoutSession | Workout) {
  if (!workout) return
  let d = 0
  workout.exercises.forEach((exercise) => {
    const rest = exercise.rest_seconds / 60
    const sets = exercise.target_sets
    d = d + rest * (sets - 1) + sets * 1
  })
  return d
}

export const equipment_photos = {
  "dumbbell": "https://images.unsplash.com/photo-1734630341082-0fec0e10126c?q=80&w=897&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3Dhttps://images.unsplash.com/photo-1734630341082-0fec0e10126c?q=80&w=897&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
  "barbell": "https://images.unsplash.com/photo-1741478551825-e7e5c77a2247?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
  "kettlebell": "https://images.unsplash.com/photo-1601422407692-ec4eeec1d9b3?q=80&w=725&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
  "pulley": "https://images.unsplash.com/photo-1764426445439-681ca4a15c1d?q=80&w=671&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
  "bands": "https://images.unsplash.com/photo-1663054015287-9f16708a9991?q=80&w=869&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
  "cardio": "https://images.unsplash.com/photo-1662386392754-c0fe8e9dc7af?q=80&w=437&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
  "mat": "https://images.unsplash.com/photo-1746796751590-a8c0f15d4900?q=80&w=774&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
  "medicine ball": "https://images.unsplash.com/photo-1765302762700-81992a568be5?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
  "pull-up": "https://images.unsplash.com/photo-1772450014229-2a8b006893e9?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D"
}

export function getExerciseLabel(exercises: SessionExercise[]) {
  const length = exercises.length
  if (length === 1) return `1 ćwiczenie`
  if ([2, 3, 4].includes(length)) return `${length} ćwiczenia`
  return `${length} ćwiczeń`
}

let database: Promise<IDBDatabase> | undefined

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("gym_app", 1)
    let blocked = false
    request.onupgradeneeded = () => {
      request.result.createObjectStore("workouts", { keyPath: "id" })
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error("Baza lokalna jest zablokowana"))
    }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) return db.close()
      db.onversionchange = db.onclose = () => {
        database = undefined
        db.close()
      }
      resolve(db)
    }
  }).catch(error => {
    database = undefined
    throw error
  })
  return database
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDatabase()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("workouts", mode)
    tx.onabort = () => reject(tx.error)
    const request = run(tx.objectStore("workouts"))
    tx.oncomplete = () => resolve(request.result)
  })
}

type CachedSession = WorkoutSession & { pending?: string[] }

export function saveLocal(session: WorkoutSession, baseline: WorkoutSession | null) {
  const pending = changedExercises(session, baseline).flatMap(e => e.sets.map(set => set.id))
  return transaction("readwrite", store => store.put({ ...session, pending }))
}

export function removeLocal(id: string) {
  return transaction("readwrite", store => store.delete(id))
}

// Only restore drafts after the API confirms ownership and the active session ID.
// Older records have no pending flag and may lack schema_id.
export async function restoreDraft(session: WorkoutSession) {
  const local = await transaction<CachedSession | undefined>("readonly", store => store.get(session.id))
  if (!local || local.pending?.length === 0 || (local.schema_id && local.schema_id !== session.schema_id)
      || (local.status && local.status !== "in_progress")) return session

  const pending = local.pending && new Set(local.pending)
  const sets = new Map(local.exercises.flatMap(e => e.sets.map(set => [set.id, set] as const)))
  let changed = false
  const exercises = session.exercises.map(e => ({
    ...e,
    sets: e.sets.map(set => {
      const draft = sets.get(set.id)
      if (!draft || (pending && !pending.has(set.id)) || set.completed || (draft.completed === set.completed &&
          draft.reps === set.reps && draft.weight_kg === set.weight_kg)) return set
      changed = true
      return { ...set, reps: draft.reps, weight_kg: draft.weight_kg, completed: draft.completed }
    })
  }))
  return changed ? { ...session, exercises } : session
}
