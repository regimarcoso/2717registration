CREATE TABLE IF NOT EXISTS barbershop_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_date TEXT NOT NULL,
  booking_time TEXT NOT NULL,
  service TEXT NOT NULL,
  service_price INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'confirmed',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS barbershop_bookings_slot_unique
ON barbershop_bookings (booking_date, booking_time)
WHERE status = 'confirmed';

CREATE INDEX IF NOT EXISTS barbershop_bookings_date_idx
ON barbershop_bookings (booking_date, status);
