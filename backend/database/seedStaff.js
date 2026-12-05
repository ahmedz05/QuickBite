
require("dotenv").config({
    path: require("path").join(__dirname, "../../.env")
});

const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const db = require("../config/database");

const staffAccounts = [
    {
        vendorName: "Burger Hub",
        username: "burgerhub.staff"
    },
    {
        vendorName: "Pizza Corner",
        username: "pizzacorner.staff"
    },
    {
        vendorName: "Campus Café",
        username: "campuscafe.staff"
    }
];

try {
    const existingStaffCount = db.prepare(`
        SELECT COUNT(*) AS count
        FROM staff_users
    `).get().count;

    if (existingStaffCount > 0) {
        throw new Error(
            "Staff accounts already exist. No accounts were created."
        );
    }

    const getVendor = db.prepare(`
        SELECT id
        FROM vendors
        WHERE name = ?
            AND is_active = 1
    `);

    const insertStaff = db.prepare(`
        INSERT INTO staff_users (
            vendor_id,
            username,
            password_hash,
            role
        )
        VALUES (?, ?, ?, 'manager')
    `);

    const accountsToCreate = staffAccounts.map(account => {
        const vendor = getVendor.get(account.vendorName);

        if (!vendor) {
            throw new Error(
                `Active vendor not found: ${account.vendorName}. Run the regular seed script first.`
            );
        }

        const password = crypto
            .randomBytes(18)
            .toString("base64url");

        return {
            ...account,
            vendorId: vendor.id,
            password,
            passwordHash: bcrypt.hashSync(password, 12)
        };
    });

    const seedTransaction = db.transaction(() => {
        for (const account of accountsToCreate) {
            insertStaff.run(
                account.vendorId,
                account.username,
                account.passwordHash
            );
        }
    });

    seedTransaction();

    console.log("\nQuickBite demo staff accounts created.");
    console.log("Save these credentials securely.\n");

    for (const account of accountsToCreate) {
        console.log("------------------------------------");
        console.log(`Vendor:    ${account.vendorName}`);
        console.log(`Username:  ${account.username}`);
        console.log(`Password:  ${account.password}`);
    }

    console.log("------------------------------------");
    console.log("\nPasswords are not stored in plaintext.");
    console.log("This output will not be available again after closing the terminal.");

} catch (error) {
    console.error("\nStaff account seeding failed:", error.message);
    process.exitCode = 1;
} finally {
    db.close();
}
