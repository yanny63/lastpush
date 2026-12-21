from fastapi import FastAPI, Form, HTTPException, Query, WebSocket, Depends, WebSocketException, status, WebSocketDisconnect
from fastapi.security import OAuth2PasswordBearer
from fastapi.middleware.cors import CORSMiddleware
from fastapi.concurrency import run_in_threadpool
from fastapi.staticfiles import StaticFiles
import psycopg2
from psycopg2 import pool
from psycopg2.extras import RealDictCursor
from psycopg2.errors import UniqueViolation
import dotenv
import os
from pydantic import EmailStr, BaseModel, ValidationError, Field
from utils.passwords import Passwords
from weekly_goal import WeeklyTarget, weekly_goal
import jwt
from datetime import datetime, timedelta, timezone
import secrets
import hashlib
from typing import Optional
from uuid import UUID

dotenv.load_dotenv()

base_url = os.getenv("BASE_URL")

app = FastAPI()
passwords = Passwords()

app.add_middleware(
  CORSMiddleware,
  allow_origins=['http://localhost:5173', 'https://lastpush.pages.dev', 'http://192.168.1.33:5173'],
  allow_credentials=True,
  allow_headers=['*'],
  allow_methods=['*']
)

app.mount("/uploads", StaticFiles(directory="images"), name="uploads")

auth_scheme = OAuth2PasswordBearer(tokenUrl='token', auto_error=False)

conn_pool = pool.ThreadedConnectionPool(
  minconn=1,
  maxconn=10,
  dsn=os.getenv("DATABASE_URL"),
)

SECRET_KEY = os.getenv("SECRET_KEY")

def _fetch_one(query, params=None):
  try:
    conn = conn_pool.getconn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
      cur.execute(query, params)
      return cur.fetchone()
  finally:
    conn_pool.putconn(conn)

def _fetch_all(query, params=None):
  try:
    conn = conn_pool.getconn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
      cur.execute(query, params)
      return cur.fetchall()
  finally:
    conn_pool.putconn(conn)

def _execute(query, params=None):
  try:
    conn = conn_pool.getconn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
      cur.execute(query, params)
      conn.commit()
  except:
    conn.rollback()
    raise
  finally:
    conn_pool.putconn(conn)

def _execute_get_one(query, params=None):
  try:
    conn = conn_pool.getconn()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
      cur.execute(query, params)
      row = cur.fetchone()
    conn.commit()
    return row
  finally:
    conn_pool.putconn(conn)

async def fetch_all(query, params=None):
  return await run_in_threadpool(_fetch_all, query, params)

async def fetch_one(query, params=None):
  return await run_in_threadpool(_fetch_one, query, params)

async def execute(query, params=None):
  return await run_in_threadpool(_execute, query, params)

async def execute_get_one(query, params=None):
  return await run_in_threadpool(_execute_get_one, query, params)

class Email(BaseModel):
  email: EmailStr

class User(BaseModel):
  username: str
  email: str
  password: str

@app.post("/register")
async def register(user: User):
  username = user.username
  email = user.email
  password = user.password
  try:
    user = Email(email=email)
  except ValidationError:
    raise HTTPException(status_code=422, detail="Niepoprawny adres email")
  b = passwords.hashPassword(password)

  try:
    row = await execute_get_one(
      "INSERT INTO users (username, email, password, verified) VALUES (%s, %s, %s, %s) RETURNING id", (username, email, b.decode(), True)
    )
  
  except UniqueViolation as e:
    constraint = e.diag.constraint_name
    if constraint == "users_username_key":
      raise HTTPException(status_code=409, detail="Ta nazwa użytkownika jest już zajęta")
    elif constraint == "users_email_key":
      raise HTTPException(status_code=490, detail="Użytkownik z tym adresem już istnieje")
    else:
      raise HTTPException(status_code=409, detail="Naruszenie unikalności danych")

from utils.ws import RegistrationWebsockets
registrationWs = RegistrationWebsockets()

class Login(BaseModel):
  identifier: str
  password: str

