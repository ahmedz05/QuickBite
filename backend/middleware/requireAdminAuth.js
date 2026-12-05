
"use strict";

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

function requireAdminAuth(req, res, next) {
    const authorization = req.headers.authorization;

    if (
        typeof authorization !== "string" ||
        !authorization.startsWith("Bearer ")
    ) {
        return res.status(401).json({
            success: false,
            message: "Admin authentication is required."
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

        if (decoded.type !== "admin") {
            return res.status(401).json({
                success: false,
                message: "A valid admin authentication token is required."
            });
        }
    } catch (error) {
        if (error.status === 500) {
            return next(error);
        }

        return res.status(401).json({
            success: false,
            message: "Invalid or expired admin authentication token."
        });
    }

    const adminId = Number(decoded.sub);
    const tokenVersion = decoded.tokenVersion;

    if (
        !Number.isSafeInteger(adminId) ||
        adminId <= 0 ||
        !Number.isSafeInteger(tokenVersion) ||
        tokenVersion < 0
    ) {
        return res.status(401).json({
            success: false,
            message: "Invalid admin authentication token."
        });
    }

    try {
        const admin = db.prepare(`
            SELECT
                id,
                username,
                token_version,
                is_active
            FROM admin_users
            WHERE id = ?
        `).get(adminId);

        if (!admin || admin.is_active !== 1) {
            return res.status(401).json({
                success: false,
                message: "Admin account is no longer active."
            });
        }

        if (tokenVersion !== admin.token_version) {
            return res.status(401).json({
                success: false,
                message: "Admin session is no longer valid. Please log in again."
            });
        }

        req.admin = {
            id: admin.id,
            username: admin.username
        };

        next();
    } catch (error) {
        next(error);
    }
}

module.exports = requireAdminAuth;
