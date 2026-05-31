const path = require('path');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const authRoutes = require('./routes/auth');
const accountRoutes = require('./routes/account');
const googleRoutes = require('./routes/google');

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());

app.set('trust proxy', 1);

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/auth', googleRoutes);     // mounts /google and /google/callback
app.use('/api/account', accountRoutes);

// Health
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// Static frontend
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

// Non-API fallback → index.html
app.get(/^\/(?!api).*/, (req, res, next) => {
  res.sendFile(path.join(publicDir, 'index.html'), (err) => {
    if (err) next();
  });
});

// Error handler
app.use((err, req, res, _next) => {
  console.error('[error]', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error.' });
});

module.exports = app;
