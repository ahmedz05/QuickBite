
const bcrypt = require("bcryptjs");
const db = require("../config/database");

function resetCustomerPassword(email, password) {
    if (
        typeof email !== "string" ||
        email.trim().length === 0
    ) {
        throw new Error("A customer email address is required.");
    }

    if (
        typeof password !== "string" ||
        password.length < 8 ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        throw new Error(
            "Password must contain at least 8 characters and cannot exceed 72 UTF-8 bytes."
        );
    }

    const customer = db.prepare(`
        SELECT id, full_name, email
        FROM customers
        WHERE email = ?
    `).get(email.trim().toLowerCase());

    if (!customer) {
        throw new Error("Customer account not found.");
    }

    const passwordHash = bcrypt.hashSync(password, 12);

    db.prepare(`
        UPDATE customers
        SET password_hash = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(passwordHash, customer.id);

    console.log("Customer password reset successfully.");
    console.log("Customer ID:", customer.id);
    console.log("Customer:", customer.full_name);
    console.log("Email:", customer.email);
}

try {
    const email = process.argv[2];
    const password = process.env.QUICKBITE_CUSTOMER_RESET_PASSWORD;

    resetCustomerPassword(email, password);
} catch (error) {
    console.error("Customer password reset failed:", error.message);
    process.exitCode = 1;
} finally {
    db.close();
}