@app.post("/login")
async def login(user: Login):
  u = await fetch_one(
    "SELECT * FROM users WHERE email = %s OR username = %s", (user.identifier, user.identifier)
  )

  if not u:
    raise HTTPException(status_code=401, detail="Nieprawidłowy login lub hasło")
  
  if not passwords.checkPassword(u.get('password'), user.password):
    raise HTTPException(status_code=401, detail="Nieprawidłowy email lub hasło")

  token = jwt.encode({
    "sub": u.get('id'),
    "role": u.get('role')
  }, SECRET_KEY, "HS256")

  return {"token": token}

@app.websocket("/ws/verify")
async def wsVerify(websocket: WebSocket, session: Optional[str] = None):
  if not session or session == 'null':
    await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
    return

  await registrationWs.connect(session, websocket)

  try:
    while True:
      data = await websocket.receive_json()
      verified = data.get("verified", False)

      if verified:
          await registrationWs.disconnect(session)
  except WebSocketDisconnect:
    await registrationWs.disconnect(session)

@app.get("/me")
async def getMe(token = Depends(auth_scheme)):
  if not token:
    raise HTTPException(status_code=404)

  try:
    payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
  except jwt.ExpiredSignatureError:
    raise HTTPException(status_code=401, detail="Token wygasł", headers={"WWW-Authenticate": "Bearer"})
  except jwt.InvalidTokenError:
    raise HTTPException(status_code=401, detail="Nieprawidłowy token", headers={"WWW-Authenticate": "Bearer"})

  user = await fetch_one(
    "SELECT id, username, email, avatar, created_at, verified, role FROM users WHERE id = %s", (payload.get("sub"),)
  )
  
  if not user:
    raise HTTPException(status_code=404, detail="Taki użytkownik nie istnieje")

  proper_date = user.get("created_at").isoformat()
  user["created_at"] = proper_date

  return user

@app.get("/profile/{id}")
async def profile(id: str, token = Depends(auth_scheme)):
  try:
    payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
    user_id = payload.get('sub')
  except:
    user_id = None

  try: 
    profile = await fetch_one(
      """SELECT u.username, u.avatar, u.created_at, COUNT(f.friend_id) AS friends_count, fr.status,
      EXISTS (
        SELECT 1 
        FROM friends AS relation
        WHERE relation.user_id = u.id AND relation.friend_id = %s OR relation.user_id = %s AND relation.friend_id = u.id
      ) AS is_friend
      FROM users AS u
      LEFT JOIN friends AS f 
        ON f.user_id = u.id OR f.friend_id = u.id
        AND f.status = 'accepted'
      LEFT JOIN friends AS fr 
        ON fr.user_id = u.id OR f.friend_id = u.id
        AND fr.status = 'pending'
      WHERE u.id = %s
      GROUP BY u.id, u.username, u.avatar, u.created_at, fr.status""", (user_id, user_id, id)
    )
  except psycopg2.DataError:
    raise HTTPException(status_code=404)

  return profile

@app.post("/friend")
async def friend(token = Depends(auth_scheme), friend_id: str = Query(...)):
  try:
    payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
  except jwt.InvalidTokenError:
    raise HTTPException(status_code=401, detail="Zły token")

  await execute(
    """INSERT INTO friends (user_id, friend_id) VALUES (%s, %s) ON CONFLICT DO NOTHING""", (payload.get('sub', None), friend_id)
  )

  return {"status": 200}

@app.post("/unfriend")
async def unfriend(token = Depends(auth_scheme), friend_id: str = Query(...)):
  try:
    payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
  except jwt.InvalidTokenError:
    raise HTTPException(status_code=401, detail="Zły token")

  await execute(
    """DELETE FROM friends WHERE user_id = %s AND friend_id = %s AND status != %s""", (payload.get('user_id', None), friend_id, 'blocked')
  )

  return {"status": 200}

@app.get("/api/exercises")
async def exercises(startId: int = Query(...)):
  limit = 20
  e = await fetch_all("SELECT * FROM exercises WHERE id > %s ORDER BY id ASC LIMIT %s", (startId, limit))
  print(e)
  return {
    "limit": 20,
    "current_start_id": startId,
    "next_start_id": e[-1]["id"] if e else startId,
    "exercises": e
  }

@app.get("/api/exercises/info")
async def exercisesInfo():
  count = await fetch_all("SELECT COUNT(id) FROM exercises")

  return {
    "count": count[0].get("count")
  }

