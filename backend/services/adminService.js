
"use strict";

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/database");

function createError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;

    if (
        typeof secret !== "string" ||
        secret.length < 32 ||
        secret === "replace_this_with_a_long_random_secret_before_deployment"
    ) {
        throw createError(
            "JWT_SECRET is missing or insecure. Configure it in the root .env file.",
            500
        );
    }

    return secret;
}

function login(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw createError("Invalid login request.");
    }

    const username =
        typeof payload.username === "string"
            ? payload.username.trim()
            : "";

    const password =
        typeof payload.password === "string"
            ? payload.password
            : "";

    if (
        username.length === 0 ||
        username.length > 80 ||
        password.length === 0 ||
        password.length > 200
    ) {
        throw createError("Username and password are required.");
    }

    const admin = db.prepare(`
        SELECT id, username, password_hash, token_version, is_active
        FROM admin_users
        WHERE username = ?
    `).get(username);

    if (
        !admin ||
        admin.is_active !== 1 ||
        !bcrypt.compareSync(password, admin.password_hash)
    ) {
        throw createError("Invalid username or password.", 401);
    }

    const token = jwt.sign(
        {
            type: "admin",
            tokenVersion: admin.token_version
        },
        getJwtSecret(),
        {
            subject: String(admin.id),
            expiresIn: "8h"
        }
    );

    return {
        token,
        expires_in: "8h",
        admin: {
            id: admin.id,
            username: admin.username
        }
    };
}

function resetPassword(adminId, passwordHash) {
    if (!Number.isSafeInteger(adminId) || adminId <= 0) {
        throw createError("Invalid admin account ID.");
    }

    if (typeof passwordHash !== "string" || passwordHash.length === 0) {
        throw createError("A valid password hash is required.");
    }

    const transaction = db.transaction(() => {
        const result = db.prepare(`
            UPDATE admin_users
            SET password_hash = ?, token_version = token_version + 1
            WHERE id = ?
        `).run(passwordHash, adminId);

        if (result.changes !== 1) {
            throw createError("Admin account not found.", 404);
        }

        return db.prepare(`
            SELECT id, username, token_version
            FROM admin_users
            WHERE id = ?
        `).get(adminId);
    });

    return transaction();
}

function getOverview() {
    return {
        vendors: db.prepare(
            "SELECT COUNT(*) AS total FROM vendors"
        ).get().total,

        activeVendors: db.prepare(
            "SELECT COUNT(*) AS total FROM vendors WHERE is_active = 1"
        ).get().total,

        menuItems: db.prepare(
            "SELECT COUNT(*) AS total FROM menu_items"
        ).get().total,

        availableMenuItems: db.prepare(
            "SELECT COUNT(*) AS total FROM menu_items WHERE is_available = 1"
        ).get().total,

        customers: db.prepare(
            "SELECT COUNT(*) AS total FROM customers"
        ).get().total,

        orders: db.prepare(
            "SELECT COUNT(*) AS total FROM orders"
        ).get().total
    };
}

function getVendors() {
    return db.prepare(`
        SELECT
            v.id,
            v.name,
            v.description,
            v.is_active,
            v.created_at,
            (
                SELECT COUNT(*)
                FROM menu_items mi
                WHERE mi.vendor_id = v.id
            ) AS menu_item_count,
            (
                SELECT COUNT(*)
                FROM vendor_orders vo
                WHERE vo.vendor_id = v.id
            ) AS order_count
        FROM vendors v
        ORDER BY v.name COLLATE NOCASE ASC
    `).all().map(vendor => ({
        ...vendor,
        is_active: vendor.is_active === 1
    }));
}

function updateVendorStatus(vendorId, isActive) {
    if (!Number.isSafeInteger(vendorId) || vendorId <= 0) {
        throw createError("Invalid vendor ID.");
    }

    if (typeof isActive !== "boolean") {
        throw createError("is_active must be a boolean value.");
    }

    const result = db.prepare(`
        UPDATE vendors
        SET is_active = ?
        WHERE id = ?
    `).run(isActive ? 1 : 0, vendorId);

    if (result.changes !== 1) {
        throw createError("Vendor not found.", 404);
    }

    return db.prepare(`
        SELECT id, name, description, is_active, created_at
        FROM vendors
        WHERE id = ?
    `).get(vendorId);
}

