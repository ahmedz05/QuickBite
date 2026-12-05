
const db = require("../config/database");

try {
    const orders = db.prepare(`
        SELECT
            id,
            order_number,
            total_amount,
            payment_method,
            payment_status,
            created_at
        FROM orders
        ORDER BY id DESC
        LIMIT 10
    `).all();

    console.log("\nRecent QuickBite orders:");
    console.table(orders);

    const count = db.prepare(
        "SELECT COUNT(*) AS count FROM orders"
    ).get();

    console.log("\nTotal orders:", count.count);

} catch (error) {
    console.error("Failed to inspect orders:", error.message);
    process.exitCode = 1;
} finally {
    db.close();
}
