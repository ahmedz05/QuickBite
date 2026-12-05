
"use strict";

const API_BASE = "/api";
const TOKEN_KEY = "quickbite-staff-token";
const STAFF_KEY = "quickbite-staff-profile";

const state = {
    token: sessionStorage.getItem(TOKEN_KEY),
    staff: null,
    orders: [],
    activeView: "overview",
    selectedOrderId: null,
    loading: false,
    refreshTimer: null
};

const elements = {
    loginScreen: document.getElementById("loginScreen"),
    dashboardScreen: document.getElementById("dashboardScreen"),
    loginForm: document.getElementById("loginForm"),
    loginError: document.getElementById("loginError"),
    loginButton: document.getElementById("loginButton"),
    username: document.getElementById("username"),
    password: document.getElementById("password"),
    logoutButton: document.getElementById("logoutButton"),
    sidebar: document.getElementById("sidebar"),
    menuToggle: document.getElementById("menuToggle"),
    sidebarVendorName: document.getElementById("sidebarVendorName"),
    sidebarStaffName: document.getElementById("sidebarStaffName"),
    sidebarAvatar: document.getElementById("sidebarAvatar"),
    welcomeTitle: document.getElementById("welcomeTitle"),
    pageTitle: document.getElementById("pageTitle"),
    refreshButton: document.getElementById("refreshButton"),
    overviewView: document.getElementById("overviewView"),
    ordersView: document.getElementById("ordersView"),
    dashboardError: document.getElementById("dashboardError"),
    totalOrders: document.getElementById("totalOrders"),
    pendingOrders: document.getElementById("pendingOrders"),
    preparingOrders: document.getElementById("preparingOrders"),
    readyOrders: document.getElementById("readyOrders"),
    collectedOrders: document.getElementById("collectedOrders"),
    recentOrders: document.getElementById("recentOrders"),
    ordersList: document.getElementById("ordersList"),
    ordersCount: document.getElementById("ordersCount"),
    orderSearch: document.getElementById("orderSearch"),
    statusFilter: document.getElementById("statusFilter"),
    dateFilter: document.getElementById("dateFilter"),
    sortOrders: document.getElementById("sortOrders"),
    orderModal: document.getElementById("orderModal"),
    modalOrderNumber: document.getElementById("modalOrderNumber"),
    modalOrderContent: document.getElementById("modalOrderContent"),
    closeModalButton: document.getElementById("closeModalButton"),
    toast: document.getElementById("toast")
};

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function formatMoney(value) {
    const amount = Number(value);

    if (!Number.isFinite(amount)) {
        return "EGP 0.00";
    }

    return new Intl.NumberFormat("en-EG", {
        style: "currency",
        currency: "EGP"
    }).format(amount);
}

function formatDate(value) {
    if (!value) {
        return "Not available";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Not available";
    }

    return date.toLocaleString();
}

function statusClass(status) {
    switch (status) {
        case "Pending":
            return "status-pending";
        case "Preparing":
            return "status-preparing";
        case "Ready for Pickup":
            return "status-ready";
        case "Collected":
            return "status-collected";
        default:
            return "";
    }
}

function nextStatus(status) {
    const transitions = {
        Pending: "Preparing",
        Preparing: "Ready for Pickup",
        "Ready for Pickup": "Collected"
    };

    return transitions[status] || null;
}

