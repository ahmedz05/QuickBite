
const {
    authenticateCustomerToken
} = require("../services/customerSessionService");

function optionalCustomerAuth(req, res, next) {
    const authorization = req.headers.authorization;

    // No authorization header means this request is from a guest.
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

    const token = authorization.slice(7).trim();

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Invalid authentication token."
        });
    }

    try {
        const customer = authenticateCustomerToken(token);

        req.customerSessionId = customer.session_id;
        delete customer.session_id;

        req.customer = customer;

        return next();
    } catch (error) {
        if (error.status === 500) {
            return next(error);
        }

        return res.status(401).json({
            success: false,
            message: "Invalid, expired, or revoked customer session."
        });
    }
}

module.exports = optionalCustomerAuth;
