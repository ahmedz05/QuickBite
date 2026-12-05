
const API_BASE = "/api";
const CART_STORAGE_KEY = "quickbite-cart";
const CUSTOMER_TOKEN_KEY = "quickbite-customer-token";

function loadSavedCart() {
    try {
        const savedCart = JSON.parse(
            localStorage.getItem(CART_STORAGE_KEY) || "[]"
        );

        return Array.isArray(savedCart) ? savedCart : [];
    } catch {
        return [];
    }
}

function loadCustomerToken() {
    try {
        return sessionStorage.getItem(CUSTOMER_TOKEN_KEY) || null;
    } catch {
        return null;
    }
}

const state = {
    vendors: [],
    menu: [],
    selectedVendor: null,
    cart: loadSavedCart(),
    submittingOrder: false,
    currentOrder: null,
    customerToken: loadCustomerToken(),
    customer: null,
    loadingOrders: false,
    loggingOut: false
};

const elements = {
    vendorGrid: document.getElementById("vendorGrid"),
    menuGrid: document.getElementById("menuGrid"),
    menuSubtitle: document.getElementById("menuSubtitle"),
    searchInput: document.getElementById("searchInput"),
    categoryFilter: document.getElementById("categoryFilter"),
    vendorFilter: document.getElementById("vendorFilter"),

    cartPanel: document.getElementById("cartPanel"),
    cartItems: document.getElementById("cartItems"),
    cartCount: document.getElementById("cartCount"),
    cartTotal: document.getElementById("cartTotal"),
    cartVendor: document.getElementById("cartVendor"),
    overlay: document.getElementById("overlay"),
    toast: document.getElementById("toast"),
    checkoutButton: document.getElementById("checkoutButton"),

    checkoutModal: document.getElementById("checkoutModal"),
    checkoutContent: document.getElementById("checkoutContent"),
    checkoutForm: document.getElementById("checkoutForm"),
    checkoutItems: document.getElementById("checkoutItems"),
    checkoutTotal: document.getElementById("checkoutTotal"),
    checkoutError: document.getElementById("checkoutError"),
    closeCheckout: document.getElementById("closeCheckout"),
    placeOrderButton: document.getElementById("placeOrderButton"),
    simulationControl: document.getElementById("simulationControl"),
    simulationResult: document.getElementById("simulationResult"),

    accountToggle: document.getElementById("accountToggle"),
    accountButtonLabel: document.getElementById("accountButtonLabel"),
    accountModal: document.getElementById("accountModal"),
    closeAccount: document.getElementById("closeAccount"),
    accountModalTitle: document.getElementById("accountModalTitle"),

    authView: document.getElementById("authView"),
    showLoginTab: document.getElementById("showLoginTab"),
    showRegisterTab: document.getElementById("showRegisterTab"),

    loginForm: document.getElementById("loginForm"),
    loginEmail: document.getElementById("loginEmail"),
    loginPassword: document.getElementById("loginPassword"),
    loginError: document.getElementById("loginError"),
    loginButton: document.getElementById("loginButton"),
    switchToRegister: document.getElementById("switchToRegister"),

    registerForm: document.getElementById("registerForm"),
    registerName: document.getElementById("registerName"),
    registerEmail: document.getElementById("registerEmail"),
    registerPassword: document.getElementById("registerPassword"),
    confirmPassword: document.getElementById("confirmPassword"),
    registerError: document.getElementById("registerError"),
    registerButton: document.getElementById("registerButton"),
    switchToLogin: document.getElementById("switchToLogin"),

    profileView: document.getElementById("profileView"),
    profileAvatar: document.getElementById("profileAvatar"),
    profileName: document.getElementById("profileName"),
    profileEmail: document.getElementById("profileEmail"),
    profileAccountType: document.getElementById("profileAccountType"),
    refreshOrders: document.getElementById("refreshOrders"),
    customerOrders: document.getElementById("customerOrders"),
    profileError: document.getElementById("profileError"),
    logoutButton: document.getElementById("logoutButton")
};

const checkoutFormTemplate =
    elements.checkoutContent.innerHTML;

const vendorIcons = {
    "Burger Hub": "🍔",
    "Pizza Corner": "🍕",
    "Campus Café": "☕"
};

const categoryIcons = {
    Burgers: "🍔",
    Pizza: "🍕",
    Sides: "🍟",
    Drinks: "🥤",
    Snacks: "🧁",
    Sandwiches: "🥪"
};

// --------------------------------------------------
// API HELPERS
// --------------------------------------------------

async function fetchJSON(url, options = {}) {
    const response = await fetch(url, options);

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("The server returned an invalid response.");
    }

    if (!response.ok || !result.success) {
        const error = new Error(
            result.message || "Something went wrong. Please try again."
        );

        error.status = response.status;
        throw error;
    }

    return result;
}

function getCustomerHeaders(additionalHeaders = {}) {
    const headers = {
        ...additionalHeaders
    };

    if (state.customerToken) {
        headers.Authorization = `Bearer ${state.customerToken}`;
    }

    return headers;
}

