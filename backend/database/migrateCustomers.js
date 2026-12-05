
const db = require("../config/database");

function migrateCustomers(database = db) {
    const migration = database.transaction(() => {
        database.exec(`
            CREATE TABLE IF NOT EXISTS customers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,

                account_type TEXT NOT NULL DEFAULT 'student'
                    CHECK (account_type IN ('student', 'ta', 'doctor')),

                is_active INTEGER NOT NULL DEFAULT 1
                    CHECK (is_active IN (0, 1)),

                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
        `);

        const orderColumns = database.prepare(
            "PRAGMA table_info(orders)"
        ).all();

        const hasCustomerId = orderColumns.some(
            column => column.name === "customer_id"
        );

        if (!hasCustomerId) {
            database.exec(`
                ALTER TABLE orders
                ADD COLUMN customer_id INTEGER
                REFERENCES customers(id)
                ON DELETE SET NULL;
            `);
        }

        // Customer authentication sessions.
        database.exec(`
            CREATE TABLE IF NOT EXISTS customer_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,

                customer_id INTEGER NOT NULL
                    REFERENCES customers(id)
                    ON DELETE CASCADE,

                session_id TEXT NOT NULL UNIQUE,

                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                expires_at TEXT NOT NULL,

                last_used_at TEXT,
                revoked_at TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_customer_sessions_customer
            ON customer_sessions(customer_id);

            CREATE INDEX IF NOT EXISTS idx_customer_sessions_expiry
            ON customer_sessions(expires_at);

            CREATE INDEX IF NOT EXISTS idx_customer_sessions_active
            ON customer_sessions(customer_id, revoked_at, expires_at);
        `);

        database.exec(`
            CREATE INDEX IF NOT EXISTS idx_orders_customer
            ON orders(customer_id);

            CREATE INDEX IF NOT EXISTS idx_customers_email
            ON customers(email);
        `);
    });

    migration();

    console.log(
        "QuickBite customer and session migration completed successfully."
    );
}

// Allow this migration to run independently from the terminal.
if (require.main === module) {
    try {
        migrateCustomers();
    } catch (error) {
        console.error("Customer migration failed:", error.message);
        process.exitCode = 1;
    } finally {
        db.close();
    }
}

module.exports = migrateCustomers;
