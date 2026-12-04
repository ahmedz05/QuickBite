
const express = require("express");
const db = require("../config/database");

const router = express.Router();

// GET /api/menu
// Browse available food items with optional filters.
router.get("/", (req, res, next) => {
    try {
        const { search, category, vendorId } = req.query;

        const conditions = [
            "menu_items.is_available = 1",
            "vendors.is_active = 1"
        ];

        const params = [];

        if (search !== undefined) {
            if (typeof search !== "string" || search.trim().length === 0 || search.length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "Search must contain between 1 and 100 characters."
                });
            }

            conditions.push("menu_items.name LIKE ?");
            params.push(`%${search.trim()}%`);
        }

        if (category !== undefined) {
            if (typeof category !== "string" || category.trim().length === 0 || category.length > 50) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid category."
                });
            }

            conditions.push("menu_items.category = ?");
            params.push(category.trim());
        }

        if (vendorId !== undefined) {
            const parsedVendorId = Number(vendorId);

            if (!Number.isSafeInteger(parsedVendorId) || parsedVendorId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid vendor ID."
                });
            }

            conditions.push("menu_items.vendor_id = ?");
            params.push(parsedVendorId);
        }

        const query = `
            SELECT
                menu_items.id,
                menu_items.vendor_id,
                vendors.name AS vendor_name,
                menu_items.name,
                menu_items.description,
                menu_items.category,
                menu_items.price,
                menu_items.image_url
            FROM menu_items
            INNER JOIN vendors
                ON vendors.id = menu_items.vendor_id
            WHERE ${conditions.join(" AND ")}
            ORDER BY vendors.name, menu_items.category, menu_items.name
        `;

        const items = db.prepare(query).all(...params);

        res.status(200).json({
            success: true,
            count: items.length,
            filters: {
                search: search || null,
                category: category || null,
                vendorId: vendorId || null
            },
            data: items
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/menu/:id
// Retrieve an individual available food item.
router.get("/:id", (req, res, next) => {
    try {
        const itemId = Number(req.params.id);

        if (!Number.isSafeInteger(itemId) || itemId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID."
            });
        }

        const item = db.prepare(`
            SELECT
                menu_items.id,
                menu_items.vendor_id,
                vendors.name AS vendor_name,
                menu_items.name,
                menu_items.description,
                menu_items.category,
                menu_items.price,
                menu_items.image_url
            FROM menu_items
            INNER JOIN vendors
                ON vendors.id = menu_items.vendor_id
            WHERE menu_items.id = ?
                AND menu_items.is_available = 1
                AND vendors.is_active = 1
        `).get(itemId);

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found or unavailable."
            });
        }

        res.status(200).json({
            success: true,
            data: item
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
