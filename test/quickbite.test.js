
const {
    after,
    before,
    test
} = require("node:test");

const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const bcrypt = require("bcryptjs");

// Create an isolated temporary database before loading application modules.
const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "quickbite-tests-")
);

process.env.QUICKBITE_DB_PATH = path.join(
    temporaryDirectory,
    "quickbite-test.db"
);

// Use a test-only JWT secret. Never use your production secret here.
process.env.JWT_SECRET =
    "quickbite-automated-tests-only-secret-123456789";

const db = require("../backend/config/database");
const migrateCustomers = require("../backend/database/migrateCustomers");

migrateCustomers(db);

const app = require("../backend/app");

let server;
let baseUrl;

let vendorOneId;
let vendorTwoId;

let menuItemOneId;
let menuItemTwoId;
let unavailableMenuItemId;

let customerOne;
let customerTwo;
let customerOneSecondToken;

let staffOneToken;
let staffTwoToken;

let checkoutOrder;
let failedPaymentOrder;

const STAFF_PASSWORD = "TestStaffPass123!";

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${baseUrl}${endpoint}`, {
        ...options,
        headers: {
            ...(options.body
                ? { "Content-Type": "application/json" }
                : {}),
            ...options.headers
        }
    });

    const data = await response.json();

    return {
        status: response.status,
        body: data
    };
}

function jsonBody(value) {
    return JSON.stringify(value);
}

async function registerCustomer(fullName, email) {
    const response = await apiRequest("/api/customers/register", {
        method: "POST",
        body: jsonBody({
            full_name: fullName,
            email,
            password: "CustomerPass123!"
        })
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);

    return {
        token: response.body.data.token,
        customer: response.body.data.customer
    };
}

async function loginStaff(username) {
    const response = await apiRequest("/api/staff/login", {
        method: "POST",
        body: jsonBody({
            username,
            password: STAFF_PASSWORD
        })
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);

    return response.body.data.token;
}

async function createCustomerOrder(
    customerToken,
    paymentMethod,
    items,
    simulationResult = "success"
) {
    return apiRequest("/api/orders", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${customerToken}`
        },
        body: jsonBody({
            // These values should be ignored for authenticated customers.
            student_name: "Spoofed Name",
            student_email: "spoofed@example.com",
            pickup_time: "12:30 PM",
            payment_method: paymentMethod,
            simulation_result: simulationResult,
            items
        })
    });
}

before(async () => {
    // Start the application on an available local port.
    server = app.listen(0);

    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });

    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;

    // Seed two vendors.
    const insertVendor = db.prepare(`
        INSERT INTO vendors (name, description)
        VALUES (?, ?)
    `);

    vendorOneId = Number(
        insertVendor.run(
            "Test Burger Vendor",
            "Automated test vendor one."
        ).lastInsertRowid
    );

    vendorTwoId = Number(
        insertVendor.run(
            "Test Pizza Vendor",
            "Automated test vendor two."
        ).lastInsertRowid
    );

    // Seed menu items with known prices.
    const insertMenuItem = db.prepare(`
        INSERT INTO menu_items (
            vendor_id,
            name,
            description,
            category,
            price,
            is_available
        )
        VALUES (?, ?, ?, ?, ?, ?)
    `);

    menuItemOneId = Number(
        insertMenuItem.run(
            vendorOneId,
            "Test Burger",
            "Test burger item.",
            "Burgers",
            100,
            1
        ).lastInsertRowid
    );

    menuItemTwoId = Number(
        insertMenuItem.run(
            vendorTwoId,
            "Test Pizza",
            "Test pizza item.",
            "Pizza",
            65,
            1
        ).lastInsertRowid
    );

    unavailableMenuItemId = Number(
        insertMenuItem.run(
            vendorOneId,
            "Unavailable Item",
            "This item cannot be ordered.",
            "Other",
            50,
            0
        ).lastInsertRowid
    );

    // Seed separate staff accounts for each vendor.
    const passwordHash = bcrypt.hashSync(STAFF_PASSWORD, 4);

    const insertStaff = db.prepare(`
        INSERT INTO staff_users (
            vendor_id,
            username,
            password_hash,
            role
        )
        VALUES (?, ?, ?, ?)
    `);

    insertStaff.run(
        vendorOneId,
        "test_vendor_one",
        passwordHash,
        "manager"
    );

    insertStaff.run(
        vendorTwoId,
        "test_vendor_two",
        passwordHash,
        "staff"
    );
});

after(async () => {
    if (server) {
        server.closeAllConnections();

        await new Promise(resolve => {
            server.close(resolve);
        });
    }

    if (db.open) {
        db.close();
    }

    // Remove only the temporary test database and its directory.
    fs.rmSync(temporaryDirectory, {
        recursive: true,
        force: true
    });
});

