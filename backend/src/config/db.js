const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host:     'localhost',
  port:     3306,
  user:     'root',
  password: 'Raju1211@',
  database: 'splitwise_db',
  waitForConnections: true,
  connectionLimit: 10,
});

const connectDB = async () => {
  const conn = await pool.getConnection();
  console.log('✅ MySQL connected');
  conn.release();
};

module.exports = { pool, connectDB };