class Exercises(BaseModel):
  id: int
  name: str
  muscle_group: str
  equipment: str
  movement_type: str
  is_compound: bool
  description: Optional[str] = None
  sets: int
  reps: str
  rest_seconds: int

class Workout(BaseModel):
  name: str
  exercises: list[Exercises]
  when: Optional[int] = None

@app.post("/workout")
async def saveWorkout(workout: Workout, token: str = Depends(auth_scheme)):
  if not token:
    raise HTTPException(status_code=401, detail="Zaloguj się, aby zapisać trening")

  try:
    payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
  except jwt.ExpiredSignatureError:
    raise HTTPException(status_code=401, detail="Token wygasł", headers={"WWW-Authenticate": "Bearer"})
  except jwt.InvalidTokenError:
    raise HTTPException(status_code=401, detail="Nieprawidłowy token", headers={"WWW-Authenticate": "Bearer"})

  user_id = payload.get('sub')

  schema = await execute_get_one(
    "INSERT INTO workout_schemas (user_id, name) VALUES (%s, %s) RETURNING id", (user_id, workout.name)
  )

  if workout.when:
    await execute(
      "INSERT INTO workout_schedule_days (schema_id, weekday) VALUES (%s, %s)", (schema.get('id'), workout.when)
    )

  for index, exercise in enumerate(workout.exercises):
    min_reps = exercise.reps.split("-")[0]
    max_reps = exercise.reps.split("-")[1]

    await execute(
      """INSERT INTO workout_schema_exercises (schema_id, exercise_id, position, target_sets, target_reps_min, target_reps_max, rest_seconds)
      VALUES (%s, %s, %s, %s, %s, %s, %s)""", (schema.get('id'), exercise.id, index + 1, exercise.sets, min_reps, max_reps, exercise.rest_seconds)
    )

@app.get("/workouts")
async def workouts(token: str = Depends(auth_scheme)):
  if not token:
    raise HTTPException(status_code=401, detail="Zaloguj się, aby zobaczyć swoje treningi")

  try:
    payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
  except jwt.ExpiredSignatureError:
    raise HTTPException(status_code=401, detail="Token wygasł", headers={"WWW-Authenticate": "Bearer"})
  except jwt.InvalidTokenError:
    raise HTTPException(status_code=401, detail="Nieprawidłowy token", headers={"WWW-Authenticate": "Bearer"})

  user_id = payload.get('sub')

  workouts = await fetch_all(
    """SELECT * FROM workout_schemas WHERE user_id = %s""", (user_id,)
  )

  for w in workouts:
    exercises = await fetch_all(
      """SELECT e.name AS exercise_name, wse.position, wse.target_sets, wse.rest_seconds
      FROM workout_schema_exercises AS wse 
      LEFT JOIN exercises AS e ON e.id = wse.exercise_id
      WHERE wse.schema_id = %s""", (w.get("id"),)
    )

    weekdays = await fetch_all(
      "SELECT weekday FROM workout_schedule_days WHERE schema_id = %s", (w.get('id'),)
    )

    w["exercises"] = list(exercises)
    w["weekdays"] = list(weekdays)

    currentDay = datetime.now().weekday() + 1

    nextWorkout = await fetch_one(
      """SELECT w.id, w.name, w.created_at, w.updated_at, d.weekday FROM workout_schedule_days AS d
      LEFT JOIN workout_schemas AS w ON w.id = d.schema_id
      WHERE weekday >= %s AND w.user_id = %s""", (currentDay, user_id)
    )

    if not nextWorkout:
      nextWorkout = await fetch_one(
        """SELECT w.id, w.name, w.created_at, w.updated_at, d.weekday FROM workout_schedule_days AS d
        LEFT JOIN workout_schemas AS w ON w.id = d.schema_id
        WHERE user_id = %s ORDER BY d.weekday ASC LIMIT 1""", (user_id,)
      )

  return {
    "workout": workouts,
    "next_workout": nextWorkout
  }

