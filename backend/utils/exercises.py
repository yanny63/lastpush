import psycopg2
from psycopg2.extras import execute_values

import json
import os
from dotenv import load_dotenv

load_dotenv()

with open("../data/exercises.json") as j:
  exercises = json.load(j)

connection = psycopg2.connect(
  host="localhost",
  database="gym_app",
  user=os.getenv("DATABASE_USER"),
  password=os.getenv("DATABASE_PASSWORD")
)

def insertExercises():
  if not exercises:
    return

  query = """INSERT INTO exercises (
    name,
    muscle_group,
    equipment,
    movement_type,
    is_compound,
    image_url
  ) VALUES %s"""

  try:
    with connection:
      with connection.cursor() as cur:
        values = [
          (
            exercise["name"],
            exercise["muscle_group"],
            exercise["equipment"],
            exercise["movement_type"],
            exercise["is_compound"],
            exercise["image_url"]
          )
          for exercise in exercises
        ]
        execute_values(cur, query, values)
  except Exception as e:
    print(f"Error: {e}")

def updateExercises():
  with open("../data/exercises_with_videos.json") as f:
    exercises = json.load(f)

  try:
      with connection:
        with connection.cursor() as cur:
          query = "UPDATE exercises SET video_url = %s WHERE name = %s AND muscle_group = %s"
          values = [
            (exercise["video_url"], exercise["name"], exercise["muscle_group"])
            for exercise in exercises
          ]
          cur.executemany(query, values)

  except Exception as e:
    print(f"Error: {e}")

updateExercises()