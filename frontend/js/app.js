
const API_BASE = "/api";
const CART_STORAGE_KEY = "quickbite-cart";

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

const state = {
    vendors: [],
    menu: [],
    selectedVendor: null,
    cart: loadSavedCart(),
    submittingOrder: false,
    currentOrder: null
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
    simulationResult: document.getElementById("simulationResult")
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

async function fetchJSON(url, options = {}) {
    const response = await fetch(url, options);

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("The server returned an invalid response.");
    }

    if (!response.ok || !result.success) {
        throw new Error(
            result.message || "Something went wrong. Please try again."
        );
    }

    return result;
}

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

    elements.checkoutError.hidden = true;
    elements.checkoutError.textContent = "";

    elements.checkoutModal.hidden = false;
    elements.checkoutModal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");

    updatePaymentSimulationVisibility();

    document.getElementById("studentName").focus();
}

function closeCheckoutModal() {
    if (state.submittingOrder) return;

    elements.checkoutModal.hidden = true;
    elements.checkoutModal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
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
        student_name: String(
            formData.get("student_name") || ""
        ).trim(),

        student_email: String(
            formData.get("student_email") || ""
        ).trim(),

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
            headers: {
                "Content-Type": "application/json"
            },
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
        showCheckoutError(error.message);
    } finally {
        setSubmitting(false);
    }
}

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
                    <strong>${escapeHTML(order.payment_method)}</strong>
                </div>

                <div class="result-suborder">
                    <span>Payment status</span>
                    <strong>${escapeHTML(order.payment_status)}</strong>
                </div>

                <div class="result-suborder">
                    <span>Student email</span>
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
                headers: {
                    "Content-Type": "application/json"
                },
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
        showToast(error.message);

        retryButton.disabled = false;
        retryButton.textContent = "Retry simulated payment";
    }
}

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
        if (
            event.key === "Escape" &&
            !elements.checkoutModal.hidden &&
            !state.submittingOrder
        ) {
            closeCheckoutModal();
        }
    });

    bindCheckoutForm();
}

initializeEventListeners();
initializeApp();
