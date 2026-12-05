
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
        throw createError("Username and password are required.", 400);
    }

    const staff = db.prepare(`
        SELECT
            staff_users.id,
            staff_users.vendor_id,
            staff_users.username,
            staff_users.password_hash,
            staff_users.role,
            staff_users.token_version,
            vendors.name AS vendor_name
        FROM staff_users
        INNER JOIN vendors
            ON vendors.id = staff_users.vendor_id
        WHERE LOWER(staff_users.username) = LOWER(?)
            AND vendors.is_active = 1
    `).get(username);

    if (!staff || !bcrypt.compareSync(password, staff.password_hash)) {
        throw createError("Invalid username or password.", 401);
    }

    const token = jwt.sign(
        {
            type: "staff",
            vendorId: staff.vendor_id,
            role: staff.role,
            tokenVersion: staff.token_version
        },
        getJwtSecret(),
        {
            subject: String(staff.id),
            expiresIn: "8h"
        }
    );

    return {
        token,
        expires_in: "8h",
        staff: {
            id: staff.id,
            username: staff.username,
            role: staff.role,
            vendor_id: staff.vendor_id,
            vendor_name: staff.vendor_name
        }
    };
}

// Update a staff password and invalidate all previously issued tokens
// for that staff account in one atomic database transaction.
function resetPassword(staffId, passwordHash) {
    if (
        !Number.isSafeInteger(staffId) ||
        staffId <= 0
    ) {
        throw createError("Invalid staff account ID.");
    }

    if (
        typeof passwordHash !== "string" ||
        passwordHash.length === 0
    ) {
        throw createError("A valid password hash is required.");
    }

    const transaction = db.transaction(() => {
        const result = db.prepare(`
            UPDATE staff_users
            SET
                password_hash = ?,
                token_version = token_version + 1
            WHERE id = ?
        `).run(passwordHash, staffId);

        if (result.changes !== 1) {
            throw createError("Staff account not found.", 404);
        }

        return db.prepare(`
            SELECT
                id,
                username,
                vendor_id,
                token_version
            FROM staff_users
            WHERE id = ?
        `).get(staffId);
    });

    return transaction();
}

function getVendorOrders(vendorId) {
    const orders = db.prepare(`
        SELECT
            vendor_orders.id AS vendor_order_id,
            vendor_orders.suborder_number,
            vendor_orders.order_id,
            vendor_orders.vendor_id,
            vendor_orders.total_amount AS vendor_total,
            vendor_orders.pickup_time,
            vendor_orders.status,
            vendor_orders.created_at,
            vendor_orders.updated_at,
            orders.order_number,
            orders.student_name,
            orders.payment_method,
            orders.payment_status,
            orders.total_amount AS checkout_total
        FROM vendor_orders
        INNER JOIN orders
            ON orders.id = vendor_orders.order_id
        WHERE vendor_orders.vendor_id = ?
            AND orders.payment_status IN ('Paid', 'Pay at Pickup')
        ORDER BY vendor_orders.created_at DESC, vendor_orders.id DESC
    `).all(vendorId);

    const getItems = db.prepare(`
        SELECT
            id,
            menu_item_id,
            item_name,
            quantity,
            unit_price,
            subtotal
        FROM order_items
        WHERE vendor_order_id = ?
        ORDER BY id
    `);

    return orders.map(order => ({
        ...order,
        items: getItems.all(order.vendor_order_id)
    }));
}

function getVendorOrder(vendorOrderId, vendorId) {
    const order = db.prepare(`
        SELECT
            vendor_orders.id AS vendor_order_id,
            vendor_orders.suborder_number,
            vendor_orders.order_id,
            vendor_orders.vendor_id,
            vendor_orders.total_amount AS vendor_total,
            vendor_orders.pickup_time,
            vendor_orders.status,
            vendor_orders.created_at,
            vendor_orders.updated_at,
            orders.order_number,
            orders.student_name,
            orders.payment_method,
            orders.payment_status,
            orders.total_amount AS checkout_total
        FROM vendor_orders
        INNER JOIN orders
            ON orders.id = vendor_orders.order_id
        WHERE vendor_orders.id = ?
            AND vendor_orders.vendor_id = ?
    `).get(vendorOrderId, vendorId);

    if (!order) {
        return null;
    }

    const items = db.prepare(`
        SELECT
            id,
            menu_item_id,
            item_name,
            quantity,
            unit_price,
            subtotal
        FROM order_items
        WHERE vendor_order_id = ?
        ORDER BY id
    `).all(vendorOrderId);

    return {
        ...order,
        items
    };
}

const STATUS_TRANSITIONS = {
    "Pending": "Preparing",
    "Preparing": "Ready for Pickup",
    "Ready for Pickup": "Collected"
};

function updateOrderStatus(vendorOrderId, vendorId, newStatus) {
    if (
        !Number.isSafeInteger(vendorOrderId) ||
        vendorOrderId <= 0
    ) {
        throw createError("Invalid vendor order ID.");
    }

    if (typeof newStatus !== "string") {
        throw createError("A valid new order status is required.");
    }

    const transaction = db.transaction(() => {
        const currentOrder = db.prepare(`
            SELECT
                vendor_orders.id,
                vendor_orders.status,
                orders.payment_status
            FROM vendor_orders
            INNER JOIN orders
                ON orders.id = vendor_orders.order_id
            WHERE vendor_orders.id = ?
                AND vendor_orders.vendor_id = ?
        `).get(vendorOrderId, vendorId);

        if (!currentOrder) {
            throw createError("Vendor order not found.", 404);
        }

        if (
            !["Paid", "Pay at Pickup"].includes(
                currentOrder.payment_status
            )
        ) {
            throw createError(
                "This order is not available for fulfillment.",
                409
            );
        }

        const expectedNextStatus =
            STATUS_TRANSITIONS[currentOrder.status];

        if (!expectedNextStatus) {
            throw createError(
                "This order has already been collected.",
                409
            );
        }

        if (newStatus !== expectedNextStatus) {
            throw createError(
                `Invalid status transition. The next status must be: ${expectedNextStatus}.`,
                409
            );
        }

        const result = db.prepare(`
            UPDATE vendor_orders
            SET status = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
                AND vendor_id = ?
                AND status = ?
        `).run(
            newStatus,
            vendorOrderId,
            vendorId,
            currentOrder.status
        );

        if (result.changes !== 1) {
            throw createError(
                "The order status changed before this update could be completed.",
                409
            );
        }

        return getVendorOrder(vendorOrderId, vendorId);
    });

    return transaction();
}

module.exports = {
    login,
    resetPassword,
    getVendorOrders,
    updateOrderStatus
};
