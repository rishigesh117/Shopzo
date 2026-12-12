import express from 'express';
import cors from 'cors';
import authRoutes from './routes/authRoutes';
import shopRoutes from './routes/shopRoutes';
import staffRoutes from './routes/staffRoutes';
import productRoutes from './routes/productRoutes';
import syncRoutes from './routes/syncRoutes';
import adminRoutes from './routes/adminRoutes';
import { useMemoryDb, lastDbError } from './db';

const app = express();

app.use(cors());
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/shops', shopRoutes);
app.use('/api/shops/:shopId/staff', staffRoutes);
app.use('/api/shops/:shopId/products', productRoutes);
app.use('/api/sync', syncRoutes);
app.use('/api/admin', adminRoutes);

// Healthcheck
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    message: 'SHOPZO Cloud Backend API operational',
    dbMode: useMemoryDb ? 'IN_MEMORY_FALLBACK' : 'POSTGRESQL',
    hasCustomDatabaseUrl: Boolean(process.env.DATABASE_URL),
    dbError: lastDbError,
  });
});

// Global 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

export default app;