function saveCustomerSession(token) {
    state.customerToken = token;

    try {
        sessionStorage.setItem(CUSTOMER_TOKEN_KEY, token);
    } catch (error) {
        console.error("Unable to save customer session:", error);
    }
}

function clearCustomerSession() {
    state.customerToken = null;
    state.customer = null;

    try {
        sessionStorage.removeItem(CUSTOMER_TOKEN_KEY);
    } catch (error) {
        console.error("Unable to clear customer session:", error);
    }

    updateAccountButton();
    showAuthenticationView("login");
}

function handleExpiredSession(error) {
    if (error && error.status === 401 && state.customerToken) {
        clearCustomerSession();
        showToast("Your session has expired. Please sign in again.");
        return true;
    }

    return false;
}

// --------------------------------------------------
// APPLICATION INITIALIZATION
// --------------------------------------------------

async function initializeApp() {
    try {
        const [vendorResult, menuResult] = await Promise.all([
            fetchJSON(`${API_BASE}/vendors`),
            fetchJSON(`${API_BASE}/menu`)
        ]);

        state.vendors = vendorResult.data;
        state.menu = menuResult.data;

        reconcileCartWithMenu();

        renderVendors();
        populateFilters();
        renderMenu();
        renderCart();
    } catch (error) {
        console.error("Initialization error:", error);

        elements.vendorGrid.innerHTML =
            '<p class="empty-message">Unable to load vendors. Please check that the server is running.</p>';

        elements.menuGrid.innerHTML =
            '<p class="empty-message">Unable to load the menu.</p>';
    }
}

async function initializeAccount() {
    updateAccountButton();

    if (!state.customerToken) {
        showAuthenticationView("login");
        return;
    }

    try {
        const result = await fetchJSON(
            `${API_BASE}/customers/me`,
            {
                headers: getCustomerHeaders()
            }
        );

        state.customer = result.data;

        updateAccountButton();
        renderCustomerProfile();

        await loadCustomerOrders();
    } catch (error) {
        console.error("Customer session initialization error:", error);

        if (error.status === 401) {
            clearCustomerSession();
        } else {
            showToast("Unable to load your account. Please try again.");
        }
    }
}

// --------------------------------------------------
// MENU AND VENDORS
// --------------------------------------------------

function reconcileCartWithMenu() {
    const validCart = [];

    for (const savedItem of state.cart) {
        const menuItem = state.menu.find(
            item => Number(item.id) === Number(savedItem.id)
        );

        if (!menuItem) continue;

        const quantity = Number(savedItem.quantity);

        if (!Number.isSafeInteger(quantity) || quantity < 1) {
            continue;
        }

        validCart.push({
            id: menuItem.id,
            vendor_id: menuItem.vendor_id,
            name: menuItem.name,
            price: Number(menuItem.price),
            vendor_name: menuItem.vendor_name,
            quantity: Math.min(quantity, 20)
        });
    }

    state.cart = validCart;
    saveCart();
}

function renderVendors() {
    if (!state.vendors.length) {
        elements.vendorGrid.innerHTML =
            '<p class="empty-message">No vendors are currently available.</p>';
        return;
    }

    elements.vendorGrid.innerHTML = state.vendors.map(vendor => `
        <article class="vendor-card ${state.selectedVendor === vendor.id ? "active" : ""}"
                 data-vendor-id="${vendor.id}">
            <div class="vendor-icon">
                ${vendorIcons[vendor.name] || "🍽️"}
            </div>
            <h3>${escapeHTML(vendor.name)}</h3>
            <p>${escapeHTML(vendor.description || "Discover our menu.")}</p>
            <span class="vendor-link">Explore menu →</span>
        </article>
    `).join("");

    elements.vendorGrid.querySelectorAll(".vendor-card").forEach(card => {
        card.addEventListener("click", () => {
            selectVendor(Number(card.dataset.vendorId));
        });
    });
}

function populateFilters() {
    const categories = [...new Set(
        state.menu.map(item => item.category)
    )].sort();

    elements.categoryFilter.innerHTML =
        '<option value="">All categories</option>' +
        categories.map(category => `
            <option value="${escapeHTML(category)}">${escapeHTML(category)}</option>
        `).join("");

    elements.vendorFilter.innerHTML =
        '<option value="">All vendors</option>' +
        state.vendors.map(vendor => `
            <option value="${vendor.id}">${escapeHTML(vendor.name)}</option>
        `).join("");
}

function selectVendor(vendorId) {
    state.selectedVendor = vendorId;
    elements.vendorFilter.value = String(vendorId);

    const vendor = state.vendors.find(item => item.id === vendorId);

    elements.menuSubtitle.textContent = vendor
        ? `Explore the menu from ${vendor.name}.`
        : "Explore the campus menu.";

    renderVendors();
    renderMenu();

    document.getElementById("menu").scrollIntoView({
        behavior: "smooth"
    });
}

