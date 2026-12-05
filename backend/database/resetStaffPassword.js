
const readline = require("readline");
const bcrypt = require("bcryptjs");
const db = require("../config/database");

const migrateStaffTokenVersion = require("./migrateStaffTokenVersion");
const staffService = require("../services/staffService");

function ask(question) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    return new Promise(resolve => {
        rl.question(question, answer => {
            rl.close();
            resolve(answer);
        });
    });
}

function askHidden(question) {
    return new Promise((resolve, reject) => {
        if (
            !process.stdin.isTTY ||
            typeof process.stdin.setRawMode !== "function"
        ) {
            reject(
                new Error(
                    "Hidden password input requires an interactive terminal."
                )
            );
            return;
        }

        const stdin = process.stdin;
        let password = "";
        let finished = false;

        function cleanup() {
            stdin.removeListener("data", handleInput);
            stdin.setRawMode(false);
            stdin.pause();
            process.stdout.write("\n");
        }

        function handleInput(data) {
            for (const character of data) {
                if (character === "\u0003") {
                    if (!finished) {
                        finished = true;
                        cleanup();
                        reject(new Error("Password input cancelled."));
                    }
                    return;
                }

                if (character === "\r" || character === "\n") {
                    if (!finished) {
                        finished = true;
                        cleanup();
                        resolve(password);
                    }
                    return;
                }

                if (
                    character === "\u0008" ||
                    character === "\u007f"
                ) {
                    password = password.slice(0, -1);
                    continue;
                }

                // Ignore other control characters.
                if (character >= " " && character !== "\u007f") {
                    password += character;
                }
            }
        }

        try {
            process.stdout.write(question);
            stdin.setEncoding("utf8");
            stdin.setRawMode(true);
            stdin.resume();
            stdin.on("data", handleInput);
        } catch (error) {
            cleanup();
            reject(error);
        }
    });
}

async function main() {
    // Ensure the database has the required column before resetting.
    migrateStaffTokenVersion(db);

    const username = (await ask("Staff username: ")).trim();

    if (!username || username.length > 80) {
        throw new Error("A valid staff username is required.");
    }

    const staff = db.prepare(`
        SELECT id, username, vendor_id
        FROM staff_users
        WHERE LOWER(username) = LOWER(?)
    `).get(username);

    if (!staff) {
        throw new Error("Staff account not found.");
    }

    const password = await askHidden("Enter the new password: ");
    const confirmation = await askHidden("Confirm the new password: ");

    if (password !== confirmation) {
        throw new Error("The passwords do not match.");
    }

    if (
        password.length < 12 ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        throw new Error(
            "Password must contain at least 12 characters and no more than 72 UTF-8 bytes."
        );
    }

    const passwordHash = bcrypt.hashSync(password, 12);

    const updatedStaff = staffService.resetPassword(
        staff.id,
        passwordHash
    );

    console.log("\nStaff password updated successfully.");
    console.log(`Username: ${updatedStaff.username}`);
    console.log(`Vendor ID: ${updatedStaff.vendor_id}`);
    console.log(`Token version: ${updatedStaff.token_version}`);
    console.log("All previously issued tokens for this account are invalid.");
}

main()
    .catch(error => {
        console.error("\nPassword reset failed:", error.message);
        process.exitCode = 1;
    })
    .finally(() => {
        db.close();
    });
