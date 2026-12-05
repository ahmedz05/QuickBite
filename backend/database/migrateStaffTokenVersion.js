
const db = require("../config/database");

function migrateStaffTokenVersion(database = db) {
    const migration = database.transaction(() => {
        const columns = database.prepare(
            "PRAGMA table_info(staff_users)"
        ).all();

        const hasTokenVersion = columns.some(
            column => column.name === "token_version"
        );

        if (!hasTokenVersion) {
            database.exec(`
                ALTER TABLE staff_users
                ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0
                CHECK (token_version >= 0);
            `);
        }
    });

    migration();

    console.log(
        "QuickBite staff token-version migration completed successfully."
    );
}

// Allow this migration to run independently from the terminal.
if (require.main === module) {
    try {
        migrateStaffTokenVersion();
    } catch (error) {
        console.error(
            "Staff token-version migration failed:",
            error.message
        );
        process.exitCode = 1;
    } finally {
        db.close();
    }
}

module.exports = migrateStaffTokenVersion;