test("health endpoint reports that the API is running", async () => {
    const response = await apiRequest("/api/health");

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
});

test("customers can register, log in, and receive the correct account type", async () => {
    customerOne = await registerCustomer(
        "Test Customer One",
        "customer.one@example.com"
    );

    customerTwo = await registerCustomer(
        "Test Customer Two",
        "customer.two@example.com"
    );

    assert.ok(customerOne.token);
    assert.ok(customerTwo.token);

    assert.equal(customerOne.customer.full_name, "Test Customer One");
    assert.equal(customerOne.customer.account_type, "student");

    const loginResponse = await apiRequest("/api/customers/login", {
        method: "POST",
        body: jsonBody({
            email: "CUSTOMER.ONE@example.com",
            password: "CustomerPass123!"
        })
    });

    assert.equal(loginResponse.status, 200);
    assert.equal(loginResponse.body.success, true);
    assert.equal(
        loginResponse.body.data.customer.email,
        "customer.one@example.com"
    );

    // Preserve the second independent session for logout tests.
    customerOneSecondToken = loginResponse.body.data.token;

    assert.ok(customerOneSecondToken);
    assert.notEqual(customerOne.token, customerOneSecondToken);

    const duplicateResponse = await apiRequest("/api/customers/register", {
        method: "POST",
        body: jsonBody({
            full_name: "Duplicate Customer",
            email: "customer.one@example.com",
            password: "CustomerPass123!"
        })
    });

    assert.equal(duplicateResponse.status, 409);
});

test("authenticated checkout creates one parent order and separate vendor suborders", async () => {
    const response = await createCustomerOrder(
        customerOne.token,
        "card",
        [
            {
                menu_item_id: menuItemOneId,
                quantity: 1
            },
            {
                menu_item_id: menuItemTwoId,
                quantity: 2
            }
        ]
    );

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.payment_successful, true);

    checkoutOrder = response.body.data;

    assert.ok(checkoutOrder.id);
    assert.ok(checkoutOrder.order_number);

    // 100 + (65 * 2) = 230.
    assert.equal(checkoutOrder.total_amount, 230);
    assert.equal(checkoutOrder.payment_status, "Paid");

    // Authenticated identity must come from the customer account.
    assert.equal(checkoutOrder.student_name, "Test Customer One");
    assert.equal(
        checkoutOrder.student_email,
        "customer.one@example.com"
    );

    assert.equal(
        checkoutOrder.customer_id,
        customerOne.customer.id
    );

    // One parent checkout must create two vendor suborders.
    assert.equal(checkoutOrder.vendor_orders.length, 2);

    const firstSuborder = checkoutOrder.vendor_orders.find(
        order => order.vendor_id === vendorOneId
    );

    const secondSuborder = checkoutOrder.vendor_orders.find(
        order => order.vendor_id === vendorTwoId
    );

    assert.ok(firstSuborder);
    assert.ok(secondSuborder);

    assert.equal(firstSuborder.total_amount, 100);
    assert.equal(secondSuborder.total_amount, 130);

    assert.equal(firstSuborder.items.length, 1);
    assert.equal(secondSuborder.items.length, 1);

    assert.equal(checkoutOrder.payment_attempts.length, 1);
    assert.equal(
        checkoutOrder.payment_attempts[0].status,
        "Successful"
    );
});

test("customers can access only their own profile and order history", async () => {
    const profileResponse = await apiRequest("/api/customers/me", {
        headers: {
            Authorization: `Bearer ${customerOne.token}`
        }
    });

    assert.equal(profileResponse.status, 200);
    assert.equal(
        profileResponse.body.data.email,
        "customer.one@example.com"
    );

    const firstHistory = await apiRequest(
        "/api/customers/me/orders",
        {
            headers: {
                Authorization: `Bearer ${customerOne.token}`
            }
        }
    );

    assert.equal(firstHistory.status, 200);
    assert.equal(firstHistory.body.count, 1);
    assert.equal(
        firstHistory.body.data[0].id,
        checkoutOrder.id
    );

    const secondHistory = await apiRequest(
        "/api/customers/me/orders",
        {
            headers: {
                Authorization: `Bearer ${customerTwo.token}`
            }
        }
    );

    assert.equal(secondHistory.status, 200);
    assert.equal(secondHistory.body.count, 0);
});

