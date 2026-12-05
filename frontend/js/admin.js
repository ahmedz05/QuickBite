
"use strict";

const API_BASE = "/api/admin";
const TOKEN_KEY = "quickbite-admin-token";
const PROFILE_KEY = "quickbite-admin-profile";

const loginScreen = document.getElementById("loginScreen");
const dashboardScreen = document.getElementById("dashboardScreen");
const loginForm = document.getElementById("loginForm");
const loginButton = document.getElementById("loginButton");
const loginError = document.getElementById("loginError");
const logoutButton = document.getElementById("logoutButton");
const sidebarUsername = document.getElementById("sidebarUsername");
const pageTitle = document.getElementById("pageTitle");
const globalMessage = document.getElementById("globalMessage");

let currentSection = "overview";
let allOrders = [];
let messageTimeout = null;

function getToken() {
    return sessionStorage.getItem(TOKEN_KEY);
}

function getProfile() {
    try {
        return JSON.parse(sessionStorage.getItem(PROFILE_KEY) || "null");
    } catch {
        return null;
    }
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value.replace(" ", "T") + "Z");

    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    return date.toLocaleString();
}

function formatMoney(value) {
    const amount = Number(value);

    if (!Number.isFinite(amount)) {
        return "—";
    }

    return `${amount.toFixed(2)} EGP`;
}

function showMessage(message, type = "success") {
    clearTimeout(messageTimeout);

    globalMessage.textContent = message;
    globalMessage.className = `message ${type}`;

    messageTimeout = setTimeout(() => {
        globalMessage.textContent = "";
        globalMessage.className = "message";
    }, 4500);
}

async function apiRequest(endpoint, options = {}) {
    const token = getToken();

    const headers = {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
    };

    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers
    });

    let result;

    try {
        result = await response.json();
    } catch {
        result = {};
    }

    if (response.status === 401) {
        logout(false);
        throw new Error("Your admin session has expired. Please sign in again.");
    }

    if (!response.ok || result.success === false) {
        throw new Error(result.message || "Request failed. Please try again.");
    }

    return result;
}

function showLogin() {
    loginScreen.classList.remove("hidden");
    dashboardScreen.classList.add("hidden");
}

function showDashboard() {
    loginScreen.classList.add("hidden");
    dashboardScreen.classList.remove("hidden");

    const profile = getProfile();

    sidebarUsername.textContent = profile?.username || "Administrator";

    loadSection(currentSection);
}

async function logout(showNotification = true) {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(PROFILE_KEY);

    loginForm.reset();
    loginError.textContent = "";
    showLogin();

    if (showNotification) {
        loginError.textContent = "You have signed out.";
        loginError.className = "message success";
    }
}

loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    loginError.textContent = "";
    loginError.className = "message";
    loginButton.disabled = true;
    loginButton.textContent = "Signing in...";

    try {
        const username = document.getElementById("username").value.trim();
        const password = document.getElementById("password").value;

        const response = await fetch(`${API_BASE}/login`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ username, password })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Login failed.");
        }

        sessionStorage.setItem(TOKEN_KEY, result.data.token);
        sessionStorage.setItem(
            PROFILE_KEY,
            JSON.stringify(result.data.admin)
        );

        loginForm.reset();
        currentSection = "overview";
        updateNavigation("overview");
        showDashboard();
    } catch (error) {
        loginError.textContent = error.message;
        loginError.className = "message error";
    } finally {
        loginButton.disabled = false;
        loginButton.textContent = "Sign In";
    }
});

logoutButton.addEventListener("click", () => logout(true));

function updateNavigation(section) {
    currentSection = section;

    document.querySelectorAll(".nav-link").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.section === section
        );
    });

    document.querySelectorAll(".content-section").forEach(element => {
        element.classList.toggle(
            "hidden",
            element.id !== `section-${section}`
        );
    });

    const titles = {
        overview: "Overview",
        vendors: "Vendors",
        menu: "Menu Management",
        customers: "Customers",
        orders: "Orders"
    };

    pageTitle.textContent = titles[section] || "Dashboard";
}

document.querySelectorAll(".nav-link").forEach(button => {
    button.addEventListener("click", () => {
        const section = button.dataset.section;
        updateNavigation(section);
        loadSection(section);
    });
});

document.querySelectorAll("[data-refresh]").forEach(button => {
    button.addEventListener("click", () => {
        loadSection(button.dataset.refresh);
    });
});

async function loadSection(section) {
    updateNavigation(section);

    try {
        if (section === "overview") await loadOverview();
        if (section === "vendors") await loadVendors();
        if (section === "menu") await loadMenu();
        if (section === "customers") await loadCustomers();
        if (section === "orders") await loadOrders();
    } catch (error) {
        showMessage(error.message, "error");
    }
}