function renderMenu() {
    const search = elements.searchInput.value.trim().toLowerCase();
    const category = elements.categoryFilter.value;
    const vendorId = elements.vendorFilter.value;

    const filteredItems = state.menu.filter(item => {
        const matchesSearch =
            item.name.toLowerCase().includes(search) ||
            (item.description || "").toLowerCase().includes(search);

        const matchesCategory =
            !category || item.category === category;

        const matchesVendor =
            !vendorId || item.vendor_id === Number(vendorId);

        return matchesSearch && matchesCategory && matchesVendor;
    });

    if (!filteredItems.length) {
        elements.menuGrid.innerHTML =
            '<p class="empty-message">No food items match your search.</p>';
        return;
    }

    elements.menuGrid.innerHTML = filteredItems.map(item => `
        <article class="menu-card">
            <div class="food-placeholder">
                ${categoryIcons[item.category] || "🍽️"}
            </div>

            <div class="menu-card-content">
                <span class="menu-category">${escapeHTML(item.category)}</span>
                <h3>${escapeHTML(item.name)}</h3>
                <p>${escapeHTML(item.description || "")}</p>

                <span class="menu-vendor">${escapeHTML(item.vendor_name)}</span>

                <div class="menu-card-bottom">
                    <span class="menu-price">${formatPrice(item.price)}</span>
                    <button
                        class="add-button"
                        type="button"
                        data-item-id="${item.id}"
                        aria-label="Add ${escapeHTML(item.name)} to cart"
                    >
                        +
                    </button>
                </div>
            </div>
        </article>
    `).join("");

    elements.menuGrid.querySelectorAll(".add-button").forEach(button => {
        button.addEventListener("click", () => {
            addToCart(Number(button.dataset.itemId));
        });
    });
}

// --------------------------------------------------
// CART
// --------------------------------------------------

function addToCart(itemId) {
    const item = state.menu.find(food => food.id === itemId);

    if (!item) {
        showToast("This menu item is no longer available.");
        return;
    }

    const existingItem = state.cart.find(
        cartItem => cartItem.id === itemId
    );

    if (existingItem) {
        if (existingItem.quantity >= 20) {
            showToast("Maximum quantity per item is 20.");
            return;
        }

        existingItem.quantity += 1;
    } else {
        state.cart.push({
            id: item.id,
            vendor_id: item.vendor_id,
            name: item.name,
            price: Number(item.price),
            vendor_name: item.vendor_name,
            quantity: 1
        });
    }

    saveCart();
    renderCart();

    showToast(`${item.name} added to your cart.`);
}

function changeQuantity(itemId, change) {
    const item = state.cart.find(food => food.id === itemId);

    if (!item) return;

    const newQuantity = item.quantity + change;

    if (newQuantity > 20) {
        showToast("Maximum quantity per item is 20.");
        return;
    }

    if (newQuantity <= 0) {
        state.cart = state.cart.filter(food => food.id !== itemId);
    } else {
        item.quantity = newQuantity;
    }

    saveCart();
    renderCart();
}

function saveCart() {
    localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify(state.cart)
    );
}

function getCartTotal() {
    return state.cart.reduce(
        (sum, item) => sum + Number(item.price) * item.quantity,
        0
    );
}

function groupCartByVendor() {
    const groups = new Map();

    for (const item of state.cart) {
        if (!groups.has(item.vendor_id)) {
            groups.set(item.vendor_id, {
                vendor_name: item.vendor_name,
                items: []
            });
        }

        groups.get(item.vendor_id).items.push(item);
    }

    return [...groups.values()];
}

function renderCart() {
    const totalQuantity = state.cart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    elements.cartCount.textContent = totalQuantity;
    elements.cartTotal.textContent = formatPrice(getCartTotal());
    elements.checkoutButton.disabled = state.cart.length === 0;

    if (!state.cart.length) {
        elements.cartVendor.textContent = "";
        elements.cartItems.innerHTML =
            '<p class="empty-cart">Your cart is looking a little hungry.</p>';
        return;
    }

    const vendorCount = new Set(
        state.cart.map(item => item.vendor_id)
    ).size;

    elements.cartVendor.textContent =
        `${vendorCount} vendor${vendorCount === 1 ? "" : "s"} in this cart`;

    elements.cartItems.innerHTML = groupCartByVendor().map(group => `
        <section class="cart-vendor-group">
            <h3>${escapeHTML(group.vendor_name)}</h3>

            ${group.items.map(item => `
                <div class="cart-item">
                    <div>
                        <h4>${escapeHTML(item.name)}</h4>
                        <p>${formatPrice(item.price)} each</p>

                        <div class="quantity-controls">
                            <button
                                type="button"
                                data-action="decrease"
                                data-id="${item.id}"
                                aria-label="Decrease ${escapeHTML(item.name)} quantity"
                            >−</button>

                            <span>${item.quantity}</span>

                            <button
                                type="button"
                                data-action="increase"
                                data-id="${item.id}"
                                aria-label="Increase ${escapeHTML(item.name)} quantity"
                            >+</button>
                        </div>
                    </div>

                    <strong>${formatPrice(item.price * item.quantity)}</strong>
                </div>
            `).join("")}
        </section>
    `).join("");

    elements.cartItems.querySelectorAll("button").forEach(button => {
        button.addEventListener("click", () => {
            const change =
                button.dataset.action === "increase" ? 1 : -1;

            changeQuantity(Number(button.dataset.id), change);
        });
    });
}

