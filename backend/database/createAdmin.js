
"use strict";

const path = require("path");
require("dotenv").config({
    path: path.join(__dirname, "../../.env")
});

const bcrypt = require("bcryptjs");
const db = require("../config/database");
const migrateAdmins = require("./migrateAdmins");

try {
    migrateAdmins(db);

    const username = (
        process.env.QUICKBITE_ADMIN_USERNAME || ""
    ).trim();

    const password = process.env.QUICKBITE_ADMIN_PASSWORD || "";

    if (username.length < 3 || username.length > 80) {
        throw new Error("Admin username must be between 3 and 80 characters.");
    }

    if (password.length < 12 || password.length > 200) {
        throw new Error("Admin password must be between 12 and 200 characters.");
    }

    const existing = db.prepare(`
        SELECT id FROM admin_users WHERE username = ?
    `).get(username);

    if (existing) {
        throw new Error("An admin account with this username already exists.");
    }

    const passwordHash = bcrypt.hashSync(password, 12);

    const result = db.prepare(`
        INSERT INTO admin_users (username, password_hash)
        VALUES (?, ?)
    `).run(username, passwordHash);

    console.log("------------------------------------");
    console.log("QUICKBITE ADMIN ACCOUNT CREATED");
    console.log("------------------------------------");
    console.log(`Admin ID: ${result.lastInsertRowid}`);
    console.log(`Username: ${username}`);
    console.log("Password: securely stored as a bcrypt hash.");
    console.log("------------------------------------");
} catch (error) {
    console.error("Admin account creation failed:", error.message);
    process.exitCode = 1;
} finally {
    db.close();
}
