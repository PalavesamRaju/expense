const { pool } = require('../config/db');

exports.createGroup = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { name, description, memberEmails = [] } = req.body;
    if (!name) return res.status(400).json({ error: 'Group name required' });

    await conn.beginTransaction();

    const [r] = await conn.query(
      'INSERT INTO `groups` (name, description, created_by) VALUES (?, ?, ?)',
      [name, description || null, req.user.id]
    );
    const groupId = r.insertId;

    // Add creator as member
    await conn.query('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
      [groupId, req.user.id]);

    // Add other members by email
    for (const email of memberEmails) {
      const [users] = await conn.query('SELECT id FROM users WHERE email = ?', [email.trim()]);
      if (users.length && users[0].id !== req.user.id) {
        await conn.query('INSERT IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)',
          [groupId, users[0].id]);
      }
    }

    await conn.commit();

    const group = await _getGroup(groupId, req.user.id);
    req.io.to(`group_${groupId}`).emit('group_updated', group);
    res.status(201).json(group);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
};

exports.getMyGroups = async (req, res) => {
  try {
    const [groups] = await pool.query(`
      SELECT g.id, g.name, g.description, g.created_at,
             COUNT(DISTINCT gm2.user_id) AS member_count,
             COUNT(DISTINCT e.id) AS expense_count,
             COALESCE(SUM(e.amount), 0) AS total_amount
      FROM \`groups\` g
      JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = ?
      JOIN group_members gm2 ON gm2.group_id = g.id
      LEFT JOIN expenses e ON e.group_id = g.id
      GROUP BY g.id
      ORDER BY g.created_at DESC
    `, [req.user.id]);
    res.json(groups);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getGroup = async (req, res) => {
  try {
    const group = await _getGroup(req.params.id, req.user.id);
    if (!group) return res.status(404).json({ error: 'Group not found or access denied' });
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.addMember = async (req, res) => {
  try {
    const { email } = req.body;
    const [users] = await pool.query('SELECT id, name, email, avatar_color FROM users WHERE email = ?', [email]);
    if (!users.length) return res.status(404).json({ error: 'User not found' });

    await pool.query('INSERT IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)',
      [req.params.id, users[0].id]);

    req.io.to(`group_${req.params.id}`).emit('member_added', users[0]);
    res.json({ message: 'Member added', user: users[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// helper
async function _getGroup(groupId, userId) {
  const [[group]] = await pool.query(`
    SELECT g.* FROM \`groups\` g
    JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = ?
    WHERE g.id = ?
  `, [userId, groupId]);
  if (!group) return null;

  const [members] = await pool.query(`
    SELECT u.id, u.name, u.email, u.avatar_color
    FROM group_members gm JOIN users u ON u.id = gm.user_id
    WHERE gm.group_id = ?
  `, [groupId]);

  group.members = members;
  return group;
}