async function apiRequest(endpoint, options = {}) {
    const headers = {
        ...(options.headers || {})
    };

    if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
    }

    if (state.token) {
        headers.Authorization = `Bearer ${state.token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers
    });

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("The server returned an invalid response.");
    }

    if (!response.ok || result.success === false) {
        if (
            response.status === 401 &&
            endpoint !== "/staff/login"
        ) {
            logout(false);
        }

        throw new Error(
            result.message || "Something went wrong."
        );
    }

    return result;
}

function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("show");

    window.clearTimeout(showToast.timer);

    showToast.timer = window.setTimeout(() => {
        elements.toast.classList.remove("show");
    }, 3000);
}

function showDashboardError(message = "") {
    elements.dashboardError.textContent = message;
    elements.dashboardError.hidden = !message;
}

function setScreen(authenticated) {
    elements.loginScreen.hidden = authenticated;
    elements.dashboardScreen.hidden = !authenticated;
}

function saveSession(data) {
    state.token = data.token;
    state.staff = data.staff;

    sessionStorage.setItem(TOKEN_KEY, data.token);
    sessionStorage.setItem(STAFF_KEY, JSON.stringify(data.staff));
}

function clearSession() {
    state.token = null;
    state.staff = null;
    state.orders = [];

    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(STAFF_KEY);

    if (state.refreshTimer) {
        window.clearInterval(state.refreshTimer);
        state.refreshTimer = null;
    }
}

function logout(notify = true) {
    clearSession();

    elements.loginForm.reset();
    elements.loginError.textContent = "";

    closeOrderModal();
    setScreen(false);

    if (notify) {
        showToast("You have signed out.");
    }
}

function restoreSession() {
    const savedStaff = sessionStorage.getItem(STAFF_KEY);

    if (!state.token || !savedStaff) {
        clearSession();
        return false;
    }

    try {
        state.staff = JSON.parse(savedStaff);

        if (
            !state.staff ||
            !Number.isSafeInteger(state.staff.id) ||
            !Number.isSafeInteger(state.staff.vendor_id)
        ) {
            clearSession();
            return false;
        }

        return true;
    } catch {
        clearSession();
        return false;
    }
}

function renderStaffInfo() {
    const vendorName = state.staff.vendor_name || "Vendor";
    const staffName = state.staff.username || "Staff";

    elements.sidebarVendorName.textContent = vendorName;
    elements.sidebarStaffName.textContent = staffName;
    elements.sidebarAvatar.textContent = vendorName.charAt(0).toUpperCase();
    elements.welcomeTitle.textContent = `Welcome back, ${staffName}!`;
}

async function handleLogin(event) {
    event.preventDefault();

    elements.loginError.textContent = "";
    elements.loginButton.disabled = true;
    elements.loginButton.textContent = "Signing in...";

    try {
        const result = await apiRequest("/staff/login", {
            method: "POST",
            body: JSON.stringify({
                username: elements.username.value.trim(),
                password: elements.password.value
            })
        });

        saveSession(result.data);

        elements.loginForm.reset();

        renderStaffInfo();
        setScreen(true);

        await loadOrders();

        startAutoRefresh();

        showToast("Welcome to your vendor workspace.");
    } catch (error) {
        elements.loginError.textContent = error.message;
    } finally {
        elements.loginButton.disabled = false;
        elements.loginButton.textContent = "Sign in";
    }
}

async function loadOrders(showErrors = true) {
    if (!state.token || state.loading) {
        return;
    }

    state.loading = true;

    try {
        const result = await apiRequest("/staff/orders");

        if (!Array.isArray(result.data)) {
            throw new Error("The server returned an invalid orders list.");
        }

        state.orders = result.data;

        if (result.vendor) {
            state.staff.vendor_name = result.vendor.name;
            renderStaffInfo();

            sessionStorage.setItem(
                STAFF_KEY,
                JSON.stringify(state.staff)
            );
        }

        renderStatistics();
        renderRecentOrders();
        renderOrders();

        showDashboardError("");
    } catch (error) {
        if (showErrors && state.token) {
            showDashboardError(error.message);
        }
    } finally {
        state.loading = false;
    }
}

function renderStatistics() {
    const counts = {
        Pending: 0,
        Preparing: 0,
        "Ready for Pickup": 0,
        Collected: 0
    };

    state.orders.forEach(order => {
        if (Object.hasOwn(counts, order.status)) {
            counts[order.status]++;
        }
    });

    elements.totalOrders.textContent = state.orders.length;
    elements.pendingOrders.textContent = counts.Pending;
    elements.preparingOrders.textContent = counts.Preparing;
    elements.readyOrders.textContent = counts["Ready for Pickup"];
    elements.collectedOrders.textContent = counts.Collected;
}

function getItemsPreview(order) {
    if (!Array.isArray(order.items) || order.items.length === 0) {
        return "No item details available";
    }

    return order.items.map(item =>
        `${item.quantity} × ${escapeHTML(item.item_name)}`
    ).join(" · ");
}

function getOrderDate(order) {
    const date = new Date(order.created_at);

    return Number.isNaN(date.getTime()) ? null : date;
}

function createOrderCard(order) {
    const next = nextStatus(order.status);

    return `
        <article class="order-card">
            <div class="order-main">
                <div class="order-number">
                    ${escapeHTML(order.order_number || order.suborder_number || `Order #${order.vendor_order_id}`)}
                </div>

                <div class="order-meta">
                    <span>${escapeHTML(formatDate(order.created_at))}</span>
                    <span>${escapeHTML(formatMoney(order.vendor_total))}</span>
                    <span>${escapeHTML(order.payment_status || "Unknown payment status")}</span>
                </div>

                <div class="order-items-preview">
                    ${getItemsPreview(order)}
                </div>
            </div>

            <div class="order-actions">
                <span class="status-badge ${statusClass(order.status)}">
                    ${escapeHTML(order.status)}
                </span>

                <button
                    class="order-button"
                    data-view-order="${Number(order.vendor_order_id)}"
                >
                    Details
                </button>

                ${next ? `
                    <button
                        class="order-button"
                        data-update-order="${Number(order.vendor_order_id)}"
                        data-next-status="${escapeHTML(next)}"
                    >
                        ${escapeHTML(next)}
                    </button>
                ` : ""}
            </div>
        </article>
    `;
}

function renderRecentOrders() {
    const recent = [...state.orders]
        .sort((a, b) => {
            return (getOrderDate(b)?.getTime() || 0) -
                (getOrderDate(a)?.getTime() || 0);
        })
        .slice(0, 5);

    if (recent.length === 0) {
        elements.recentOrders.innerHTML = `
            <div class="empty-state">
                No orders yet. New orders will appear here.
            </div>
        `;
        return;
    }

    elements.recentOrders.innerHTML = recent
        .map(createOrderCard)
        .join("");
}

function getFilteredOrders() {
    let orders = [...state.orders];

    const search = elements.orderSearch.value.trim().toLowerCase();
    const status = elements.statusFilter.value;
    const dateFilter = elements.dateFilter.value;
    const sort = elements.sortOrders.value;

    if (search) {
        orders = orders.filter(order => {
            return [
                order.order_number,
                order.suborder_number,
                order.vendor_order_id
            ].some(value =>
                String(value ?? "").toLowerCase().includes(search)
            );
        });
    }

    if (status !== "all") {
        orders = orders.filter(order => order.status === status);
    }

    if (dateFilter !== "all") {
        const now = new Date();
        const start = new Date(now);

        if (dateFilter === "today") {
            start.setHours(0, 0, 0, 0);
        } else {
            start.setDate(start.getDate() - 7);
            start.setHours(0, 0, 0, 0);
        }

        orders = orders.filter(order => {
            const date = getOrderDate(order);

            return date &&
                date >= start &&
                date <= now;
        });
    }

    orders.sort((a, b) => {
        const first = getOrderDate(a)?.getTime() || 0;
        const second = getOrderDate(b)?.getTime() || 0;

        return sort === "oldest"
            ? first - second
            : second - first;
    });

    return orders;
}

function renderOrders() {
    const orders = getFilteredOrders();

    elements.ordersCount.textContent =
        `${orders.length} ${orders.length === 1 ? "order" : "orders"}`;

    if (orders.length === 0) {
        elements.ordersList.innerHTML = `
            <div class="empty-state">
                No orders match your current filters.
            </div>
        `;
        return;
    }

    elements.ordersList.innerHTML = orders
        .map(createOrderCard)
        .join("");
}

function switchView(view) {
    state.activeView = view;

    elements.overviewView.hidden = view !== "overview";
    elements.ordersView.hidden = view !== "orders";

    elements.pageTitle.textContent =
        view === "overview" ? "Overview" : "Orders";

    document.querySelectorAll(".nav-link").forEach(link => {
        link.classList.toggle(
            "active",
            link.dataset.view === view
        );
    });

    elements.sidebar.classList.remove("open");

    if (view === "orders") {
        renderOrders();
    }
}

function openOrderModal(orderId) {
    const order = state.orders.find(item =>
        Number(item.vendor_order_id) === Number(orderId)
    );

    if (!order) {
        showToast("Order could not be found.");
        return;
    }

    state.selectedOrderId = order.vendor_order_id;

    elements.modalOrderNumber.textContent =
        order.order_number || order.suborder_number || `Order #${order.vendor_order_id}`;

    const items = Array.isArray(order.items) ? order.items : [];

    elements.modalOrderContent.innerHTML = `
        <div class="modal-section">
            <h3>Order information</h3>

            <div class="modal-item">
                <span>Suborder</span>
                <strong>${escapeHTML(order.suborder_number || "N/A")}</strong>
            </div>

            <div class="modal-item">
                <span>Status</span>
                <strong>${escapeHTML(order.status)}</strong>
            </div>

            <div class="modal-item">
                <span>Created</span>
                <strong>${escapeHTML(formatDate(order.created_at))}</strong>
            </div>

            <div class="modal-item">
                <span>Pickup time</span>
                <strong>${escapeHTML(order.pickup_time || "Not specified")}</strong>
            </div>

            <div class="modal-item">
                <span>Payment</span>
                <strong>${escapeHTML(order.payment_method || "N/A")}</strong>
            </div>

            <div class="modal-item">
                <span>Payment status</span>
                <strong>${escapeHTML(order.payment_status || "N/A")}</strong>
            </div>
        </div>

        <div class="modal-section">
            <h3>Items</h3>

            ${items.length ? items.map(item => `
                <div class="modal-item">
                    <span>
                        ${Number(item.quantity)} × ${escapeHTML(item.item_name)}
                    </span>
                    <strong>${escapeHTML(formatMoney(item.subtotal))}</strong>
                </div>
            `).join("") : "<p>No item details available.</p>"}
        </div>

        <div class="modal-section">
            <div class="modal-item">
                <strong>Vendor total</strong>
                <strong>${escapeHTML(formatMoney(order.vendor_total))}</strong>
            </div>
        </div>

        <div class="modal-actions">
            ${nextStatus(order.status) ? `
                <button
                    class="primary-button"
                    data-update-order="${Number(order.vendor_order_id)}"
                    data-next-status="${escapeHTML(nextStatus(order.status))}"
                >
                    Move to ${escapeHTML(nextStatus(order.status))}
                </button>
            ` : ""}
        </div>
    `;

    elements.orderModal.hidden = false;
}

