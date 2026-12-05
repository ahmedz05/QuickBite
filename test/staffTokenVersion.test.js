
const {
    after,
    before,
    test
} = require("node:test");

const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");

// Create an isolated temporary database.
const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "quickbite-staff-token-tests-")
);

process.env.QUICKBITE_DB_PATH = path.join(
    temporaryDirectory,
    "quickbite-staff-test.db"
);

process.env.JWT_SECRET =
    "quickbite-staff-token-tests-only-secret-123456789";

const db = require("../backend/config/database");

const migrateStaffTokenVersion = require(
    "../backend/database/migrateStaffTokenVersion"
);

migrateStaffTokenVersion(db);

const app = require("../backend/app");
const staffService = require("../backend/services/staffService");

let server;
let baseUrl;

let vendorOneId;
let vendorTwoId;

let staffOneId;
let staffTwoId;

const ORIGINAL_PASSWORD = "TestStaffPass123!";
const NEW_PASSWORD = "NewStaffPassword456!";

async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${baseUrl}${endpoint}`, {
        ...options,
        headers: {
            ...(options.body
                ? { "Content-Type": "application/json" }
                : {}),
            ...options.headers
        }
    });

    const data = await response.json();

    return {
        status: response.status,
        body: data
    };
}

async function loginStaff(username, password) {
    return apiRequest("/api/staff/login", {
        method: "POST",
        body: JSON.stringify({
            username,
            password
        })
    });
}

function createLegacyDatabase() {
    const legacyPath = path.join(
        temporaryDirectory,
        "legacy-staff-test.db"
    );

    const legacyDb = new Database(legacyPath);

    legacyDb.exec(`
        CREATE TABLE vendors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL
        );

        CREATE TABLE staff_users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            vendor_id INTEGER NOT NULL,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'staff',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        INSERT INTO vendors (name)
        VALUES ('Legacy Test Vendor');

        INSERT INTO staff_users (
            vendor_id,
            username,
            password_hash,
            role
        )
        VALUES (
            1,
            'legacy.staff',
            'legacy-hash',
            'staff'
        );
    `);

    return legacyDb;
}

before(async () => {
    server = app.listen(0);

    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });

    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;

    const insertVendor = db.prepare(`
        INSERT INTO vendors (name, description)
        VALUES (?, ?)
    `);

    vendorOneId = Number(
        insertVendor.run(
            "Token Test Vendor One",
            "First token test vendor."
        ).lastInsertRowid
    );

    vendorTwoId = Number(
        insertVendor.run(
            "Token Test Vendor Two",
            "Second token test vendor."
        ).lastInsertRowid
    );

    const passwordHash = bcrypt.hashSync(
        ORIGINAL_PASSWORD,
        4
    );

    const insertStaff = db.prepare(`
        INSERT INTO staff_users (
            vendor_id,
            username,
            password_hash,
            role
        )
        VALUES (?, ?, ?, ?)
    `);

    staffOneId = Number(
        insertStaff.run(
            vendorOneId,
            "token_test_staff_one",
            passwordHash,
            "manager"
        ).lastInsertRowid
    );

    staffTwoId = Number(
        insertStaff.run(
            vendorTwoId,
            "token_test_staff_two",
            passwordHash,
            "staff"
        ).lastInsertRowid
    );
});

after(async () => {
    if (server) {
        server.closeAllConnections();

        await new Promise(resolve => {
            server.close(resolve);
        });
    }

    if (db.open) {
        db.close();
    }

    fs.rmSync(temporaryDirectory, {
        recursive: true,
        force: true
    });
});

test("staff token migration upgrades legacy databases safely and idempotently", () => {
    const legacyDb = createLegacyDatabase();

    try {
        const beforeMigration = legacyDb.prepare(
            "PRAGMA table_info(staff_users)"
        ).all();

        assert.equal(
            beforeMigration.some(
                column => column.name === "token_version"
            ),
            false
        );

        migrateStaffTokenVersion(legacyDb);

        const afterMigration = legacyDb.prepare(
            "PRAGMA table_info(staff_users)"
        ).all();

        assert.equal(
            afterMigration.some(
                column => column.name === "token_version"
            ),
            true
        );

        const legacyStaff = legacyDb.prepare(`
            SELECT id, username, token_version
            FROM staff_users
            WHERE username = ?
        `).get("legacy.staff");

        assert.equal(legacyStaff.username, "legacy.staff");
        assert.equal(legacyStaff.token_version, 0);

        // Running the migration again must not fail or alter the version.
        migrateStaffTokenVersion(legacyDb);

        const staffAfterSecondMigration = legacyDb.prepare(`
            SELECT token_version
            FROM staff_users
            WHERE id = ?
        `).get(legacyStaff.id);

        assert.equal(staffAfterSecondMigration.token_version, 0);
    } finally {
        legacyDb.close();
    }
});

test("password reset invalidates only that staff account's previous tokens", async () => {
    // Both staff accounts log in normally.
    const firstLogin = await loginStaff(
        "token_test_staff_one",
        ORIGINAL_PASSWORD
    );

    const secondLogin = await loginStaff(
        "token_test_staff_two",
        ORIGINAL_PASSWORD
    );

    assert.equal(firstLogin.status, 200);
    assert.equal(secondLogin.status, 200);

    const oldFirstToken = firstLogin.body.data.token;
    const secondStaffToken = secondLogin.body.data.token;

    assert.ok(oldFirstToken);
    assert.ok(secondStaffToken);

    // Both tokens should initially work.
    const firstBeforeReset = await apiRequest(
        "/api/staff/orders",
        {
            headers: {
                Authorization: `Bearer ${oldFirstToken}`
            }
        }
    );

    const secondBeforeReset = await apiRequest(
        "/api/staff/orders",
        {
            headers: {
                Authorization: `Bearer ${secondStaffToken}`
            }
        }
    );

    assert.equal(firstBeforeReset.status, 200);
    assert.equal(secondBeforeReset.status, 200);

    // Perform the same password update used by the CLI utility.
    const newPasswordHash = bcrypt.hashSync(
        NEW_PASSWORD,
        4
    );

    const updatedStaff = staffService.resetPassword(
        staffOneId,
        newPasswordHash
    );

    assert.equal(updatedStaff.id, staffOneId);
    assert.equal(updatedStaff.token_version, 1);

    // The old token for staff one must now be rejected.
    const oldTokenResponse = await apiRequest(
        "/api/staff/orders",
        {
            headers: {
                Authorization: `Bearer ${oldFirstToken}`
            }
        }
    );

    assert.equal(oldTokenResponse.status, 401);

    // Staff two's token must remain valid.
    const unaffectedStaffResponse = await apiRequest(
        "/api/staff/orders",
        {
            headers: {
                Authorization: `Bearer ${secondStaffToken}`
            }
        }
    );

    assert.equal(unaffectedStaffResponse.status, 200);

    // The old password must no longer work for staff one.
    const oldPasswordLogin = await loginStaff(
        "token_test_staff_one",
        ORIGINAL_PASSWORD
    );

    assert.equal(oldPasswordLogin.status, 401);

    // The new password must work.
    const newPasswordLogin = await loginStaff(
        "token_test_staff_one",
        NEW_PASSWORD
    );

    assert.equal(newPasswordLogin.status, 200);

    const newToken = newPasswordLogin.body.data.token;

    assert.ok(newToken);

    // The newly issued token must work.
    const newTokenResponse = await apiRequest(
        "/api/staff/orders",
        {
            headers: {
                Authorization: `Bearer ${newToken}`
            }
        }
    );

    assert.equal(newTokenResponse.status, 200);

    // Confirm the second staff account's version was not changed.
    const secondStaffRecord = db.prepare(`
        SELECT token_version
        FROM staff_users
        WHERE id = ?
    `).get(staffTwoId);

    assert.equal(secondStaffRecord.token_version, 0);
});
