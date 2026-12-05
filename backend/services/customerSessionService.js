
const jwt = require("jsonwebtoken");
const db = require("../config/database");

function createError(message, status = 401) {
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

function authenticateCustomerToken(token) {
    const decoded = jwt.verify(token, getJwtSecret());

    if (
        !decoded ||
        decoded.type !== "customer" ||
        typeof decoded.jti !== "string" ||
        decoded.jti.length === 0
    ) {
        throw createError("Invalid customer authentication token.");
    }

    const customerId = Number(decoded.sub);

    if (!Number.isSafeInteger(customerId) || customerId <= 0) {
        throw createError("Invalid customer authentication token.");
    }

    const customer = db.prepare(`
        SELECT
            c.id,
            c.full_name,
            c.email,
            c.account_type,
            s.session_id
        FROM customer_sessions s
        INNER JOIN customers c
            ON c.id = s.customer_id
        WHERE s.session_id = ?
            AND s.customer_id = ?
            AND s.revoked_at IS NULL
            AND datetime(s.expires_at) > CURRENT_TIMESTAMP
            AND c.is_active = 1
    `).get(decoded.jti, customerId);

    if (!customer) {
        throw createError(
            "Customer session is invalid, expired, or revoked."
        );
    }

    db.prepare(`
        UPDATE customer_sessions
        SET last_used_at = CURRENT_TIMESTAMP
        WHERE session_id = ?
    `).run(decoded.jti);

    return customer;
}

module.exports = {
    authenticateCustomerToken
};