function closeOrderModal() {
    elements.orderModal.hidden = true;
    elements.modalOrderContent.innerHTML = "";
    state.selectedOrderId = null;
}

async function updateOrderStatus(orderId, newStatus) {
    const order = state.orders.find(item =>
        Number(item.vendor_order_id) === Number(orderId)
    );

    if (!order || nextStatus(order.status) !== newStatus) {
        showToast("Invalid order status transition.");
        return;
    }

    const confirmed = window.confirm(
        `Move order ${order.order_number || order.suborder_number} to "${newStatus}"?`
    );

    if (!confirmed) {
        return;
    }

    try {
        await apiRequest(
            `/staff/orders/${encodeURIComponent(orderId)}/status`,
            {
                method: "PATCH",
                body: JSON.stringify({
                    status: newStatus
                })
            }
        );

        await loadOrders();

        if (state.selectedOrderId) {
            openOrderModal(state.selectedOrderId);
        }

        showToast(`Order updated to ${newStatus}.`);
    } catch (error) {
        showToast(error.message);
    }
}

function startAutoRefresh() {
    if (state.refreshTimer) {
        window.clearInterval(state.refreshTimer);
    }

    state.refreshTimer = window.setInterval(() => {
        if (!document.hidden && state.token) {
            loadOrders(false);
        }
    }, 30000);
}

