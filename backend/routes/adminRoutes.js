
"use strict";

const express = require("express");
const adminService = require("../services/adminService");
const requireAdminAuth = require("../middleware/requireAdminAuth");

const router = express.Router();

// Admin login — intentionally public, but there is no public registration.
router.post("/login", (req, res, next) => {
    try {
        const result = adminService.login(req.body);

        res.status(200).json({
            success: true,
            message: "Admin login successful.",
            data: result
        });
    } catch (error) {
        next(error);
    }
});

// All routes below require a valid admin token.
router.use(requireAdminAuth);

router.get("/overview", (req, res, next) => {
    try {
        res.status(200).json({
            success: true,
            data: adminService.getOverview()
        });
    } catch (error) {
        next(error);
    }
});

router.get("/vendors", (req, res, next) => {
    try {
        const vendors = adminService.getVendors();

        res.status(200).json({
            success: true,
            count: vendors.length,
            data: vendors
        });
    } catch (error) {
        next(error);
    }
});

router.patch("/vendors/:id/status", (req, res, next) => {
    try {
        const vendor = adminService.updateVendorStatus(
            Number(req.params.id),
            req.body.is_active
        );

        res.status(200).json({
            success: true,
            message: "Vendor status updated successfully.",
            data: vendor
        });
    } catch (error) {
        next(error);
    }
});

router.get("/menu", (req, res, next) => {
    try {
        const items = adminService.getMenuItems();

        res.status(200).json({
            success: true,
            count: items.length,
            data: items
        });
    } catch (error) {
        next(error);
    }
});

router.patch("/menu/:id/availability", (req, res, next) => {
    try {
        const item = adminService.updateMenuAvailability(
            Number(req.params.id),
            req.body.is_available
        );

        res.status(200).json({
            success: true,
            message: "Menu item availability updated successfully.",
            data: item
        });
    } catch (error) {
        next(error);
    }
});

router.get("/customers", (req, res, next) => {
    try {
        const customers = adminService.getCustomers();

        res.status(200).json({
            success: true,
            count: customers.length,
            data: customers
        });
    } catch (error) {
        next(error);
    }
});

router.get("/orders", (req, res, next) => {
    try {
        const orders = adminService.getAllOrders();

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
