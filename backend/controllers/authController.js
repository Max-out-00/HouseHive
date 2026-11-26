import pool from '../db/pool.js';
import jwt from 'jsonwebtoken';
import bycrypt from 'bcrypt';

export const loginUser = async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ success: false, error: "Email and password are required" });
    }
    try {
        const result = await pool.query(
            `SELECT id, name, email, password_hash, role FROM users WHERE lower(email) = lower($1)`,
            [email.trim()]
        );
        if (result.rows.length === 0) {
            return res.status(401).json({ success: false, error: "Invalid email or password" });
        }

        const user = result.rows[0];
        const matchPassword = await bycrypt.compare(password, user.password_hash);
        if (!matchPassword) {
            return res.status(401).json({ success: false, error: "Invalid email or password" });
        }

        const token = jwt.sign(
            { id: user.id, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );
        return res.json({
            success: true,
            token,
            user: { id: user.id, name: user.name, email: user.email, role: user.role }
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ success: false, error: "Server error" });
    }
};