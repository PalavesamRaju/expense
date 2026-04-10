require('dotenv').config();
const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const cors       = require('cors');
const { connectDB } = require('./config/db');
const routes     = require('./routes');

const app    = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: process.env.FRONTEND_URL || 'http://localhost:3000', credentials: true }
});

// Middleware
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:3000', credentials: true }));
app.use(express.json());

// Attach io to every request
app.use((req, _res, next) => { req.io = io; next(); });

// Routes
app.use('/api', routes);

app.get('/', (_req, res) => res.json({ message: 'Splitwise API running ✅' }));

// Socket.io
io.on('connection', (socket) => {
  socket.on('join_group', (groupId) => socket.join(`group_${groupId}`));
  socket.on('leave_group', (groupId) => socket.leave(`group_${groupId}`));
  socket.on('disconnect', () => {});
});

const PORT = process.env.PORT || 5000;
connectDB().then(() => {
  server.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
}).catch((err) => {
  console.error('Failed to connect DB:', err.message);
  process.exit(1);
});
