from datetime import timedelta

from fastapi import HTTPException
from pydantic import BaseModel, Field
from psycopg2.extras import RealDictCursor


class WeeklyTarget(BaseModel):
  target: int = Field(strict=True, ge=1, le=7)


def save_target(cur, user_id, target):
  cur.execute("SELECT id FROM users WHERE id = %s FOR UPDATE", (user_id,))
  if not cur.fetchone():
    raise HTTPException(401, "Nie znaleziono użytkownika")
  cur.execute(
    """SELECT id, target_value FROM user_goals
       WHERE user_id = %s AND goal_id = 1 AND title = 'Cel tygodniowy' AND status = 'active'""",
    (user_id,)
  )
  current = cur.fetchone()
  if current and current["target_value"] == target:
    return
  if current:
    cur.execute("UPDATE user_goals SET status = 'archived' WHERE id = %s", (current["id"],))
  cur.execute(
    """INSERT INTO user_goals (user_id, title, goal_id, target_value, created_at)
       VALUES (%s, 'Cel tygodniowy', 1, %s, clock_timestamp())""", (user_id, target)
  )


def summarize(today, goals, scheduled, sessions):
  monday = today - timedelta(days=today.weekday())
  daily = [0] * 7
  weekly = {}
  volume = completed_sets = total_sets = duration = 0
  for row in sessions:
    day = row["day"]
    week = day - timedelta(days=day.weekday())
    weekly[week] = weekly.get(week, 0) + 1
    if week == monday:
      daily[day.weekday()] += 1
      volume += row["volume"]
      duration += row["duration"]
      completed_sets += row["completed_sets"]
      total_sets += row["total_sets"]

  target = None
  streak = 0
  history = []
  if goals:
    week = goals[0]["week"]
    index = 0
    while week <= monday:
      while index < len(goals) and goals[index]["week"] <= week:
        target = int(goals[index]["target_value"])
        index += 1
      achieved = weekly.get(week, 0) >= target
      if achieved:
        streak += 1
      elif week < monday:
        streak = 0
      if week < monday:
        history.append(achieved)
      week += timedelta(days=7)

  count = sum(daily)
  progress = expected = 0
  status = "no_goal"
  if target:
    day = today.isoweekday()
    expected = (target * sum(d <= day for d in scheduled) // len(scheduled)
                if scheduled else target * day // 7)
    progress = min(100, round(count * 100 / target))
    if count > target:
      status = "exceeded"
    elif count == target:
      status = "achieved"
    elif count < expected:
      status = "behind"
    elif count > expected:
      status = "ahead"
    else:
      status = "on_track"

  recent = history[-8:]
  return {
    "target": target, "completed": count, "progress": progress, "status": status,
    "expected": expected, "daily": daily, "scheduled": scheduled,
    "week_start": monday, "today": today.isoweekday(), "streak": streak,
    "consistency": round(100 * sum(recent) / len(recent)) if recent else None,
    "weeks_tracked": len(recent), "volume_kg": round(volume, 2),
    "duration_minutes": round(duration / 60), "completed_sets": completed_sets,
    "total_sets": total_sets
  }


def weekly_goal(pool, user_id, tz, target=None):
  conn = pool.getconn()
  try:
    with conn, conn.cursor(cursor_factory=RealDictCursor) as cur:
      cur.execute("SELECT name FROM pg_timezone_names WHERE name = %s", (tz,))
      if not cur.fetchone():
        raise HTTPException(422, "Nieznana strefa czasowa")
      if target is not None:
        save_target(cur, user_id, target)
      cur.execute("SELECT (clock_timestamp() AT TIME ZONE %s)::date AS today", (tz,))
      today = cur.fetchone()["today"]
      cur.execute(
        """SELECT date_trunc('week', created_at AT TIME ZONE %s)::date AS week, target_value
           FROM user_goals WHERE user_id = %s AND goal_id = 1 AND title = 'Cel tygodniowy'
             AND status IN ('active', 'archived') ORDER BY created_at""", (tz, user_id)
      )
      goals = cur.fetchall()
      start = goals[0]["week"] if goals else today - timedelta(days=today.weekday())
      cur.execute(
        """SELECT DISTINCT d.weekday FROM workout_schedule_days d
           JOIN workout_schemas p ON p.id = d.schema_id
           WHERE p.user_id = %s AND d.weekday BETWEEN 1 AND 7 ORDER BY d.weekday""", (user_id,)
      )
      scheduled = [row["weekday"] for row in cur.fetchall()]
      cur.execute(
        """SELECT (w.ended_at AT TIME ZONE %s)::date AS day,
                  GREATEST(0, EXTRACT(EPOCH FROM w.ended_at - w.started_at)) AS duration,
                  COUNT(*) AS total_sets, COUNT(*) FILTER (WHERE s.completed) AS completed_sets,
                  COALESCE(SUM(s.weight_kg * s.reps) FILTER (WHERE s.completed), 0) AS volume
           FROM workouts w JOIN workout_exercises e ON e.workout_id = w.id
           JOIN workout_sets s ON s.workout_exercise_id = e.id
           WHERE w.user_id = %s AND w.status = 'finished' AND NOT s.is_warmup
             AND w.ended_at >= (%s::timestamp AT TIME ZONE %s) AND w.ended_at <= now()
           GROUP BY w.id HAVING bool_or(s.completed)""", (tz, user_id, start, tz)
      )
      return summarize(today, goals, scheduled, cur.fetchall())
  finally:
    pool.putconn(conn)
