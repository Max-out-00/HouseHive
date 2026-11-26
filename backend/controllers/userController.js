import pool from "../db/pool.js";
import hashPassword from "./encrpt.js";
import jwt from "jsonwebtoken";

export const registerUser = async (req, res) => {
    const { name, email, phone, password, role = "renter" } = req.body;

    if (!name || !email || !phone || !password) {
        return res.status(400).json({ success: false, error: "Name, email, phone, and password are required" });
    }
    if (String(password).length < 8) {
        return res.status(400).json({ success: false, error: "Password must be at least 8 characters" });
    }
    if (!["renter", "host"].includes(role)) {
        return res.status(400).json({ success: false, error: "Invalid role" });
    }

    try {
        const hashedPassword = await hashPassword(password);

        const result = await pool.query(
            `INSERT INTO users (name, email, password_hash, phone, role)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, name, email, phone, role, created_at`,
            [name.trim(), email.trim().toLowerCase(), hashedPassword, phone.trim(), role]
        );
        const user = result.rows[0];
        const token = jwt.sign(
            { id: user.id, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );
        return res.status(201).json({ success: true, token, user });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({ success: false, error: "An account with this email already exists" });
        }
        console.error(error);
        return res.status(500).json({ success: false, error: "Server error" });
    }
}
