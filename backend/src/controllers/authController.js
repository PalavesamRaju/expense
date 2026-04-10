const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

const COLORS = ['#10b981','#3b82f6','#f59e0b','#ef4444','#8b5cf6','#ec4899','#14b8a6'];

const sign = (user) =>
  jwt.sign({ id: user.id, name: user.name, email: user.email },
    process.env.JWT_SECRET || 'splitwise_secret_key_123',
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
    
exports.register = async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: 'All fields required' });

    const [exists] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (exists.length) return res.status(409).json({ error: 'Email already registered' });

    const hash = await bcrypt.hash(password, 10);
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];

    const [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, avatar_color) VALUES (?, ?, ?, ?)',
      [name, email, hash, color]
    );

    const user = { id: result.insertId, name, email, avatar_color: color };
    res.status(201).json({ token: sign(user), user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    if (!rows.length) return res.status(401).json({ error: 'Invalid credentials' });

    const user = rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const payload = { id: user.id, name: user.name, email: user.email, avatar_color: user.avatar_color };
    res.json({ token: sign(payload), user: payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.me = async (req, res) => {
  const [rows] = await pool.query(
    'SELECT id, name, email, avatar_color, created_at FROM users WHERE id = ?',
    [req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'User not found' });
  res.json(rows[0]);
};