// OVERVIEW

async function loadOverview() {
    const response = await apiRequest("/overview");
    const stats = response.data;

    document.getElementById("statVendors").textContent = stats.vendors;
    document.getElementById("statActiveVendors").textContent =
        `Active: ${stats.activeVendors}`;

    document.getElementById("statMenu").textContent = stats.menuItems;
    document.getElementById("statAvailableMenu").textContent =
        `Available: ${stats.availableMenuItems}`;

    document.getElementById("statCustomers").textContent = stats.customers;
    document.getElementById("statOrders").textContent = stats.orders;
}

// VENDORS

async function loadVendors() {
    const table = document.getElementById("vendorsTable");
    table.innerHTML = `
        <tr><td colspan="5" class="empty-cell">Loading vendors...</td></tr>
    `;

    const response = await apiRequest("/vendors");
    const vendors = response.data || [];

    document.getElementById("vendorCount").textContent =
        `${vendors.length} vendors`;

    if (vendors.length === 0) {
        table.innerHTML = `
            <tr><td colspan="5" class="empty-cell">No vendors found.</td></tr>
        `;
        return;
    }

    table.innerHTML = vendors.map(vendor => {
        const active = vendor.is_active === true;

        return `
            <tr>
                <td>
                    <strong>${escapeHTML(vendor.name)}</strong>
                    <br>
                    <small>${escapeHTML(vendor.description || "")}</small>
                </td>
                <td>${Number(vendor.menu_item_count) || 0}</td>
                <td>${Number(vendor.order_count) || 0}</td>
                <td>
                    <span class="status-badge ${active ? "active" : "inactive"}">
                        ${active ? "Active" : "Inactive"}
                    </span>
                </td>
                <td>
                    <button
                        class="action-button"
                        data-vendor-id="${Number(vendor.id)}"
                        data-active="${active ? "true" : "false"}"
                    >
                        ${active ? "Deactivate" : "Activate"}
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

document.getElementById("vendorsTable").addEventListener("click", async event => {
    const button = event.target.closest("[data-vendor-id]");

    if (!button) return;

    const id = Number(button.dataset.vendorId);
    const currentlyActive = button.dataset.active === "true";
    const nextStatus = !currentlyActive;

    const confirmed = window.confirm(
        `${nextStatus ? "Activate" : "Deactivate"} this vendor?`
    );

    if (!confirmed) return;

    button.disabled = true;

    try {
        await apiRequest(`/vendors/${id}/status`, {
            method: "PATCH",
            body: JSON.stringify({ is_active: nextStatus })
        });

        showMessage(
            `Vendor ${nextStatus ? "activated" : "deactivated"} successfully.`
        );

        await Promise.all([loadVendors(), loadOverview()]);
    } catch (error) {
        showMessage(error.message, "error");
        button.disabled = false;
    }
});

// MENU ITEMS

async function loadMenu() {
    const table = document.getElementById("menuTable");

    table.innerHTML = `
        <tr><td colspan="6" class="empty-cell">Loading menu items...</td></tr>
    `;

    const response = await apiRequest("/menu");
    const items = response.data || [];

    document.getElementById("menuCount").textContent =
        `${items.length} items`;

    if (items.length === 0) {
        table.innerHTML = `
            <tr><td colspan="6" class="empty-cell">No menu items found.</td></tr>
        `;
        return;
    }

    table.innerHTML = items.map(item => {
        const available = item.is_available === true;

        return `
            <tr>
                <td><strong>${escapeHTML(item.name)}</strong></td>
                <td>${escapeHTML(item.vendor_name)}</td>
                <td>${escapeHTML(item.category || "Other")}</td>
                <td>${formatMoney(item.price)}</td>
                <td>
                    <span class="status-badge ${available ? "available" : "unavailable"}">
                        ${available ? "Available" : "Unavailable"}
                    </span>
                </td>
                <td>
                    <button
                        class="action-button"
                        data-menu-id="${Number(item.id)}"
                        data-available="${available ? "true" : "false"}"
                    >
                        ${available ? "Disable" : "Enable"}
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

document.getElementById("menuTable").addEventListener("click", async event => {
    const button = event.target.closest("[data-menu-id]");

    if (!button) return;

    const id = Number(button.dataset.menuId);
    const currentlyAvailable = button.dataset.available === "true";
    const nextAvailability = !currentlyAvailable;

    const confirmed = window.confirm(
        `${nextAvailability ? "Enable" : "Disable"} this menu item?`
    );

    if (!confirmed) return;

    button.disabled = true;

    try {
        await apiRequest(`/menu/${id}/availability`, {
            method: "PATCH",
            body: JSON.stringify({ is_available: nextAvailability })
        });

        showMessage(
            `Menu item ${nextAvailability ? "enabled" : "disabled"} successfully.`
        );

        await Promise.all([loadMenu(), loadOverview()]);
    } catch (error) {
        showMessage(error.message, "error");
        button.disabled = false;
    }
});

// CUSTOMERS

async function loadCustomers() {
    const table = document.getElementById("customersTable");

    table.innerHTML = `
        <tr><td colspan="5" class="empty-cell">Loading customers...</td></tr>
    `;

    const response = await apiRequest("/customers");
    const customers = response.data || [];

    document.getElementById("customerCount").textContent =
        `${customers.length} customers`;

    if (customers.length === 0) {
        table.innerHTML = `
            <tr><td colspan="5" class="empty-cell">No customers registered yet.</td></tr>
        `;
        return;
    }

    table.innerHTML = customers.map(customer => `
        <tr>
            <td><strong>${escapeHTML(customer.full_name)}</strong></td>
            <td>${escapeHTML(customer.email)}</td>
            <td>${escapeHTML(customer.account_type)}</td>
            <td>
                <span class="status-badge ${customer.is_active ? "active" : "inactive"}">
                    ${customer.is_active ? "Active" : "Inactive"}
                </span>
            </td>
            <td>${escapeHTML(formatDate(customer.created_at))}</td>
        </tr>
    `).join("");
}

// ORDERS

async function loadOrders() {
    const table = document.getElementById("ordersTable");

    table.innerHTML = `
        <tr><td colspan="6" class="empty-cell">Loading orders...</td></tr>
    `;

    const response = await apiRequest("/orders");
    allOrders = response.data || [];

    document.getElementById("orderCount").textContent =
        `${allOrders.length} orders`;

    if (allOrders.length === 0) {
        table.innerHTML = `
            <tr><td colspan="6" class="empty-cell">No orders found.</td></tr>
        `;
        return;
    }

    table.innerHTML = allOrders.map(order => `
        <tr>
            <td><strong>${escapeHTML(order.order_number)}</strong></td>
            <td>
                ${escapeHTML(order.student_name)}
                <br>
                <small>${escapeHTML(order.student_email)}</small>
            </td>
            <td>${formatMoney(order.total_amount)}</td>
            <td>
                <span class="status-badge ${paymentStatusClass(order.payment_status)}">
                    ${escapeHTML(order.payment_status)}
                </span>
                <br>
                <small>${escapeHTML(order.payment_method)}</small>
            </td>
            <td>${escapeHTML(formatDate(order.created_at))}</td>
            <td>
                <button
                    class="action-button"
                    data-order-id="${Number(order.id)}"
                    aria-expanded="false"
                >
                    View Details
                </button>
            </td>
        </tr>
        <tr class="details-row hidden" id="order-details-${Number(order.id)}">
            <td colspan="6">
                ${renderOrderDetails(order)}
            </td>
        </tr>
    `).join("");
}

function paymentStatusClass(status) {
    const normalized = String(status || "").toLowerCase();

    if (normalized === "paid") return "paid";
    if (normalized === "failed") return "failed";

    return "pending";
}

function renderOrderDetails(order) {
    const vendorOrders = Array.isArray(order.vendor_orders)
        ? order.vendor_orders
        : [];

    if (vendorOrders.length === 0) {
        return "<p>No vendor order details available.</p>";
    }

    return vendorOrders.map(vendorOrder => {
        const items = Array.isArray(vendorOrder.items)
            ? vendorOrder.items
            : [];

        return `
            <div class="order-vendor">
                <strong>
                    ${escapeHTML(vendorOrder.vendor_name)}
                    — ${escapeHTML(vendorOrder.suborder_number)}
                </strong>

                <p>
                    Fulfillment:
                    ${escapeHTML(vendorOrder.status)}
                    · Total: ${formatMoney(vendorOrder.total_amount)}
                </p>

                ${items.map(item => `
                    <p>
                        ${escapeHTML(item.item_name)}
                        × ${Number(item.quantity)}
                        — ${formatMoney(item.subtotal)}
                    </p>
                `).join("")}
            </div>
        `;
    }).join("");
}

document.getElementById("ordersTable").addEventListener("click", event => {
    const button = event.target.closest("[data-order-id]");

    if (!button) return;

    const orderId = Number(button.dataset.orderId);
    const details = document.getElementById(`order-details-${orderId}`);

    if (!details) return;

    const isHidden = details.classList.toggle("hidden");

    button.textContent = isHidden ? "View Details" : "Hide Details";
    button.setAttribute("aria-expanded", String(!isHidden));
});

// INITIALIZATION

function initialize() {
    if (getToken()) {
        showDashboard();
    } else {
        showLogin();
    }
}

initialize();