function bindEvents() {
    elements.loginForm.addEventListener("submit", handleLogin);

    elements.logoutButton.addEventListener("click", () => {
        logout();
    });

    elements.refreshButton.addEventListener("click", () => {
        loadOrders();
        showToast("Refreshing orders...");
    });

    elements.menuToggle.addEventListener("click", () => {
        elements.sidebar.classList.toggle("open");
    });

    document.querySelectorAll(".nav-link").forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();
            switchView(link.dataset.view);
        });
    });

    document.querySelectorAll("[data-go-orders]").forEach(button => {
        button.addEventListener("click", () => {
            switchView("orders");
        });
    });

    [
        elements.orderSearch,
        elements.statusFilter,
        elements.dateFilter,
        elements.sortOrders
    ].forEach(control => {
        control.addEventListener("input", renderOrders);
        control.addEventListener("change", renderOrders);
    });

    document.addEventListener("click", event => {
        const detailsButton = event.target.closest("[data-view-order]");

        if (detailsButton) {
            openOrderModal(detailsButton.dataset.viewOrder);
            return;
        }

        const updateButton = event.target.closest("[data-update-order]");

        if (updateButton) {
            updateOrderStatus(
                Number(updateButton.dataset.updateOrder),
                updateButton.dataset.nextStatus
            );
        }
    });

    elements.closeModalButton.addEventListener(
        "click",
        closeOrderModal
    );

    document.querySelector("[data-close-modal]").addEventListener(
        "click",
        closeOrderModal
    );

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeOrderModal();
        }
    });
}

async function initialize() {
    bindEvents();

    if (!restoreSession()) {
        setScreen(false);
        return;
    }

    setScreen(true);
    renderStaffInfo();

    await loadOrders();

    if (state.token) {
        startAutoRefresh();
    }
}

initialize();
