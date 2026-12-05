
const express = require("express");
const orderService = require("../services/orderService");
const optionalCustomerAuth = require("../middleware/optionalCustomerAuth");

const router = express.Router();

// POST /api/orders
// Create a guest or authenticated customer checkout.
router.post("/", optionalCustomerAuth, (req, res, next) => {
    try {
        const result = orderService.createOrder(
            req.body,
            req.customer || null
        );

        const paymentMessage =
            result.order.payment_status === "Paid"
                ? "Payment successful. Your order has been placed."
                : result.order.payment_status === "Failed"
                    ? "Payment failed. You can retry payment."
                    : "Order created. Payment will be collected at pickup.";

        res.status(201).json({
            success: true,
            message: paymentMessage,
            payment_successful: result.payment_successful,
            data: result.order
        });
    } catch (error) {
        next(error);
    }
});

// POST /api/orders/:orderId/payment
// Retry a failed simulated online payment.
router.post("/:orderId/payment", optionalCustomerAuth, (req, res, next) => {
    try {
        const orderId = Number(req.params.orderId);

        const result = orderService.retryPayment(
            orderId,
            req.body,
            req.customer || null
        );

        res.status(200).json({
            success: true,
            message: result.payment_successful
                ? "Payment successful."
                : "Payment failed. You can try again.",
            payment_successful: result.payment_successful,
            data: result.order
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/orders/:orderNumber?email=student@example.com
// Guest and legacy email-based order tracking.
router.get("/:orderNumber", (req, res, next) => {
    try {
        const order = orderService.trackOrder(
            req.params.orderNumber,
            req.query.email
        );

        res.status(200).json({
            success: true,
            data: order
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
