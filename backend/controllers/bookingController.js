import pool from '../db/pool.js'

export const createBooking = async (req, res) => {
    const renter_id = req.user.id; // from the verified token
    const { property_id, start_date, end_date } = req.body;

    if (!property_id || !start_date || !end_date) {
        return res.status(400).json({ success: false, error: "Missing required fields" });
    }
    if (end_date <= start_date) {
        return res.status(400).json({ success: false, error: "End date must be after start date" });
    }
    
    try {
        const property = await pool.query(
            'SELECT host_id FROM properties WHERE id = $1',
            [property_id]
        );
        if (property.rows.length === 0) {
            return res.status(404).json({ success: false, error: "Property not found" });
        }
        if (property.rows[0].host_id === renter_id) {
            return res.status(400).json({ success: false, error: "Hosts cannot book their own property" });
        }

        const overlapCheck = await pool.query(
            `SELECT id FROM bookings
             WHERE property_id = $1
             AND status != 'cancelled'
             AND (start_date, end_date) OVERLAPS ($2::date, $3::date)`,
            [property_id, start_date, end_date]
        );

        if (overlapCheck.rows.length > 0) {
            return res.status(409).json({ success: false, error: "Property already booked for these dates" });
        }

        const result = await pool.query(
            `INSERT INTO bookings (property_id, renter_id, start_date, end_date)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [property_id, renter_id, start_date, end_date]
        );

        res.status(201).json({ success: true, booking: result.rows[0] });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: "Server error" });
    }
};

export const getBookingsByRenter = async (req, res) => {
    const { renterId } = req.params;
    if (Number(renterId) !== req.user.id) {
        return res.status(403).json({ success: false, error: "Not authorized to view these bookings" });
    }

    try {
        const result = await pool.query(
            `SELECT b.*, p.title, p.location
             FROM bookings b
             JOIN properties p ON b.property_id = p.id
             WHERE b.renter_id = $1
             ORDER BY b.start_date DESC`,
            [renterId]
        );

        res.json({ success: true, bookings: result.rows });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: "Server error" });
    }
};

export const getBookingsByProperty = async (req, res) => {
    const { propertyId } = req.params;

    try {
        const ownership = await pool.query(
            'SELECT id FROM properties WHERE id = $1 AND host_id = $2',
            [propertyId, req.user.id]
        );
        if (ownership.rows.length === 0) {
            return res.status(403).json({ success: false, error: "Not authorized to view these bookings" });
        }
        const result = await pool.query(
            `SELECT b.*, u.name AS renter_name, u.email AS renter_email
             FROM bookings b
             JOIN users u ON u.id = b.renter_id
             WHERE b.property_id = $1
             ORDER BY b.start_date`,
            [propertyId]
        );

        res.json({ success: true, bookings: result.rows });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: "Server error" });
    }
};

export const updateBookingStatus = async (req, res) => {
    const { id } = req.params;
    const { status } = req.body; // 'confirmed' or 'cancelled'
    const hostId = req.user.id;

    if (!['confirmed', 'cancelled'].includes(status)) {
        return res.status(400).json({ success: false, error: "Invalid status" });
    }

    try {
        // Confirm this booking's property actually belongs to the requesting host
        const check = await pool.query(
            `SELECT b.id FROM bookings b
             JOIN properties p ON b.property_id = p.id
             WHERE b.id = $1 AND p.host_id = $2`,
            [id, hostId]
        );

        if (check.rows.length === 0) {
            return res.status(403).json({ success: false, error: "Not authorized to update this booking" });
        }

        if (status === 'confirmed') {
            const conflict = await pool.query(
                `SELECT b.id FROM bookings b
                 JOIN properties p ON p.id = b.property_id
                 JOIN bookings target ON target.id = $1
                 WHERE p.host_id = $2
                   AND b.id != $1
                   AND b.status = 'confirmed'
                   AND b.property_id = target.property_id
                   AND (b.start_date, b.end_date) OVERLAPS (target.start_date, target.end_date)`,
                [id, hostId]
            );
            if (conflict.rows.length > 0) {
                return res.status(409).json({ success: false, error: "These dates conflict with another confirmed booking" });
            }
        }

        const result = await pool.query(
            `UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *`,
            [status, id]
        );

        res.json({ success: true, booking: result.rows[0] });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: "Server error" });
    }
};

export const getBookingsForHost = async (req, res) => {
    const hostId = req.user.id;

    try {
        const result = await pool.query(
            `SELECT b.*, p.title, p.location
             FROM bookings b
             JOIN properties p ON b.property_id = p.id
             WHERE p.host_id = $1
             ORDER BY b.created_at DESC`,
            [hostId]
        );

        res.json({ success: true, bookings: result.rows });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: "Server error" });
    }
};