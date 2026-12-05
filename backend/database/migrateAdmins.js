
"use strict";

function migrateAdmins(database) {
    if (!database) {
        throw new Error("A database connection is required.");
    }

    const migration = database.transaction(() => {
        database.exec(`
            CREATE TABLE IF NOT EXISTS admin_users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                token_version INTEGER NOT NULL DEFAULT 0,
                is_active INTEGER NOT NULL DEFAULT 1
                    CHECK (is_active IN (0, 1)),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS idx_admin_users_active
                ON admin_users(is_active);
        `);

        const columns = database.prepare(
            "PRAGMA table_info(admin_users)"
        ).all();

        const hasTokenVersion = columns.some(
            column => column.name === "token_version"
        );

        if (!hasTokenVersion) {
            database.exec(`
                ALTER TABLE admin_users
                ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0
            `);
        }
    });

    migration();
}

module.exports = migrateAdmins;
