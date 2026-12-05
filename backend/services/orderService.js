
const crypto = require("crypto");
const db = require("../config/database");

const PAYMENT_METHODS = ["card", "wallet", "cash"];
const ONLINE_PAYMENT_METHODS = ["card", "wallet"];

function createError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function generateReference(prefix) {
    return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function validateEmail(email) {
    return typeof email === "string" &&
        email.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validateSimulationResult(result) {
    const normalized = result || "success";

    if (!["success", "failure"].includes(normalized)) {
        throw createError(
            "Simulation result must be success or failure."
        );
    }

    return normalized;
}

function getOrderById(orderId) {
    const order = db.prepare(`
        SELECT
            id,
            order_number,
            student_name,
            student_email,
            customer_id,
            total_amount,
            payment_method,
            payment_status,
            created_at
        FROM orders
        WHERE id = ?
    `).get(orderId);

    if (!order) {
        return null;
    }

    const vendorOrders = db.prepare(`
        SELECT
            vendor_orders.id,
            vendor_orders.suborder_number,
            vendor_orders.vendor_id,
            vendors.name AS vendor_name,
            vendor_orders.total_amount,
            vendor_orders.pickup_time,
            vendor_orders.status,
            vendor_orders.created_at,
            vendor_orders.updated_at
        FROM vendor_orders
        INNER JOIN vendors
            ON vendors.id = vendor_orders.vendor_id
        WHERE vendor_orders.order_id = ?
        ORDER BY vendor_orders.id
    `).all(orderId);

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

    const paymentAttempts = db.prepare(`
        SELECT
            id,
            payment_reference,
            payment_method,
            amount,
            status,
            created_at,
            completed_at
        FROM payment_attempts
        WHERE order_id = ?
        ORDER BY id
    `).all(orderId);

    const suborders = vendorOrders.map(vendorOrder => ({
        ...vendorOrder,
        items: getItems.all(vendorOrder.id)
    }));

    return {
        ...order,
        vendor_orders: suborders,
        payment_attempts: paymentAttempts
    };
}

function getCustomerOrders(customerId) {
    if (!Number.isSafeInteger(customerId) || customerId <= 0) {
        throw createError("Invalid customer ID.", 401);
    }

    const orders = db.prepare(`
        SELECT id
        FROM orders
        WHERE customer_id = ?
        ORDER BY created_at DESC, id DESC
    `).all(customerId);

    return orders.map(order => getOrderById(order.id));
}

function createOrder(payload, customer = null) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw createError("Invalid order request.");
    }

    // Authenticated customer details come from the database-backed
    // authentication middleware, never from the request body.
    const studentName = customer
        ? customer.full_name
        : payload.student_name;

    const studentEmail = customer
        ? customer.email
        : payload.student_email;

    const customerId = customer ? customer.id : null;

    if (
        typeof studentName !== "string" ||
        studentName.trim().length < 2 ||
        studentName.trim().length > 80
    ) {
        throw createError(
            "Student name must contain between 2 and 80 characters."
        );
    }

    if (!validateEmail(studentEmail)) {
        throw createError("A valid student email is required.");
    }

    if (
        customer &&
        (!Number.isSafeInteger(customerId) || customerId <= 0)
    ) {
        throw createError("Invalid authenticated customer.", 401);
    }

    const paymentMethod = payload.payment_method;
    const pickupTime = payload.pickup_time || "ASAP";

    if (!PAYMENT_METHODS.includes(paymentMethod)) {
        throw createError("Invalid payment method.");
    }

    if (
        typeof pickupTime !== "string" ||
        pickupTime.trim().length === 0 ||
        pickupTime.trim().length > 100
    ) {
        throw createError("Invalid pickup time.");
    }

    if (
        !Array.isArray(payload.items) ||
        payload.items.length === 0 ||
        payload.items.length > 50
    ) {
        throw createError(
            "An order must contain between 1 and 50 item entries."
        );
    }

    const requestedItems = [];
    const seenItemIds = new Set();

    for (const item of payload.items) {
        if (!item || typeof item !== "object") {
            throw createError("Invalid order item.");
        }

        const itemId = item.menu_item_id;
        const quantity = item.quantity;

        if (!Number.isSafeInteger(itemId) || itemId <= 0) {
            throw createError("Invalid menu item ID.");
        }

        if (
            !Number.isSafeInteger(quantity) ||
            quantity < 1 ||
            quantity > 20
        ) {
            throw createError(
                "Each item quantity must be between 1 and 20."
            );
        }

        if (seenItemIds.has(itemId)) {
            throw createError(
                "Duplicate menu item IDs are not allowed. Combine their quantities."
            );
        }

        seenItemIds.add(itemId);
        requestedItems.push({ itemId, quantity });
    }

    const placeholders = requestedItems.map(() => "?").join(", ");

    const menuItems = db.prepare(`
        SELECT
            menu_items.id,
            menu_items.vendor_id,
            menu_items.name,
            menu_items.price,
            vendors.name AS vendor_name
        FROM menu_items
        INNER JOIN vendors
            ON vendors.id = menu_items.vendor_id
        WHERE menu_items.id IN (${placeholders})
            AND menu_items.is_available = 1
            AND vendors.is_active = 1
    `).all(...requestedItems.map(item => item.itemId));

    if (menuItems.length !== requestedItems.length) {
        throw createError(
            "One or more selected items are unavailable. Refresh the menu and try again.",
            409
        );
    }

    const menuItemMap = new Map(
        menuItems.map(item => [item.id, item])
    );

    const vendorGroups = new Map();
    let totalCents = 0;

    for (const requested of requestedItems) {
        const menuItem = menuItemMap.get(requested.itemId);

        const unitPriceCents = Math.round(
            Number(menuItem.price) * 100
        );

        const subtotalCents = unitPriceCents * requested.quantity;

        totalCents += subtotalCents;

        if (!vendorGroups.has(menuItem.vendor_id)) {
            vendorGroups.set(menuItem.vendor_id, {
                vendor_id: menuItem.vendor_id,
                vendor_name: menuItem.vendor_name,
                items: [],
                total_cents: 0
            });
        }

        const group = vendorGroups.get(menuItem.vendor_id);

        group.items.push({
            menu_item_id: menuItem.id,
            item_name: menuItem.name,
            quantity: requested.quantity,
            unit_price_cents: unitPriceCents,
            subtotal_cents: subtotalCents
        });

        group.total_cents += subtotalCents;
    }

    if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
        throw createError("The calculated order total is invalid.");
    }

    const orderNumber = generateReference("QB");
    const paymentStatus = paymentMethod === "cash"
        ? "Pay at Pickup"
        : "Pending";

    let simulationResult = null;

    if (ONLINE_PAYMENT_METHODS.includes(paymentMethod)) {
        simulationResult = validateSimulationResult(
            payload.simulation_result
        );
    } else if (payload.simulation_result !== undefined) {
        throw createError(
            "Cash orders do not use simulated online payments."
        );
    }

    const createOrderTransaction = db.transaction(() => {
        const orderResult = db.prepare(`
            INSERT INTO orders (
                order_number,
                student_name,
                student_email,
                customer_id,
                total_amount,
                payment_method,
                payment_status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
            orderNumber,
            studentName.trim(),
            studentEmail.trim().toLowerCase(),
            customerId,
            totalCents / 100,
            paymentMethod,
            paymentStatus
        );

        const orderId = Number(orderResult.lastInsertRowid);

        const insertVendorOrder = db.prepare(`
            INSERT INTO vendor_orders (
                order_id,
                vendor_id,
                suborder_number,
                total_amount,
                pickup_time
            )
            VALUES (?, ?, ?, ?, ?)
        `);

        const insertOrderItem = db.prepare(`
            INSERT INTO order_items (
                vendor_order_id,
                menu_item_id,
                item_name,
                quantity,
                unit_price,
                subtotal
            )
            VALUES (?, ?, ?, ?, ?, ?)
        `);

        for (const group of vendorGroups.values()) {
            const suborderResult = insertVendorOrder.run(
                orderId,
                group.vendor_id,
                generateReference("QB-V"),
                group.total_cents / 100,
                pickupTime.trim()
            );

            const vendorOrderId = Number(
                suborderResult.lastInsertRowid
            );

            for (const item of group.items) {
                insertOrderItem.run(
                    vendorOrderId,
                    item.menu_item_id,
                    item.item_name,
                    item.quantity,
                    item.unit_price_cents / 100,
                    item.subtotal_cents / 100
                );
            }
        }

        if (ONLINE_PAYMENT_METHODS.includes(paymentMethod)) {
            const paymentSuccessful = simulationResult === "success";

            const finalPaymentStatus = paymentSuccessful
                ? "Paid"
                : "Failed";

            db.prepare(`
                INSERT INTO payment_attempts (
                    order_id,
                    payment_reference,
                    payment_method,
                    amount,
                    status,
                    completed_at
                )
                VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            `).run(
                orderId,
                generateReference("PAY"),
                paymentMethod,
                totalCents / 100,
                paymentSuccessful ? "Successful" : "Failed"
            );

            db.prepare(`
                UPDATE orders
                SET payment_status = ?
                WHERE id = ?
            `).run(finalPaymentStatus, orderId);
        }

        return {
            orderId,
            paymentSuccessful:
                paymentMethod === "cash"
                    ? null
                    : simulationResult === "success"
        };
    });

    const result = createOrderTransaction();

    return {
        payment_successful: result.paymentSuccessful,
        order: getOrderById(result.orderId)
    };
}

function retryPayment(orderId, payload, customer = null) {
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throw createError("Invalid order ID.");
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw createError("Invalid payment request.");
    }

    const order = db.prepare(`
        SELECT
            id,
            customer_id,
            payment_status,
            payment_method,
            total_amount
        FROM orders
        WHERE id = ?
    `).get(orderId);

    if (!order) {
        throw createError("Order not found.", 404);
    }

    // A registered customer's order can only be retried by that customer.
    if (
        order.customer_id !== null &&
        (
            !customer ||
            customer.id !== order.customer_id
        )
    ) {
        throw createError(
            "You are not authorized to retry payment for this order.",
            403
        );
    }

    if (["Paid", "Pay at Pickup"].includes(order.payment_status)) {
        throw createError(
            "This order does not require another payment.",
            409
        );
    }

    const paymentMethod = payload.payment_method || order.payment_method;

    if (!ONLINE_PAYMENT_METHODS.includes(paymentMethod)) {
        throw createError(
            "Payment retries must use card or wallet."
        );
    }

    const simulationResult = validateSimulationResult(
        payload.simulation_result
    );

    const paymentSuccessful = simulationResult === "success";
    const newPaymentStatus = paymentSuccessful ? "Paid" : "Failed";

    const retryTransaction = db.transaction(() => {
        db.prepare(`
            INSERT INTO payment_attempts (
                order_id,
                payment_reference,
                payment_method,
                amount,
                status,
                completed_at
            )
            VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        `).run(
            orderId,
            generateReference("PAY"),
            paymentMethod,
            order.total_amount,
            paymentSuccessful ? "Successful" : "Failed"
        );

        db.prepare(`
            UPDATE orders
            SET payment_method = ?,
                payment_status = ?
            WHERE id = ?
        `).run(paymentMethod, newPaymentStatus, orderId);
    });

    retryTransaction();

    return {
        payment_successful: paymentSuccessful,
        order: getOrderById(orderId)
    };
}

function trackOrder(orderNumber, studentEmail) {
    if (
        typeof orderNumber !== "string" ||
        orderNumber.trim().length === 0 ||
        orderNumber.trim().length > 80
    ) {
        throw createError("Invalid order number.");
    }

    if (!validateEmail(studentEmail)) {
        throw createError("A valid student email is required.");
    }

    const order = db.prepare(`
        SELECT id
        FROM orders
        WHERE order_number = ?
            AND LOWER(student_email) = LOWER(?)
    `).get(orderNumber.trim(), studentEmail.trim());

    if (!order) {
        throw createError(
            "Order not found. Check the order number and email.",
            404
        );
    }

    return getOrderById(order.id);
}

module.exports = {
    createOrder,
    retryPayment,
    trackOrder,
    getCustomerOrders
};