test("failed online payments can be retried successfully by the order owner", async () => {
    const initialResponse = await createCustomerOrder(
        customerOne.token,
        "card",
        [
            {
                menu_item_id: menuItemOneId,
                quantity: 1
            }
        ],
        "failure"
    );

    assert.equal(initialResponse.status, 201);
    assert.equal(initialResponse.body.payment_successful, false);

    failedPaymentOrder = initialResponse.body.data;

    assert.equal(failedPaymentOrder.payment_status, "Failed");
    assert.equal(failedPaymentOrder.payment_attempts.length, 1);

    // A different customer must not retry this order.
    const unauthorizedRetry = await apiRequest(
        `/api/orders/${failedPaymentOrder.id}/payment`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${customerTwo.token}`
            },
            body: jsonBody({
                payment_method: "card",
                simulation_result: "success"
            })
        }
    );

    assert.equal(unauthorizedRetry.status, 403);

    // An unauthenticated request must not retry a registered customer's order.
    const guestRetry = await apiRequest(
        `/api/orders/${failedPaymentOrder.id}/payment`,
        {
            method: "POST",
            body: jsonBody({
                payment_method: "card",
                simulation_result: "success"
            })
        }
    );

    assert.equal(guestRetry.status, 403);

    // The actual owner can retry successfully.
    const successfulRetry = await apiRequest(
        `/api/orders/${failedPaymentOrder.id}/payment`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${customerOne.token}`
            },
            body: jsonBody({
                payment_method: "card",
                simulation_result: "success"
            })
        }
    );

    assert.equal(successfulRetry.status, 200);
    assert.equal(successfulRetry.body.payment_successful, true);
    assert.equal(successfulRetry.body.data.payment_status, "Paid");
    assert.equal(
        successfulRetry.body.data.payment_attempts.length,
        2
    );
});

test("guest cash checkout remains available without a customer account", async () => {
    const response = await apiRequest("/api/orders", {
        method: "POST",
        body: jsonBody({
            student_name: "Guest Customer",
            student_email: "guest@example.com",
            pickup_time: "ASAP",
            payment_method: "cash",
            items: [
                {
                    menu_item_id: menuItemOneId,
                    quantity: 1
                }
            ]
        })
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);
    assert.equal(response.body.payment_successful, null);

    assert.equal(response.body.data.customer_id, null);
    assert.equal(response.body.data.payment_status, "Pay at Pickup");
    assert.equal(response.body.data.payment_attempts.length, 0);
});

test("unavailable menu items cannot be ordered", async () => {
    const orderCountBefore = db.prepare(
        "SELECT COUNT(*) AS count FROM orders"
    ).get().count;

    const response = await apiRequest("/api/orders", {
        method: "POST",
        body: jsonBody({
            student_name: "Guest Customer",
            student_email: "guest@example.com",
            pickup_time: "ASAP",
            payment_method: "cash",
            items: [
                {
                    menu_item_id: unavailableMenuItemId,
                    quantity: 1
                }
            ]
        })
    });

    assert.equal(response.status, 409);
    assert.equal(response.body.success, false);

    const orderCountAfter = db.prepare(
        "SELECT COUNT(*) AS count FROM orders"
    ).get().count;

    // Failed validation must not leave a partial order in the database.
    assert.equal(orderCountAfter, orderCountBefore);
});

test("staff login creates separate vendor-scoped staff sessions", async () => {
    staffOneToken = await loginStaff("test_vendor_one");
    staffTwoToken = await loginStaff("test_vendor_two");

    assert.ok(staffOneToken);
    assert.ok(staffTwoToken);

    // Customer tokens cannot access staff routes.
    const customerAccess = await apiRequest("/api/staff/orders", {
        headers: {
            Authorization: `Bearer ${customerOne.token}`
        }
    });

    assert.equal(customerAccess.status, 401);

    // Staff tokens cannot access customer-only routes.
    const staffCustomerAccess = await apiRequest("/api/customers/me", {
        headers: {
            Authorization: `Bearer ${staffOneToken}`
        }
    });

    assert.equal(staffCustomerAccess.status, 401);
});

test("each staff account sees only its own vendor orders", async () => {
    const firstVendorResponse = await apiRequest(
        "/api/staff/orders",
        {
            headers: {
                Authorization: `Bearer ${staffOneToken}`
            }
        }
    );

    const secondVendorResponse = await apiRequest(
        "/api/staff/orders",
        {
            headers: {
                Authorization: `Bearer ${staffTwoToken}`
            }
        }
    );

    assert.equal(firstVendorResponse.status, 200);
    assert.equal(secondVendorResponse.status, 200);

    assert.equal(firstVendorResponse.body.vendor.id, vendorOneId);
    assert.equal(secondVendorResponse.body.vendor.id, vendorTwoId);

    assert.ok(
        firstVendorResponse.body.data.every(
            order => order.vendor_id === vendorOneId
        )
    );

    assert.ok(
        secondVendorResponse.body.data.every(
            order => order.vendor_id === vendorTwoId
        )
    );
});

test("staff can update only their own suborders using valid status transitions", async () => {
    const firstVendorOrder = checkoutOrder.vendor_orders.find(
        order => order.vendor_id === vendorOneId
    );

    const secondVendorOrder = checkoutOrder.vendor_orders.find(
        order => order.vendor_id === vendorTwoId
    );

    assert.ok(firstVendorOrder);
    assert.ok(secondVendorOrder);

    // Vendor one must not be able to update vendor two's suborder.
    const crossVendorUpdate = await apiRequest(
        `/api/staff/orders/${secondVendorOrder.id}/status`,
        {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${staffOneToken}`
            },
            body: jsonBody({
                status: "Preparing"
            })
        }
    );

    assert.equal(crossVendorUpdate.status, 404);

    // Skipping a status is not allowed.
    const invalidTransition = await apiRequest(
        `/api/staff/orders/${secondVendorOrder.id}/status`,
        {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${staffTwoToken}`
            },
            body: jsonBody({
                status: "Ready for Pickup"
            })
        }
    );

    assert.equal(invalidTransition.status, 409);

    // Correct sequence: Pending -> Preparing.
    const preparing = await apiRequest(
        `/api/staff/orders/${secondVendorOrder.id}/status`,
        {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${staffTwoToken}`
            },
            body: jsonBody({
                status: "Preparing"
            })
        }
    );

    assert.equal(preparing.status, 200);
    assert.equal(preparing.body.data.status, "Preparing");

    // Preparing -> Ready for Pickup.
    const ready = await apiRequest(
        `/api/staff/orders/${secondVendorOrder.id}/status`,
        {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${staffTwoToken}`
            },
            body: jsonBody({
                status: "Ready for Pickup"
            })
        }
    );

    assert.equal(ready.status, 200);
    assert.equal(ready.body.data.status, "Ready for Pickup");

    // Ready for Pickup -> Collected.
    const collected = await apiRequest(
        `/api/staff/orders/${secondVendorOrder.id}/status`,
        {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${staffTwoToken}`
            },
            body: jsonBody({
                status: "Collected"
            })
        }
    );

    assert.equal(collected.status, 200);
    assert.equal(collected.body.data.status, "Collected");

    // A collected order cannot move backwards.
    const backwardTransition = await apiRequest(
        `/api/staff/orders/${secondVendorOrder.id}/status`,
        {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${staffTwoToken}`
            },
            body: jsonBody({
                status: "Preparing"
            })
        }
    );

    assert.equal(backwardTransition.status, 409);
});

