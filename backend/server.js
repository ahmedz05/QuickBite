
require("dotenv").config();

// Initialize the database before loading application routes.
const db = require("./config/database");

// Apply database migrations before accepting requests.
const migrateCustomers = require("./database/migrateCustomers");
const migrateStaffTokenVersion = require("./database/migrateStaffTokenVersion");
const migrateAdmins = require("./database/migrateAdmins");

migrateCustomers(db);
migrateStaffTokenVersion(db);
migrateAdmins(db);

// Load the application only after database initialization and migrations.
const app = require("./app");

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
    console.log("------------------------------------");
    console.log("       QUICKBITE SERVER");
    console.log("------------------------------------");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`Health: http://localhost:${PORT}/api/health`);
    console.log(`Admin: http://localhost:${PORT}/admin.html`);
    console.log("Database: Connected");
    console.log("------------------------------------");
});

// Graceful shutdown
function shutdown() {
    console.log("\nShutting down QuickBite...");

    server.close(() => {
        db.close();
        console.log("Database connection closed.");
        process.exit(0);
    });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