async def get_workout_data(workout_id: str, user_id: str):
  workout = await fetch_one(
    """SELECT w.id, w.name, wd.weekday
    FROM workout_schemas AS w
    LEFT JOIN workout_schedule_days AS wd ON wd.schema_id = w.id
    WHERE w.id = %s AND w.user_id = %s""", (workout_id, user_id))

  if not workout:
    return None

  exercises = await fetch_all(
    """SELECT e.id, e.name AS exercise_name, e.image_url, e.muscle_group, we.position, we.target_sets, we.target_reps_min, we.target_reps_max, we.rest_seconds
      FROM workout_schema_exercises AS we
      LEFT JOIN exercises AS e ON e.id = we.exercise_id
      WHERE we.schema_id = %s
      ORDER BY we.position""", (workout_id,)
  )

  workout["exercises"] = exercises
  
  return workout

@app.get("/workout/{workout_id}")
async def w(workout_id: str, token: str = Depends(auth_scheme)):
  try: 
    payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
  except jwt.ExpiredSignatureError:
    raise HTTPException(status_code=401, detail="Token wygasł", headers={"WWW-Authenticate": "Bearer"})
  except jwt.InvalidTokenError:
    raise HTTPException(status_code=401, detail="Nieprawidłowy token", headers={"WWW-Authenticate": "Bearer"})

  user_id = payload.get("sub")

  workout = await get_workout_data(workout_id, user_id)
  if not workout:
    raise HTTPException(status_code=404, detail="Nie znaleziono treningu")
  
  return workout

def session_user(token: str = Depends(auth_scheme)):
  try:
    return jwt.decode(token, SECRET_KEY, algorithms=["HS256"])["sub"]
  except (jwt.InvalidTokenError, KeyError):
    raise HTTPException(status_code=401, detail="Nieprawidłowy lub wygasły token", headers={"WWW-Authenticate": "Bearer"})


@app.get("/api/workouts/weekly-goal")
def read_weekly_goal(tz: str = "UTC", user_id: str = Depends(session_user)):
  return weekly_goal(conn_pool, user_id, tz)


@app.put("/api/workouts/weekly-goal")
def set_weekly_goal(body: WeeklyTarget, tz: str = "UTC", user_id: str = Depends(session_user)):
  return weekly_goal(conn_pool, user_id, tz, body.target)


def load_session(schema_id, user_id, create=False):
  conn = conn_pool.getconn()
  try:
    with conn, conn.cursor(cursor_factory=RealDictCursor) as cur:
      # Serialize starts for this plan so concurrent clicks resume the same session.
      cur.execute(
        """SELECT id, name FROM workout_schemas WHERE id = %s AND user_id = %s"""
        + (" FOR UPDATE" if create else ""), (schema_id, user_id)
      )
      plan = cur.fetchone()
      if not plan:
        raise HTTPException(404, "Nie znaleziono szablonu treningu")

      cur.execute(
        """SELECT id, schema_id, name AS workout_name, started_at, status
           FROM workouts WHERE schema_id = %s AND user_id = %s AND status = 'in_progress'
           ORDER BY started_at DESC NULLS LAST, id LIMIT 1""", (schema_id, user_id)
      )
      session = cur.fetchone()
      if not session:
        if not create:
          return None
        cur.execute(
          """INSERT INTO workouts (user_id, schema_id, name, status, started_at)
             VALUES (%s, %s, %s, 'in_progress', now())
             RETURNING id, schema_id, name AS workout_name, started_at, status""",
          (user_id, schema_id, plan["name"])
        )
        session = cur.fetchone()
        cur.execute(
          """WITH inserted AS (
               INSERT INTO workout_exercises
                 (workout_id, exercise_id, position, target_sets, target_reps_min, target_reps_max, rest_seconds)
               SELECT %s, exercise_id, position, target_sets, target_reps_min, target_reps_max, rest_seconds
               FROM workout_schema_exercises WHERE schema_id = %s
               RETURNING id, target_sets, target_reps_min
             )
             INSERT INTO workout_sets (workout_exercise_id, set_number, reps)
             SELECT id, n, COALESCE(target_reps_min, 8)
             FROM inserted CROSS JOIN LATERAL generate_series(1, target_sets) AS n""",
          (session["id"], schema_id)
        )

      cur.execute("SELECT min(weekday) AS weekday FROM workout_schedule_days WHERE schema_id = %s", (schema_id,))
      session["weekday"] = cur.fetchone()["weekday"]
      cur.execute(
        """SELECT e.id, ex.name AS exercise_name, ex.muscle_group, e.position, e.notes,
                  e.rest_seconds, e.target_reps_min, e.target_reps_max, e.target_sets, ex.image_url,
                  COALESCE(json_agg(s ORDER BY s.set_number) FILTER (WHERE s.id IS NOT NULL), '[]') AS sets
           FROM workout_exercises e
           JOIN exercises ex ON ex.id = e.exercise_id
           LEFT JOIN workout_sets s ON s.workout_exercise_id = e.id
           WHERE e.workout_id = %s GROUP BY e.id, ex.id ORDER BY e.position""", (session["id"],)
      )
      session["exercises"] = cur.fetchall()
      if not session["exercises"] or any(not e["sets"] for e in session["exercises"]):
        raise HTTPException(409, "Trening nie zawiera kompletu ćwiczeń i serii")
      return session
  finally:
    conn_pool.putconn(conn)


