
const jwt = require("jsonwebtoken");
const db = require("../config/database");

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;

    if (
        typeof secret !== "string" ||
        secret.length < 32 ||
        secret === "replace_this_with_a_long_random_secret_before_deployment"
    ) {
        const error = new Error(
            "JWT_SECRET is missing or insecure. Configure it in the root .env file."
        );

        error.status = 500;
        throw error;
    }

    return secret;
}

function optionalCustomerAuth(req, res, next) {
    const authorization = req.headers.authorization;

    // No token means the request is a guest checkout.
    if (authorization === undefined) {
        return next();
    }

    if (
        typeof authorization !== "string" ||
        !authorization.startsWith("Bearer ")
    ) {
        return res.status(401).json({
            success: false,
            message: "Invalid customer authentication header."
        });
    }

    try {
        const token = authorization.slice(7).trim();

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token."
            });
        }

        const decoded = jwt.verify(token, getJwtSecret());

        if (decoded.type !== "customer") {
            return res.status(401).json({
                success: false,
                message: "A valid customer authentication token is required."
            });
        }

        const customerId = Number(decoded.sub);

        if (!Number.isSafeInteger(customerId) || customerId <= 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token."
            });
        }

        const customer = db.prepare(`
            SELECT
                id,
                full_name,
                email,
                account_type
            FROM customers
            WHERE id = ?
                AND is_active = 1
        `).get(customerId);

        if (!customer) {
            return res.status(401).json({
                success: false,
                message: "Customer account is no longer active."
            });
        }

        req.customer = customer;
        next();
    } catch (error) {
        if (error.status === 500) {
            return next(error);
        }

        return res.status(401).json({
            success: false,
            message: "Invalid or expired customer authentication token."
        });
    }
}

module.exports = optionalCustomerAuth;
