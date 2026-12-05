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

function validateEmail(email) {
    return (
        typeof email === "string" &&
        email.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    );
}

function createCustomerToken(customer) {
    return jwt.sign(
        {
            type: "customer",
            accountType: customer.account_type
        },
        getJwtSecret(),
        {
            subject: String(customer.id),
            expiresIn: "30d"
        }
    );
}

function getPublicCustomer(customer) {
    return {
        id: customer.id,
        full_name: customer.full_name,
        email: customer.email,
        account_type: customer.account_type,
        created_at: customer.created_at
    };
}

function register(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw createError("Invalid registration request.");
    }

    const fullName =
        typeof payload.full_name === "string"
            ? payload.full_name.trim()
            : "";

    const email =
        typeof payload.email === "string"
            ? payload.email.trim().toLowerCase()
            : "";

    const password =
        typeof payload.password === "string"
            ? payload.password
            : "";

    if (fullName.length < 2 || fullName.length > 80) {
        throw createError(
            "Full name must contain between 2 and 80 characters."
        );
    }

    if (!validateEmail(email)) {
        throw createError("Please provide a valid email address.");
    }

    if (
        password.length < 8 ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        throw createError(
            "Password must contain at least 8 characters and cannot exceed 72 UTF-8 bytes."
        );
    }

    // Public registration currently creates student accounts only.
    // TA and doctor account types can be enabled through an approved
    // registration or invitation workflow in a later milestone.
    const accountType = "student";

    const existingCustomer = db.prepare(`
        SELECT id
        FROM customers
        WHERE email = ?
    `).get(email);

    if (existingCustomer) {
        throw createError(
            "An account with this email address already exists.",
            409
        );
    }

    const passwordHash = bcrypt.hashSync(password, 12);

    let customerId;

    try {
        const result = db.prepare(`
            INSERT INTO customers (
                full_name,
                email,
                password_hash,
                account_type
            )
            VALUES (?, ?, ?, ?)
        `).run(
            fullName,
            email,
            passwordHash,
            accountType
        );

        customerId = Number(result.lastInsertRowid);
    } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            throw createError(
                "An account with this email address already exists.",
                409
            );
        }

        throw error;
    }

    const customer = db.prepare(`
        SELECT
            id,
            full_name,
            email,
            account_type,
            created_at
        FROM customers
        WHERE id = ?
    `).get(customerId);

    return {
        token: createCustomerToken(customer),
        expires_in: "30d",
        customer: getPublicCustomer(customer)
    };
}

function login(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw createError("Invalid login request.");
    }

    const email =
        typeof payload.email === "string"
            ? payload.email.trim().toLowerCase()
            : "";

    const password =
        typeof payload.password === "string"
            ? payload.password
            : "";

    if (
        !validateEmail(email) ||
        password.length === 0 ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        throw createError("Email and password are required.");
    }

    const customer = db.prepare(`
        SELECT
            id,
            full_name,
            email,
            password_hash,
            account_type,
            is_active,
            created_at
        FROM customers
        WHERE email = ?
    `).get(email);

    if (
        !customer ||
        !customer.is_active ||
        !bcrypt.compareSync(password, customer.password_hash)
    ) {
        throw createError("Invalid email or password.", 401);
    }

    return {
        token: createCustomerToken(customer),
        expires_in: "30d",
        customer: getPublicCustomer(customer)
    };
}

function getProfile(customerId) {
    const customer = db.prepare(`
        SELECT
            id,
            full_name,
            email,
            account_type,
            created_at
        FROM customers
        WHERE id = ?
            AND is_active = 1
    `).get(customerId);

    if (!customer) {
        throw createError("Customer account not found.", 404);
    }

    return getPublicCustomer(customer);
}

module.exports = {
    register,
    login,
    getProfile
};