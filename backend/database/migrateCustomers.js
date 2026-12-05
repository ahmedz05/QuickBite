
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

        database.exec(`
            CREATE INDEX IF NOT EXISTS idx_orders_customer
            ON orders(customer_id);

            CREATE INDEX IF NOT EXISTS idx_customers_email
            ON customers(email);
        `);
    });

    migration();

    console.log("QuickBite customer migration completed successfully.");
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
