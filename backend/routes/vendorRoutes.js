
const express = require("express");
const db = require("../config/database");

const router = express.Router();

// GET /api/vendors
// Retrieve all active vendors.
router.get("/", (req, res, next) => {
    try {
        const vendors = db.prepare(`
            SELECT
                id,
                name,
                description
            FROM vendors
            WHERE is_active = 1
            ORDER BY name ASC
        `).all();

        res.status(200).json({
            success: true,
            count: vendors.length,
            data: vendors
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/vendors/:id/menu
// Retrieve an active vendor and its available menu items.
router.get("/:id/menu", (req, res, next) => {
    try {
        const vendorId = Number(req.params.id);

        if (!Number.isSafeInteger(vendorId) || vendorId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid vendor ID."
            });
        }

        const vendor = db.prepare(`
            SELECT id, name, description
            FROM vendors
            WHERE id = ? AND is_active = 1
        `).get(vendorId);

        if (!vendor) {
            return res.status(404).json({
                success: false,
                message: "Vendor not found."
            });
        }

        const menu = db.prepare(`
            SELECT
                id,
                name,
                description,
                category,
                price,
                image_url,
                is_available
            FROM menu_items
            WHERE vendor_id = ? AND is_available = 1
            ORDER BY category, name
        `).all(vendorId);

        res.status(200).json({
            success: true,
            data: {
                vendor,
                menu,
                count: menu.length
            }
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/vendors/:id
// Retrieve individual vendor information.
router.get("/:id", (req, res, next) => {
    try {
        const vendorId = Number(req.params.id);

        if (!Number.isSafeInteger(vendorId) || vendorId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid vendor ID."
            });
        }

        const vendor = db.prepare(`
            SELECT id, name, description
            FROM vendors
            WHERE id = ? AND is_active = 1
        `).get(vendorId);

        if (!vendor) {
            return res.status(404).json({
                success: false,
                message: "Vendor not found."
            });
        }

        res.status(200).json({
            success: true,
            data: vendor
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