function openCart() {
    elements.cartPanel.classList.add("open");
    elements.cartPanel.setAttribute("aria-hidden", "false");
    elements.overlay.classList.add("visible");
}

function closeCart() {
    elements.cartPanel.classList.remove("open");
    elements.cartPanel.setAttribute("aria-hidden", "true");
    elements.overlay.classList.remove("visible");
}

// --------------------------------------------------
// CUSTOMER ACCOUNT MODAL
// --------------------------------------------------

function openAccountModal() {
    elements.accountModal.hidden = false;
    elements.accountModal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");

    if (state.customer) {
        renderCustomerProfile();
        loadCustomerOrders();
    } else {
        showAuthenticationView("login");
    }
}

function closeAccountModal() {
    elements.accountModal.hidden = true;
    elements.accountModal.setAttribute("aria-hidden", "true");

    if (elements.checkoutModal.hidden) {
        document.body.classList.remove("modal-open");
    }
}

function updateAccountButton() {
    if (!state.customer) {
        elements.accountButtonLabel.textContent = "Sign in";
        return;
    }

    const firstName = state.customer.full_name
        .trim()
        .split(/\s+/)[0];

    elements.accountButtonLabel.textContent =
        firstName || "My account";
}

function showAuthenticationView(mode = "login") {
    elements.authView.hidden = false;
    elements.profileView.hidden = true;

    elements.accountModalTitle.textContent =
        mode === "register" ? "Create your account." : "Welcome back.";

    elements.loginForm.hidden = mode !== "login";
    elements.registerForm.hidden = mode !== "register";

    elements.showLoginTab.classList.toggle(
        "active",
        mode === "login"
    );

    elements.showRegisterTab.classList.toggle(
        "active",
        mode === "register"
    );

    clearAccountErrors();

    if (mode === "login") {
        elements.loginEmail.focus();
    } else {
        elements.registerName.focus();
    }
}

function showProfileView() {
    elements.authView.hidden = true;
    elements.profileView.hidden = false;

    elements.accountModalTitle.textContent = "Your account.";
}

function clearAccountErrors() {
    elements.loginError.hidden = true;
    elements.loginError.textContent = "";

    elements.registerError.hidden = true;
    elements.registerError.textContent = "";

    elements.profileError.hidden = true;
    elements.profileError.textContent = "";
}

function showAccountError(element, message) {
    element.textContent = message;
    element.hidden = false;
}

function setAuthButtonLoading(button, isLoading, loadingText, defaultText) {
    button.disabled = isLoading;
    button.textContent = isLoading ? loadingText : defaultText;
}

function renderCustomerProfile() {
    if (!state.customer) return;

    const customer = state.customer;

    const initials = customer.full_name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part.charAt(0).toUpperCase())
        .join("");

    elements.profileAvatar.textContent = initials || "QB";
    elements.profileName.textContent = customer.full_name;
    elements.profileEmail.textContent = customer.email;

    elements.profileAccountType.textContent =
        formatAccountType(customer.account_type);

    updateAccountButton();
    showProfileView();
}

function formatAccountType(accountType) {
    if (!accountType) return "Customer";

    return accountType.charAt(0).toUpperCase() +
        accountType.slice(1);
}

// --------------------------------------------------
// CUSTOMER REGISTRATION AND LOGIN
// --------------------------------------------------