// --------------------------------------------------
// CUSTOMER SESSION SECURITY TESTS
// --------------------------------------------------

test("customer can successfully log out of the current session", async () => {
    const response = await apiRequest("/api/customers/logout", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${customerOne.token}`
        }
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(
        response.body.message,
        "You have been signed out successfully."
    );

    const session = db.prepare(`
        SELECT revoked_at
        FROM customer_sessions
        WHERE customer_id = ?
            AND session_id = (
                SELECT session_id
                FROM customer_sessions
                WHERE customer_id = ?
                ORDER BY id ASC
                LIMIT 1
            )
    `).get(
        customerOne.customer.id,
        customerOne.customer.id
    );

    assert.ok(session);
    assert.ok(session.revoked_at);
});

test("logged-out customer token cannot access the profile", async () => {
    const response = await apiRequest("/api/customers/me", {
        headers: {
            Authorization: `Bearer ${customerOne.token}`
        }
    });

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
});

test("logged-out customer token cannot create an authenticated order", async () => {
    const response = await createCustomerOrder(
        customerOne.token,
        "card",
        [
            {
                menu_item_id: menuItemOneId,
                quantity: 1
            }
        ]
    );

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
});

test("logging out does not revoke another active session belonging to the same customer", async () => {
    assert.ok(customerOneSecondToken);

    const response = await apiRequest("/api/customers/me", {
        headers: {
            Authorization: `Bearer ${customerOneSecondToken}`
        }
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(
        response.body.data.email,
        "customer.one@example.com"
    );

    const activeSessions = db.prepare(`
        SELECT COUNT(*) AS count
        FROM customer_sessions
        WHERE customer_id = ?
            AND revoked_at IS NULL
            AND datetime(expires_at) > CURRENT_TIMESTAMP
    `).get(customerOne.customer.id);

    assert.equal(activeSessions.count, 1);
});

test("an already-revoked customer session cannot be logged out again", async () => {
    const response = await apiRequest("/api/customers/logout", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${customerOne.token}`
        }
    });

    // Authentication middleware rejects the revoked session
    // before the logout route can execute again.
    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
});
