from psycopg2 import pool
from psycopg2.extras import RealDictCursor
import os
from fastapi.concurrency import run_in_threadpool

print(os.getenv("DATABASE_URL"))

conn_pool = pool.ThreadedConnectionPool(
  minconn=1,
  maxconn=10,
  dsn=os.getenv("DATABASE_URL"),
)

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