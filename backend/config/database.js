
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const databaseDirectory = path.join(__dirname, "../database");

// Use a temporary database when a test path is explicitly provided.
// Otherwise, preserve the normal QuickBite database location.
const databasePath = process.env.QUICKBITE_DB_PATH
    ? path.resolve(process.env.QUICKBITE_DB_PATH)
    : path.join(databaseDirectory, "quickbite.db");

// Ensure the selected database directory exists.
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);

// Database configuration
db.pragma("foreign_keys = ON");
db.pragma("journal_mode = WAL");

// Create the complete QuickBite database schema.
db.exec(`
    -- CAMPUS VENDORS
    CREATE TABLE IF NOT EXISTS vendors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        is_active INTEGER NOT NULL DEFAULT 1
            CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- VENDOR STAFF ACCOUNTS
    CREATE TABLE IF NOT EXISTS staff_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vendor_id INTEGER NOT NULL,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'staff'
            CHECK (role IN ('staff', 'manager')),

        token_version INTEGER NOT NULL DEFAULT 0
            CHECK (token_version >= 0),

        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (vendor_id) REFERENCES vendors(id)
    );

    -- FOOD MENU
    CREATE TABLE IF NOT EXISTS menu_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vendor_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        category TEXT NOT NULL,
        price REAL NOT NULL CHECK (price >= 0),
        image_url TEXT,
        is_available INTEGER NOT NULL DEFAULT 1
            CHECK (is_available IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (vendor_id) REFERENCES vendors(id)
    );

    -- PARENT CHECKOUT / STUDENT ORDER
    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL UNIQUE,
        student_name TEXT NOT NULL,
        student_email TEXT NOT NULL,
        total_amount REAL NOT NULL CHECK (total_amount >= 0),

        payment_method TEXT NOT NULL
            CHECK (payment_method IN ('card', 'wallet', 'cash')),

        payment_status TEXT NOT NULL DEFAULT 'Pending'
            CHECK (payment_status IN (
                'Pending',
                'Paid',
                'Failed',
                'Pay at Pickup'
            )),

        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- INDIVIDUAL VENDOR SUBORDERS
    CREATE TABLE IF NOT EXISTS vendor_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        vendor_id INTEGER NOT NULL,
        suborder_number TEXT NOT NULL UNIQUE,
        total_amount REAL NOT NULL CHECK (total_amount >= 0),

        pickup_time TEXT NOT NULL,

        status TEXT NOT NULL DEFAULT 'Pending'
            CHECK (status IN (
                'Pending',
                'Preparing',
                'Ready for Pickup',
                'Collected'
            )),

        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (vendor_id) REFERENCES vendors(id),

        UNIQUE (order_id, vendor_id)
    );

    -- ITEMS BELONG TO INDIVIDUAL VENDOR SUBORDERS
    CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vendor_order_id INTEGER NOT NULL,
        menu_item_id INTEGER NOT NULL,

        -- Preserve item details at the time of ordering.
        item_name TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit_price REAL NOT NULL CHECK (unit_price >= 0),
        subtotal REAL NOT NULL CHECK (subtotal >= 0),

        FOREIGN KEY (vendor_order_id)
            REFERENCES vendor_orders(id),

        FOREIGN KEY (menu_item_id)
            REFERENCES menu_items(id)
    );

    -- SIMULATED PAYMENT ATTEMPTS
    CREATE TABLE IF NOT EXISTS payment_attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,

        payment_reference TEXT NOT NULL UNIQUE,

        payment_method TEXT NOT NULL
            CHECK (payment_method IN ('card', 'wallet')),

        amount REAL NOT NULL CHECK (amount >= 0),

        status TEXT NOT NULL DEFAULT 'Pending'
            CHECK (status IN (
                'Pending',
                'Successful',
                'Failed'
            )),

        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT,

        FOREIGN KEY (order_id) REFERENCES orders(id)
    );

    -- PERFORMANCE INDEXES
    CREATE INDEX IF NOT EXISTS idx_menu_vendor
        ON menu_items(vendor_id);

    CREATE INDEX IF NOT EXISTS idx_vendor_orders_order
        ON vendor_orders(order_id);

    CREATE INDEX IF NOT EXISTS idx_vendor_orders_vendor_status
        ON vendor_orders(vendor_id, status);

    CREATE INDEX IF NOT EXISTS idx_order_items_suborder
        ON order_items(vendor_order_id);

    CREATE INDEX IF NOT EXISTS idx_orders_student_email
        ON orders(student_email);

    CREATE INDEX IF NOT EXISTS idx_payment_attempts_order
        ON payment_attempts(order_id);
`);

console.log("QuickBite database initialized successfully.");

module.exports = db;
