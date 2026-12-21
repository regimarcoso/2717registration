CREATE TABLE IF NOT EXISTS registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    date_of_birth TEXT NOT NULL,
    mobile TEXT NOT NULL,
    email TEXT NOT NULL,
    address TEXT NOT NULL,
    suburb TEXT NOT NULL,
    city TEXT NOT NULL,
    postcode TEXT NOT NULL,
    country TEXT DEFAULT 'New Zealand',
    membership TEXT,
    email_status TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE registrations
ADD COLUMN admin_email_status TEXT DEFAULT 'pending';

CREATE INDEX IF NOT EXISTS idx_registrations_email
ON registrations(email);

CREATE INDEX IF NOT EXISTS idx_registrations_created
ON registrations(created_at);