
const db = require("../config/database");

const vendors = [
    {
        name: "Burger Hub",
        description: "Fresh burgers, sandwiches and sides."
    },
    {
        name: "Pizza Corner",
        description: "Freshly baked pizzas and Italian favorites."
    },
    {
        name: "Campus Café",
        description: "Coffee, snacks and quick bites."
    }
];

const menus = {
    "Burger Hub": [
        ["Classic Beef Burger", "Juicy beef burger with fresh vegetables.", "Burgers", 120],
        ["Chicken Burger", "Crispy chicken with special sauce.", "Burgers", 100],
        ["Cheese Fries", "Golden fries topped with melted cheese.", "Sides", 65],
        ["Chicken Nuggets", "Crispy chicken nuggets.", "Sides", 80]
    ],
    "Pizza Corner": [
        ["Margherita Pizza", "Tomato sauce, mozzarella and basil.", "Pizza", 130],
        ["Chicken Pizza", "Chicken, mozzarella and special sauce.", "Pizza", 160],
        ["Pepperoni Pizza", "Classic pepperoni and mozzarella.", "Pizza", 175],
        ["Garlic Bread", "Toasted bread with garlic butter.", "Sides", 55]
    ],
    "Campus Café": [
        ["Iced Latte", "Espresso with chilled milk.", "Drinks", 75],
        ["Cappuccino", "Espresso with steamed milk foam.", "Drinks", 65],
        ["Chocolate Muffin", "Freshly baked chocolate muffin.", "Snacks", 45],
        ["Club Sandwich", "Chicken, cheese and fresh vegetables.", "Sandwiches", 95]
    ]
};

const seedDatabase = db.transaction(() => {
    const insertVendor = db.prepare(`
        INSERT OR IGNORE INTO vendors (name, description)
        VALUES (?, ?)
    `);

    const getVendor = db.prepare(`
        SELECT id FROM vendors WHERE name = ?
    `);

    const insertMenuItem = db.prepare(`
        INSERT INTO menu_items
            (vendor_id, name, description, category, price)
        SELECT ?, ?, ?, ?, ?
        WHERE NOT EXISTS (
            SELECT 1 FROM menu_items
            WHERE vendor_id = ? AND name = ?
        )
    `);

    for (const vendor of vendors) {
        insertVendor.run(vendor.name, vendor.description);

        const savedVendor = getVendor.get(vendor.name);

        for (const item of menus[vendor.name]) {
            insertMenuItem.run(
                savedVendor.id,
                item[0],
                item[1],
                item[2],
                item[3],
                savedVendor.id,
                item[0]
            );
        }
    }
});

try {
    seedDatabase();

    const vendorCount = db.prepare(
        "SELECT COUNT(*) AS count FROM vendors"
    ).get();

    const itemCount = db.prepare(
        "SELECT COUNT(*) AS count FROM menu_items"
    ).get();

    console.log("QuickBite sample data inserted successfully!");
    console.log(`Vendors: ${vendorCount.count}`);
    console.log(`Menu items: ${itemCount.count}`);
} catch (error) {
    console.error("Database seeding failed:", error);
    process.exitCode = 1;
} finally {
    db.close();
}
