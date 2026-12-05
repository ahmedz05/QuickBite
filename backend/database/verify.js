const db = require("../config/database");

try {
    const tables = db.prepare(`
        SELECT name
        FROM sqlite_master
        WHERE type = 'table'
        ORDER BY name
    `).all();

    console.log("\nQuickBite database tables:");
    console.table(tables);

    const vendors = db.prepare(
        "SELECT COUNT(*) AS count FROM vendors"
    ).get();

    const menuItems = db.prepare(
        "SELECT COUNT(*) AS count FROM menu_items"
    ).get();

    console.log("Vendors:", vendors.count);
    console.log("Menu items:", menuItems.count);

} catch (error) {
    console.error("Database verification failed:", error);
    process.exitCode = 1;
} finally {
    db.close();
}