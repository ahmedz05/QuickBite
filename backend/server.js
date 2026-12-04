
require("dotenv").config();

const app = require("./app");
const db = require("./config/database");

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
    console.log("------------------------------------");
    console.log("       QUICKBITE SERVER");
    console.log("------------------------------------");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`Health: http://localhost:${PORT}/api/health`);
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
