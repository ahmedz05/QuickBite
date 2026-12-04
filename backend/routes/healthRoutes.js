
const express = require("express");
const db = require("../config/database");

const router = express.Router();

router.get("/", (req, res) => {
    try {
        const result = db.prepare("SELECT 1 AS connected").get();

        res.status(200).json({
            success: true,
            message: "QuickBite API is running.",
            database: result.connected === 1 ? "Connected" : "Disconnected",
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        res.status(503).json({
            success: false,
            message: "Database connection failed."
        });
    }
});

module.exports = router;
