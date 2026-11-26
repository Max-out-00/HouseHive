import pool from '../db/pool.js'

export const createProperty = async (req, res) => {
    const host_id = req.user.id; // from the verified token, not the request body
    const { title, description, price, location, bedrooms, bathrooms } = req.body;

    if (req.user.role !== 'host') {
        return res.status(403).json({ success: false, error: "Only hosts can create listings" });
    }

    if (!host_id || !title || !description || !price || !location || !bedrooms || !bathrooms) {
        return res.status(400).json({ success: false, error: "Some fields are missing" });
    }
    if (Number(price) <= 0 || Number(bedrooms) < 0 || Number(bathrooms) < 0) {
        return res.status(400).json({ success: false, error: "Price and room counts must be valid" });
    }

    try {

        const result = await pool.query(
            `INSERT INTO properties (host_id, title, description, price, location, bedrooms, bathrooms)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *`,
            [host_id, title, description, price, location, bedrooms, bathrooms]
        )

        return res.status(201).json({
            success: true,
            property: result.rows[0]
        })
    }
    catch {
        console.error("Failed to create property");
        res.status(500).json({
            success: false,
            error: "Server error"
        })
    }
}

//  GET all properties

export const getProperties = async (req, res) => {
    try {
        const { location, minPrice, maxPrice } = req.query;
        const conditions = [];
        const values = [];

        if (location) {
            values.push(`%${location}%`);
            conditions.push(`p.location ILIKE $${values.length}`);
        }
        if (minPrice) {
            values.push(minPrice);
            conditions.push(`p.price >= $${values.length}`);
        }
        if (maxPrice) {
            values.push(maxPrice);
            conditions.push(`p.price <= $${values.length}`);
        }

        const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
        const result = await pool.query(`
            SELECT p.*, COALESCE(
                json_agg(pi.image_url) FILTER (WHERE pi.id IS NOT NULL),
                '[]'::json
            ) AS images
            FROM properties p
            LEFT JOIN property_images pi ON pi.property_id = p.id
            ${where}
            GROUP BY p.id
            ORDER BY p.created_at DESC
        `, values);
        res.json({ success: true, properties: result.rows });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: "Server error" });
    }
};

// get property by ID

export const getPropertyById = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query(`
            SELECT p.*, COALESCE(
                json_agg(pi.image_url) FILTER (WHERE pi.id IS NOT NULL),
                '[]'::json
            ) AS images
            FROM properties p
            LEFT JOIN property_images pi ON pi.property_id = p.id
            WHERE p.id = $1
            GROUP BY p.id
        `, [id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, error: "Property not found" });
        }
        res.json({ success: true, property: result.rows[0] });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: "Server error" });
    }
}
export const uploadPropertyImages = async (req, res) => {
    const { id } = req.params;
    if (!req.files || req.files.length === 0) {
        return res.status(400).json({ success: false, error: "No files uploaded" });
    }
    try {
        const ownership = await pool.query(
            'SELECT id FROM properties WHERE id = $1 AND host_id = $2',
            [id, req.user.id]
        );
        if (ownership.rows.length === 0) {
            return res.status(403).json({ success: false, error: "Not authorized to upload images for this property" });
        }

        const insertedImages = [];
        for (const file of req.files) {
            const imageUrl = file.secure_url || file.path;

            const result = await pool.query(
                `INSERT INTO property_images (property_id, image_url)
                 VALUES ($1, $2)
                 RETURNING *`,
                [id, imageUrl]
            );
            insertedImages.push(result.rows[0]);
        }

        res.status(201).json({ success: true, images: insertedImages });
    } catch (error) {
        console.error('Upload error:', error.message);
        res.status(500).json({ success: false, error: "Server error" });
    }
};