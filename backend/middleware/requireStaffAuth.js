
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

function requireStaffAuth(req, res, next) {
    const authorization = req.headers.authorization;

    if (
        typeof authorization !== "string" ||
        !authorization.startsWith("Bearer ")
    ) {
        return res.status(401).json({
            success: false,
            message: "Staff authentication is required."
        });
    }

    let decoded;

    try {
        const token = authorization.slice(7).trim();

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token."
            });
        }

        decoded = jwt.verify(token, getJwtSecret());

        if (decoded.type !== "staff") {
            return res.status(401).json({
                success: false,
                message: "A valid staff authentication token is required."
            });
        }
    } catch (error) {
        if (error.status === 500) {
            return next(error);
        }

        return res.status(401).json({
            success: false,
            message: "Invalid or expired staff authentication token."
        });
    }

    const staffId = Number(decoded.sub);

    if (!Number.isSafeInteger(staffId) || staffId <= 0) {
        return res.status(401).json({
            success: false,
            message: "Invalid authentication token."
        });
    }

    // Tokens issued before this feature are treated as version 0.
    // This preserves existing sessions until a password reset occurs.
    const tokenVersion =
        decoded.tokenVersion === undefined
            ? 0
            : decoded.tokenVersion;

    if (
        !Number.isSafeInteger(tokenVersion) ||
        tokenVersion < 0
    ) {
        return res.status(401).json({
            success: false,
            message: "Invalid staff authentication token."
        });
    }

    try {
        const staff = db.prepare(`
            SELECT
                staff_users.id,
                staff_users.vendor_id,
                staff_users.username,
                staff_users.role,
                staff_users.token_version,
                vendors.name AS vendor_name
            FROM staff_users
            INNER JOIN vendors
                ON vendors.id = staff_users.vendor_id
            WHERE staff_users.id = ?
                AND vendors.is_active = 1
        `).get(staffId);

        if (!staff) {
            return res.status(401).json({
                success: false,
                message: "Staff account is no longer active."
            });
        }

        // Reject tokens issued before the account's latest password reset.
        if (tokenVersion !== staff.token_version) {
            return res.status(401).json({
                success: false,
                message: "Staff session is no longer valid. Please log in again."
            });
        }

        req.staff = staff;
        next();
    } catch (error) {
        next(error);
    }
}

module.exports = requireStaffAuth;