function getMenuItems() {
    return db.prepare(`
        SELECT
            mi.id,
            mi.vendor_id,
            v.name AS vendor_name,
            mi.name,
            mi.description,
            mi.category,
            mi.price,
            mi.image_url,
            mi.is_available,
            mi.created_at
        FROM menu_items mi
        INNER JOIN vendors v ON v.id = mi.vendor_id
        ORDER BY v.name COLLATE NOCASE ASC, mi.name COLLATE NOCASE ASC
    `).all().map(item => ({
        ...item,
        is_available: item.is_available === 1
    }));
}

function updateMenuAvailability(itemId, isAvailable) {
    if (!Number.isSafeInteger(itemId) || itemId <= 0) {
        throw createError("Invalid menu item ID.");
    }

    if (typeof isAvailable !== "boolean") {
        throw createError("is_available must be a boolean value.");
    }

    const result = db.prepare(`
        UPDATE menu_items
        SET is_available = ?
        WHERE id = ?
    `).run(isAvailable ? 1 : 0, itemId);

    if (result.changes !== 1) {
        throw createError("Menu item not found.", 404);
    }

    return db.prepare(`
        SELECT
            mi.id,
            mi.vendor_id,
            v.name AS vendor_name,
            mi.name,
            mi.description,
            mi.category,
            mi.price,
            mi.image_url,
            mi.is_available
        FROM menu_items mi
        INNER JOIN vendors v ON v.id = mi.vendor_id
        WHERE mi.id = ?
    `).get(itemId);
}

function getCustomers() {
    return db.prepare(`
        SELECT
            id,
            full_name,
            email,
            account_type,
            is_active,
            created_at
        FROM customers
        ORDER BY created_at DESC
    `).all().map(customer => ({
        ...customer,
        is_active: customer.is_active === 1
    }));
}

function getAllOrders() {
    const orders = db.prepare(`
        SELECT
            id,
            order_number,
            customer_id,
            student_name,
            student_email,
            total_amount,
            payment_method,
            payment_status,
            created_at
        FROM orders
        ORDER BY created_at DESC
    `).all();

    const vendorOrders = db.prepare(`
        SELECT
            vo.id,
            vo.order_id,
            vo.vendor_id,
            v.name AS vendor_name,
            vo.suborder_number,
            vo.total_amount,
            vo.pickup_time,
            vo.status,
            vo.created_at,
            vo.updated_at
        FROM vendor_orders vo
        INNER JOIN vendors v ON v.id = vo.vendor_id
        ORDER BY vo.created_at ASC
    `).all();

    const items = db.prepare(`
        SELECT
            oi.id,
            oi.vendor_order_id,
            oi.menu_item_id,
            oi.item_name,
            oi.quantity,
            oi.unit_price,
            oi.subtotal
        FROM order_items oi
        ORDER BY oi.id ASC
    `).all();

    const itemsByVendorOrder = new Map();

    for (const item of items) {
        if (!itemsByVendorOrder.has(item.vendor_order_id)) {
            itemsByVendorOrder.set(item.vendor_order_id, []);
        }

        itemsByVendorOrder.get(item.vendor_order_id).push(item);
    }

    const vendorOrdersByOrder = new Map();

    for (const vendorOrder of vendorOrders) {
        const enrichedVendorOrder = {
            ...vendorOrder,
            items: itemsByVendorOrder.get(vendorOrder.id) || []
        };

        if (!vendorOrdersByOrder.has(vendorOrder.order_id)) {
            vendorOrdersByOrder.set(vendorOrder.order_id, []);
        }

        vendorOrdersByOrder.get(vendorOrder.order_id).push(enrichedVendorOrder);
    }

    return orders.map(order => ({
        ...order,
        vendor_orders: vendorOrdersByOrder.get(order.id) || []
    }));
}

module.exports = {
    login,
    resetPassword,
    getOverview,
    getVendors,
    updateVendorStatus,
    getMenuItems,
    updateMenuAvailability,
    getCustomers,
    getAllOrders
};
