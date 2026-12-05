
const express = require("express");
const staffService = require("../services/staffService");
const requireStaffAuth = require("../middleware/requireStaffAuth");

const router = express.Router();

// POST /api/staff/login
router.post("/login", (req, res, next) => {
    try {
        const result = staffService.login(req.body);

        res.status(200).json({
            success: true,
            message: "Staff login successful.",
            data: result
        });
    } catch (error) {
        next(error);
    }
});

// GET /api/staff/orders
// Returns only the authenticated staff member's vendor orders.
router.get("/orders", requireStaffAuth, (req, res, next) => {
    try {
        const orders = staffService.getVendorOrders(
            req.staff.vendor_id
        );

        res.status(200).json({
            success: true,
            count: orders.length,
            vendor: {
                id: req.staff.vendor_id,
                name: req.staff.vendor_name
            },
            data: orders
        });
    } catch (error) {
        next(error);
    }
});

// PATCH /api/staff/orders/:vendorOrderId/status
router.patch(
    "/orders/:vendorOrderId/status",
    requireStaffAuth,
    (req, res, next) => {
        try {
            const vendorOrderId = Number(
                req.params.vendorOrderId
            );

            const updatedOrder = staffService.updateOrderStatus(
                vendorOrderId,
                req.staff.vendor_id,
                req.body.status
            );

            res.status(200).json({
                success: true,
                message: "Vendor order status updated successfully.",
                data: updatedOrder
            });
        } catch (error) {
            next(error);
        }
    }
);

module.exports = router;