async function handleLogin(event) {
    event.preventDefault();

    clearAccountErrors();

    const formData = new FormData(elements.loginForm);

    const payload = {
        email: String(formData.get("email") || "").trim(),
        password: String(formData.get("password") || "")
    };

    setAuthButtonLoading(
        elements.loginButton,
        true,
        "Signing in...",
        "Sign in"
    );

    try {
        const result = await fetchJSON(
            `${API_BASE}/customers/login`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        await completeCustomerAuthentication(result.data);

        elements.loginForm.reset();

        showToast("Welcome back to QuickBite.");
    } catch (error) {
        console.error("Customer login error:", error);

        showAccountError(
            elements.loginError,
            error.message
        );
    } finally {
        setAuthButtonLoading(
            elements.loginButton,
            false,
            "Signing in...",
            "Sign in"
        );
    }
}

async function handleRegistration(event) {
    event.preventDefault();

    clearAccountErrors();

    const formData = new FormData(elements.registerForm);

    const fullName = String(
        formData.get("full_name") || ""
    ).trim();

    const email = String(
        formData.get("email") || ""
    ).trim();

    const password = String(
        formData.get("password") || ""
    );

    const confirmPassword = String(
        formData.get("confirm_password") || ""
    );

    if (password !== confirmPassword) {
        showAccountError(
            elements.registerError,
            "Your passwords do not match."
        );
        return;
    }

    if (new TextEncoder().encode(password).length > 72) {
        showAccountError(
            elements.registerError,
            "Your password cannot exceed 72 UTF-8 bytes."
        );
        return;
    }

    const payload = {
        full_name: fullName,
        email,
        password
    };

    setAuthButtonLoading(
        elements.registerButton,
        true,
        "Creating account...",
        "Create account"
    );

    try {
        const result = await fetchJSON(
            `${API_BASE}/customers/register`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        await completeCustomerAuthentication(result.data);

        elements.registerForm.reset();

        showToast("Your QuickBite account is ready!");
    } catch (error) {
        console.error("Customer registration error:", error);

        showAccountError(
            elements.registerError,
            error.message
        );
    } finally {
        setAuthButtonLoading(
            elements.registerButton,
            false,
            "Creating account...",
            "Create account"
        );
    }
}

async function completeCustomerAuthentication(authData) {
    if (!authData || !authData.token || !authData.customer) {
        throw new Error("The server returned incomplete account details.");
    }

    saveCustomerSession(authData.token);

    state.customer = authData.customer;

    updateAccountButton();
    renderCustomerProfile();

    await loadCustomerOrders();
}

async function logoutCustomer() {
    if (state.loggingOut || !state.customerToken) {
        return;
    }

    state.loggingOut = true;

    elements.logoutButton.disabled = true;
    elements.logoutButton.textContent = "Signing out...";

    elements.profileError.hidden = true;
    elements.profileError.textContent = "";

    try {
        await fetchJSON(
            `${API_BASE}/customers/logout`,
            {
                method: "POST",
                headers: getCustomerHeaders()
            }
        );

        // Clear the local session only after the server confirms logout.
        clearCustomerSession();

        elements.loginForm.reset();
        elements.registerForm.reset();

        closeAccountModal();

        showToast("You have been signed out.");
    } catch (error) {
        console.error("Customer logout error:", error);

        if (error.status === 401) {
            // The server has already rejected this session.
            // It is safe to clear the local token.
            clearCustomerSession();

            elements.loginForm.reset();
            elements.registerForm.reset();

            closeAccountModal();

            showToast("Your session has expired. You've been signed out.");
        } else {
            // Keep the customer signed in so they can retry.
            showAccountError(
                elements.profileError,
                error.message ||
                    "Unable to sign out. Please check your connection and try again."
            );
        }
    } finally {
        state.loggingOut = false;

        elements.logoutButton.disabled = false;
        elements.logoutButton.textContent = "Sign out";
    }

    // The shopping cart is intentionally preserved.
}

// --------------------------------------------------
// CUSTOMER ORDER HISTORY
// --------------------------------------------------

async function loadCustomerOrders() {
    if (!state.customerToken || !state.customer) return;
    if (state.loadingOrders) return;

    state.loadingOrders = true;

    elements.refreshOrders.disabled = true;
    elements.refreshOrders.textContent = "Loading...";

    elements.customerOrders.innerHTML =
        '<p class="loading-message">Loading your orders...</p>';

    elements.profileError.hidden = true;
    elements.profileError.textContent = "";

    try {
        const result = await fetchJSON(
            `${API_BASE}/customers/me/orders`,
            {
                headers: getCustomerHeaders()
            }
        );

        renderCustomerOrders(result.data || []);
    } catch (error) {
        console.error("Order history error:", error);

        if (handleExpiredSession(error)) {
            return;
        }

        elements.customerOrders.innerHTML =
            '<p class="empty-message">Unable to load your order history.</p>';

        showAccountError(
            elements.profileError,
            error.message
        );
    } finally {
        state.loadingOrders = false;

        elements.refreshOrders.disabled = false;
        elements.refreshOrders.textContent = "Refresh";
    }
}

function renderCustomerOrders(orders) {
    if (!Array.isArray(orders) || orders.length === 0) {
        elements.customerOrders.innerHTML = `
            <div class="empty-orders">
                <p>You haven't placed any orders yet.</p>
                <span>Your QuickBite orders will appear here.</span>
            </div>
        `;
        return;
    }

    elements.customerOrders.innerHTML = orders.map(order => {
        const vendorOrders = Array.isArray(order.vendor_orders)
            ? order.vendor_orders
            : [];

        return `
            <article class="customer-order-card">
                <div class="customer-order-header">
                    <div>
                        <span class="eyebrow">ORDER NUMBER</span>
                        <h4>${escapeHTML(order.order_number)}</h4>
                    </div>

                    <span class="order-payment-status ${getPaymentStatusClass(order.payment_status)}">
                        ${escapeHTML(order.payment_status)}
                    </span>
                </div>

                <div class="customer-order-meta">
                    <span>${formatDate(order.created_at)}</span>
                    <strong>${formatPrice(order.total_amount)}</strong>
                </div>

                <div class="customer-order-vendors">
                    ${vendorOrders.map(vendorOrder => `
                        <div class="customer-order-vendor">
                            <div class="customer-order-vendor-heading">
                                <strong>${escapeHTML(vendorOrder.vendor_name)}</strong>
                                <span class="order-status-label">
                                    ${escapeHTML(vendorOrder.status)}
                                </span>
                            </div>

                            <div class="customer-order-items">
                                ${(vendorOrder.items || []).map(item => `
                                    <div class="customer-order-item">
                                        <span>
                                            ${escapeHTML(item.item_name)}
                                            × ${Number(item.quantity)}
                                        </span>
                                        <span>${formatPrice(item.subtotal)}</span>
                                    </div>
                                `).join("")}
                            </div>
                        </div>
                    `).join("")}
                </div>

                <div class="customer-order-footer">
                    <span>
                        ${escapeHTML(formatPaymentMethod(order.payment_method))}
                    </span>
                    <span>
                        ${vendorOrders.length}
                        vendor${vendorOrders.length === 1 ? "" : "s"}
                    </span>
                </div>
            </article>
        `;
    }).join("");
}

function getPaymentStatusClass(status) {
    switch (status) {
        case "Paid":
            return "paid";

        case "Failed":
            return "failed";

        case "Pay at Pickup":
            return "pay-at-pickup";

        default:
            return "";
    }
}

function formatPaymentMethod(method) {
    const labels = {
        card: "Card",
        wallet: "Digital wallet",
        cash: "Cash at pickup"
    };

    return labels[method] || method || "Unknown payment method";
}

function formatDate(dateValue) {
    if (!dateValue) return "Date unavailable";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "Date unavailable";
    }

    return date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

// --------------------------------------------------
// CHECKOUT
// --------------------------------------------------

function bindCheckoutForm() {
    elements.checkoutForm =
        document.getElementById("checkoutForm");

    elements.checkoutItems =
        document.getElementById("checkoutItems");

    elements.checkoutTotal =
        document.getElementById("checkoutTotal");

    elements.checkoutError =
        document.getElementById("checkoutError");

    elements.placeOrderButton =
        document.getElementById("placeOrderButton");

    elements.simulationControl =
        document.getElementById("simulationControl");

    elements.simulationResult =
        document.getElementById("simulationResult");

    if (!elements.checkoutForm) return;

    elements.checkoutForm.addEventListener(
        "submit",
        submitOrder
    );

    document.querySelectorAll('input[name="payment_method"]').forEach(input => {
        input.addEventListener(
            "change",
            updatePaymentSimulationVisibility
        );
    });
}

function restoreCheckoutForm() {
    elements.checkoutContent.innerHTML = checkoutFormTemplate;
    bindCheckoutForm();
}

function populateCheckoutIdentity() {
    const nameInput = document.getElementById("studentName");
    const emailInput = document.getElementById("studentEmail");

    if (!nameInput || !emailInput) return;

    if (state.customer) {
        nameInput.value = state.customer.full_name;
        emailInput.value = state.customer.email;

        nameInput.readOnly = true;
        emailInput.readOnly = true;
    } else {
        nameInput.value = "";
        emailInput.value = "";

        nameInput.readOnly = false;
        emailInput.readOnly = false;
    }
}

function openCheckout() {
    if (!state.cart.length) {
        showToast("Add some items before checking out.");
        return;
    }

    if (!document.getElementById("checkoutForm")) {
        restoreCheckoutForm();
    }

    closeCart();
    renderCheckoutSummary();
    populateCheckoutIdentity();

    elements.checkoutError.hidden = true;
    elements.checkoutError.textContent = "";

    elements.checkoutModal.hidden = false;
    elements.checkoutModal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");

    updatePaymentSimulationVisibility();

    if (!state.customer) {
        document.getElementById("studentName").focus();
    } else {
        document.getElementById("pickupTime").focus();
    }
}

function closeCheckoutModal() {
    if (state.submittingOrder) return;

    elements.checkoutModal.hidden = true;
    elements.checkoutModal.setAttribute("aria-hidden", "true");

    if (elements.accountModal.hidden) {
        document.body.classList.remove("modal-open");
    }

    state.currentOrder = null;
}

function renderCheckoutSummary() {
    elements.checkoutItems.innerHTML = groupCartByVendor().map(group => `
        <div class="checkout-summary-vendor">
            ${escapeHTML(group.vendor_name)}
        </div>

        ${group.items.map(item => `
            <div class="checkout-summary-row">
                <span>
                    ${escapeHTML(item.name)} × ${item.quantity}
                </span>
                <strong>${formatPrice(item.price * item.quantity)}</strong>
            </div>
        `).join("")}
    `).join("");

    elements.checkoutTotal.textContent = formatPrice(getCartTotal());
}

function getSelectedPaymentMethod() {
    const selected = document.querySelector(
        'input[name="payment_method"]:checked'
    );

    return selected ? selected.value : null;
}

function updatePaymentSimulationVisibility() {
    const paymentMethod = getSelectedPaymentMethod();

    if (!elements.simulationControl) return;

    elements.simulationControl.hidden = paymentMethod === "cash";
}

function showCheckoutError(message) {
    elements.checkoutError.textContent = message;
    elements.checkoutError.hidden = false;
}

function setSubmitting(isSubmitting) {
    state.submittingOrder = isSubmitting;
    elements.placeOrderButton.disabled = isSubmitting;

    elements.placeOrderButton.textContent = isSubmitting
        ? "Processing order..."
        : "Place order";
}

async function submitOrder(event) {
    event.preventDefault();

    if (state.submittingOrder) return;

    if (!state.cart.length) {
        showCheckoutError("Your cart is empty.");
        return;
    }

    if (state.cart.length > 50) {
        showCheckoutError(
            "An order cannot contain more than 50 item entries."
        );
        return;
    }

    const formData = new FormData(elements.checkoutForm);
    const paymentMethod = getSelectedPaymentMethod();

    const payload = {
        student_name: state.customer
            ? state.customer.full_name
            : String(formData.get("student_name") || "").trim(),

        student_email: state.customer
            ? state.customer.email
            : String(formData.get("student_email") || "").trim(),

        pickup_time: String(
            formData.get("pickup_time") || "ASAP"
        ),

        payment_method: paymentMethod,

        items: state.cart.map(item => ({
            menu_item_id: Number(item.id),
            quantity: Number(item.quantity)
        }))
    };

    if (paymentMethod === "card" || paymentMethod === "wallet") {
        payload.simulation_result = elements.simulationResult.value;
    }

    elements.checkoutError.hidden = true;
    setSubmitting(true);

    try {
        const result = await fetchJSON(`${API_BASE}/orders`, {
            method: "POST",
            headers: getCustomerHeaders({
                "Content-Type": "application/json"
            }),
            body: JSON.stringify(payload)
        });

        state.currentOrder = {
            order: result.data,
            student_email: payload.student_email
        };

        state.cart = [];
        saveCart();
        renderCart();

        renderOrderResult(
            result.data,
            result.payment_successful,
            payload.student_email
        );
    } catch (error) {
        console.error("Checkout error:", error);

        if (handleExpiredSession(error)) {
            showCheckoutError(
                "Your session expired. Please sign in again before placing this order."
            );
        } else {
            showCheckoutError(error.message);
        }
    } finally {
        setSubmitting(false);
    }
}

// --------------------------------------------------
// ORDER RESULT AND PAYMENT RETRY
// --------------------------------------------------

function renderOrderResult(order, paymentSuccessful, studentEmail) {
    const isCash = order.payment_method === "cash";
    const isPaid = order.payment_status === "Paid";
    const isFailed = order.payment_status === "Failed";

    let title;
    let message;
    let icon;

    if (isCash) {
        title = "Order placed!";
        message =
            "Your order has been received. Please pay when you collect your food.";
        icon = "✓";
    } else if (isPaid && paymentSuccessful) {
        title = "Payment successful!";
        message =
            "Your payment was simulated successfully and your order has been placed.";
        icon = "✓";
    } else {
        title = "Payment unsuccessful";
        message =
            "Your order was created, but the simulated payment failed. You can retry the payment below.";
        icon = "!";
    }

    const vendorOrders = Array.isArray(order.vendor_orders)
        ? order.vendor_orders
        : [];

    elements.checkoutContent.innerHTML = `
        <div class="order-result ${isFailed ? "failed" : ""}">
            <div class="order-result-icon">${icon}</div>

            <h3>${title}</h3>
            <p>${escapeHTML(message)}</p>

            <div class="order-number-box">
                <span>Your order number</span>
                <strong>${escapeHTML(order.order_number)}</strong>
            </div>

            <div class="result-suborders">
                <h4>Vendor orders</h4>

                ${vendorOrders.map(vendorOrder => `
                    <div class="result-suborder">
                        <span>${escapeHTML(vendorOrder.vendor_name)}</span>
                        <span>
                            ${formatPrice(vendorOrder.total_amount)}
                            · ${escapeHTML(vendorOrder.status)}
                        </span>
                    </div>
                `).join("")}
            </div>

            <div class="result-suborders">
                <div class="result-suborder">
                    <span>Checkout total</span>
                    <strong>${formatPrice(order.total_amount)}</strong>
                </div>

                <div class="result-suborder">
                    <span>Payment method</span>
                    <strong>${escapeHTML(formatPaymentMethod(order.payment_method))}</strong>
                </div>

                <div class="result-suborder">
                    <span>Payment status</span>
                    <strong>${escapeHTML(order.payment_status)}</strong>
                </div>

                <div class="result-suborder">
                    <span>Customer email</span>
                    <strong>${escapeHTML(studentEmail)}</strong>
                </div>
            </div>

            <div class="result-actions">
                ${isFailed ? `
                    <button
                        class="checkout-button"
                        id="retryPaymentButton"
                        type="button"
                    >
                        Retry simulated payment
                    </button>
                ` : ""}

                <button
                    class="secondary-button"
                    id="closeResultButton"
                    type="button"
                >
                    Back to menu
                </button>
            </div>
        </div>
    `;

    const retryButton =
        document.getElementById("retryPaymentButton");

    if (retryButton) {
        retryButton.addEventListener("click", retryPayment);
    }

    document.getElementById("closeResultButton").addEventListener(
        "click",
        () => {
            elements.checkoutModal.hidden = true;
            elements.checkoutModal.setAttribute("aria-hidden", "true");
            document.body.classList.remove("modal-open");

            state.currentOrder = null;

            if (state.customer) {
                loadCustomerOrders();
            }

            window.location.hash = "menu";
        }
    );
}

async function retryPayment() {
    if (!state.currentOrder || state.submittingOrder) return;

    const order = state.currentOrder.order;

    const retryButton =
        document.getElementById("retryPaymentButton");

    if (!retryButton) return;

    const paymentMethod =
        order.payment_method === "wallet" ? "wallet" : "card";

    const simulationResult = window.confirm(
        "Run a successful simulated payment?\n\n" +
        "Choose OK for success or Cancel for another failed attempt."
    ) ? "success" : "failure";

    retryButton.disabled = true;
    retryButton.textContent = "Processing payment...";

    try {
        const result = await fetchJSON(
            `${API_BASE}/orders/${encodeURIComponent(order.id)}/payment`,
            {
                method: "POST",
                headers: getCustomerHeaders({
                    "Content-Type": "application/json"
                }),
                body: JSON.stringify({
                    payment_method: paymentMethod,
                    simulation_result: simulationResult
                })
            }
        );

        state.currentOrder.order = result.data;

        renderOrderResult(
            result.data,
            result.payment_successful,
            state.currentOrder.student_email
        );
    } catch (error) {
        console.error("Payment retry error:", error);

        if (handleExpiredSession(error)) {
            showToast("Your session expired. Please sign in again.");
        } else {
            showToast(error.message);
        }

        const currentRetryButton =
            document.getElementById("retryPaymentButton");

        if (currentRetryButton) {
            currentRetryButton.disabled = false;
            currentRetryButton.textContent =
                "Retry simulated payment";
        }
    }
}

// --------------------------------------------------
// TOASTS AND UTILITIES
// --------------------------------------------------

let toastTimeout;

function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("visible");

    clearTimeout(toastTimeout);

    toastTimeout = setTimeout(() => {
        elements.toast.classList.remove("visible");
    }, 2500);
}

function formatPrice(price) {
    return `EGP ${Number(price).toFixed(2)}`;
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

// --------------------------------------------------
// EVENT LISTENERS
// --------------------------------------------------

function initializeAccountEventListeners() {
    elements.accountToggle.addEventListener(
        "click",
        openAccountModal
    );

    elements.closeAccount.addEventListener(
        "click",
        closeAccountModal
    );

    elements.accountModal.addEventListener("click", event => {
        if (event.target === elements.accountModal) {
            closeAccountModal();
        }
    });

    elements.showLoginTab.addEventListener("click", () => {
        showAuthenticationView("login");
    });

    elements.showRegisterTab.addEventListener("click", () => {
        showAuthenticationView("register");
    });

    elements.switchToRegister.addEventListener("click", () => {
        showAuthenticationView("register");
    });

    elements.switchToLogin.addEventListener("click", () => {
        showAuthenticationView("login");
    });

    elements.loginForm.addEventListener(
        "submit",
        handleLogin
    );

    elements.registerForm.addEventListener(
        "submit",
        handleRegistration
    );

    elements.refreshOrders.addEventListener(
        "click",
        loadCustomerOrders
    );

    elements.logoutButton.addEventListener(
        "click",
        logoutCustomer
    );
}

function initializeEventListeners() {
    elements.searchInput.addEventListener("input", renderMenu);
    elements.categoryFilter.addEventListener("change", renderMenu);

    elements.vendorFilter.addEventListener("change", () => {
        const selectedId = elements.vendorFilter.value;

        state.selectedVendor = selectedId
            ? Number(selectedId)
            : null;

        const vendor = state.vendors.find(
            item => item.id === state.selectedVendor
        );

        elements.menuSubtitle.textContent = vendor
            ? `Explore the menu from ${vendor.name}.`
            : "Discover what's cooking around campus.";

        renderVendors();
        renderMenu();
    });

    document.getElementById("cartToggle").addEventListener(
        "click",
        openCart
    );

    document.getElementById("closeCart").addEventListener(
        "click",
        closeCart
    );

    elements.overlay.addEventListener("click", closeCart);

    elements.checkoutButton.addEventListener(
        "click",
        openCheckout
    );

    elements.closeCheckout.addEventListener(
        "click",
        closeCheckoutModal
    );

    elements.checkoutModal.addEventListener("click", event => {
        if (event.target === elements.checkoutModal) {
            closeCheckoutModal();
        }
    });

    document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;

        if (
            !elements.accountModal.hidden
        ) {
            closeAccountModal();
            return;
        }

        if (
            !elements.checkoutModal.hidden &&
            !state.submittingOrder
        ) {
            closeCheckoutModal();
        }
    });

    initializeAccountEventListeners();
    bindCheckoutForm();
}

// --------------------------------------------------
// START APPLICATION
// --------------------------------------------------

initializeEventListeners();
initializeApp();
initializeAccount();
