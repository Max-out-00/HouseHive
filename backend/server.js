import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import userRoutes from './routes/userRoutes.js'
import propertyRoutes from './routes/propertyRoutes.js'
import bookingRoutes from './routes/bookingRoutes.js';

const app = express();
const allowedOrigins = [
    'https://house-hive-theta.vercel.app',
    'http://localhost:5173',
    'http://localhost:5174'
];
app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || process.env.CORS_ORIGIN?.split(',').includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Origin not allowed by CORS'));
        }
    }
}));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ success: true, status: 'ok' }));

app.use('/api/users', userRoutes)
app.use('/api/properties', propertyRoutes)

app.use('/api/bookings', bookingRoutes);

app.use((req, res) => res.status(404).json({ success: false, error: 'Route not found' }));

app.use((error, req, res, _next) => {
	console.error('Request error:', error.message);
	res.status(500).json({ success: false, error: error.message || 'Server error' });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));