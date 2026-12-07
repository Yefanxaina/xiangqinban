p = r'D:\123\xqban-v2\server\schema.sql'
s = open(p, encoding='utf-8').read()
if 'consult_slot' not in s:
    s = s.rstrip() + """

-- 医生预约时段
CREATE TABLE IF NOT EXISTS consult_slot (
  id          TEXT PRIMARY KEY,
  doctor_id   TEXT NOT NULL,
  slot_date   TEXT NOT NULL,
  period      TEXT NOT NULL CHECK (period IN ('am','pm')),
  start_time  TEXT NOT NULL,
  end_time    TEXT NOT NULL,
  capacity    INTEGER NOT NULL DEFAULT 4,
  booked_count INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at  INTEGER NOT NULL,
  UNIQUE (doctor_id, slot_date, period)
);

-- 预约记录
CREATE TABLE IF NOT EXISTS consult_appointment (
  appointment_no TEXT PRIMARY KEY,
  elder_id    TEXT NOT NULL,
  doctor_id   TEXT NOT NULL,
  slot_id     TEXT NOT NULL,
  symptom     TEXT,
  phone       TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','confirmed','completed','cancelled')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- 预约状态审计
CREATE TABLE IF NOT EXISTS consult_appointment_log (
  id         TEXT PRIMARY KEY,
  appointment_no TEXT NOT NULL,
  from_status TEXT,
  to_status  TEXT NOT NULL,
  actor      TEXT,
  note       TEXT,
  at         INTEGER NOT NULL
);
"""
    open(p, 'w', encoding='utf-8').write(s)
print('ok')
