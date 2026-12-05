
const express = require("express");
const customerService = require("../services/customerService");
const orderService = require("../services/orderService");
const requireCustomerAuth = require("../middleware/requireCustomerAuth");

const router = express.Router();

// POST /api/customers/register
router.post("/register", (req, res, next) => {
    try {
        const result = customerService.register(req.body);

        res.status(201).json({
            success: true,
            message: "Student account created successfully.",
            data: result
        });
    } catch (error) {
        next(error);
    }
});

// POST /api/customers/login
router.post("/login", (req, res, next) => {
    try {
        const result = customerService.login(req.body);

        res.status(200).json({
            success: true,
            message: "Customer login successful.",
            data: result
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/customers/me
router.get("/me", requireCustomerAuth, (req, res, next) => {
    try {
        const customer = customerService.getProfile(req.customer.id);

        res.status(200).json({
            success: true,
            data: customer
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/customers/me/orders
// Return only orders belonging to the authenticated customer.
router.get("/me/orders", requireCustomerAuth, (req, res, next) => {
    try {
        const orders = orderService.getCustomerOrders(req.customer.id);

        res.status(200).json({
            success: true,
            count: orders.length,
            data: orders
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
