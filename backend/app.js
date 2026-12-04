
const express = require("express");
const path = require("path");

const healthRoutes = require("./routes/healthRoutes");
const vendorRoutes = require("./routes/vendorRoutes");
const menuRoutes = require("./routes/menuRoutes");

const app = express();

// Middleware
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// API routes
app.use("/api/health", healthRoutes);
app.use("/api/vendors", vendorRoutes);
app.use("/api/menu", menuRoutes);

// Serve frontend files
const frontendPath = path.join(__dirname, "../frontend");
app.use(express.static(frontendPath));

// Handle unknown API endpoints
app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found."
    });
});

// Handle unknown pages
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Page not found."
    });
});

// Centralized error handler
app.use((err, req, res, next) => {
    console.error("Application error:", err);

    res.status(err.status || 500).json({
        success: false,
        message: "An unexpected server error occurred."
    });
});

module.exports = app;