@app.get("/session/{schema_id}")
def find_workout(schema_id: UUID, user_id: str = Depends(session_user)):
  return load_session(str(schema_id), user_id)


@app.post("/session")
def new_session(schema_id: UUID, user_id: str = Depends(session_user)):
  return load_session(str(schema_id), user_id, create=True)


class SessionSet(BaseModel):
  id: UUID
  completed: bool = False
  reps: int = Field(default=0, ge=0)
  weight_kg: float = Field(default=0, ge=0)
  rest_seconds: int | None = Field(default=None, ge=0)
  is_warmup: bool = False
  completed_at: datetime | None = None

class SessionExercise(BaseModel):
  id: UUID
  sets: list[SessionSet]

class SessionUpdate(BaseModel):
  exercises: list[SessionExercise]
  finished: bool = False

@app.patch("/session/{session_id}")
def update_session(session_id: UUID, session: SessionUpdate, user_id: str = Depends(session_user)):
  conn = conn_pool.getconn()
  try:
    with conn, conn.cursor(cursor_factory=RealDictCursor) as cur:
      cur.execute(
        """SELECT id FROM workouts WHERE id = %s AND user_id = %s AND status = 'in_progress' FOR UPDATE""",
        (str(session_id), user_id)
      )
      if not cur.fetchone():
        raise HTTPException(404, "Nie znaleziono aktywnej sesji")
      for exercise in session.exercises:
        for item in exercise.sets:
          cur.execute(
            """UPDATE workout_sets s SET weight_kg = %s, reps = %s, rest_seconds = %s,
                 completed = %s, completed_at = %s
               FROM workout_exercises e WHERE s.id = %s AND s.workout_exercise_id = e.id
                 AND e.id = %s AND e.workout_id = %s""",
            (item.weight_kg, item.reps, item.rest_seconds, item.completed, item.completed_at,
             str(item.id), str(exercise.id), str(session_id))
          )
          if not cur.rowcount:
            raise HTTPException(409, "Seria nie należy do tej sesji")
      if session.finished:
        cur.execute(
          "UPDATE workouts SET status = 'finished', ended_at = now() WHERE id = %s", (str(session_id),)
        )
  finally:
    conn_pool.putconn(conn)


@app.get("/api/workouts/count")
async def get_monthly_workout_count(year: str = Query(...), month: str = Query(...), token: str = Depends(auth_scheme)):
  if not token:
    raise HTTPException(401, detail="Brak tokenu", headers={"WWW-Authenticate": "Bearer"})

  try:
    payload = jwt.decode(token, SECRET_KEY, ["HS256"])
  except jwt.ExpiredSignatureError as e:
    raise HTTPException(status_code=401, detail="Token wygasł", headers={"WWW-Authenticate": "Bearer"})
  except jwt.InvalidTokenError:
    raise HTTPException(status_code=401, detail="Nieprawidłowy token", headers={"WWW-Authenticate": "Bearer"})

  month = int(month)
  year = int(year)
  start = datetime(year, month + 1, 1, tzinfo=timezone.utc)

  if month == 11:
    end = datetime(year, 1, 1, tzinfo=timezone.utc)
  else:
    end = datetime(year, month + 2, 1, tzinfo=timezone.utc)

  count = await fetch_one(
    """SELECT COUNT(*) FROM workouts WHERE user_id = %s AND ended_at >= %s AND ended_at < %s AND status = %s""", (payload.get("sub"), start, end, 'finished')
  )
  
  return count