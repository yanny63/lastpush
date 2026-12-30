from utils.db import fetch_one, fetch_all
import datetime 
import numpy as np
async def get_total_workouts(user_id: str):
  r = await fetch_one(
    "SELECT COUNT(*) FROM workouts WHERE user_id = %s AND status = 'finished'", (user_id,)
  )

  return r.get("count")

async def get_total_training_time(user_id: str):
  t = await fetch_all(
    "SELECT started_at, ended_at FROM workouts WHERE user_id = %s AND status = 'finished'", (user_id,)
  )
  
  total = 0
  for row in t:
    started_at: datetime.datetime = row.get("started_at")
    ended_at: datetime.datetime = row.get("ended_at")
    total += np.round((ended_at - started_at).total_seconds() / 60, 2)
  return total

async def get_streak_weeks(user_id: str):
  await fetch_one()