CREATE TABLE
    IF NOT EXISTS admins (
        username TEXT PRIMARY KEY,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        must_change_password INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE
    IF NOT EXISTS content_items (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL CHECK (category IN ('membership', 'class', 'profile')),
        title TEXT NOT NULL,
        data TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

CREATE INDEX IF NOT EXISTS idx_content_category_enabled ON content_items (category, enabled, sort_order);