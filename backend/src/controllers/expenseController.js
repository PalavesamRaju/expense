const { pool } = require('../config/db');

exports.addExpense = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { group_id, title, amount, split_type = 'equal', splits = [] } = req.body;
    if (!group_id || !title || !amount) return res.status(400).json({ error: 'Missing fields' });

    // Verify membership
    const [[member]] = await conn.query(
      'SELECT 1 FROM group_members WHERE group_id=? AND user_id=?',
      [group_id, req.user.id]
    );
    if (!member) return res.status(403).json({ error: 'Not a group member' });

    await conn.beginTransaction();

    const [r] = await conn.query(
      'INSERT INTO expenses (group_id, paid_by, title, amount, split_type) VALUES (?,?,?,?,?)',
      [group_id, req.user.id, title, amount, split_type]
    );
    const expenseId = r.insertId;

    // Get members for equal split
    const [members] = await conn.query(
      'SELECT user_id FROM group_members WHERE group_id = ?', [group_id]
    );

    if (split_type === 'equal') {
      const share = (parseFloat(amount) / members.length).toFixed(2);
      for (const m of members) {
        await conn.query(
          'INSERT INTO expense_splits (expense_id, user_id, owed_amount) VALUES (?,?,?)',
          [expenseId, m.user_id, share]
        );
      }
    } else {
      // exact or percent - client sends splits array [{user_id, amount}]
      for (const s of splits) {
        const owed = split_type === 'percent'
          ? ((s.value / 100) * parseFloat(amount)).toFixed(2)
          : parseFloat(s.value).toFixed(2);
        await conn.query(
          'INSERT INTO expense_splits (expense_id, user_id, owed_amount) VALUES (?,?,?)',
          [expenseId, s.user_id, owed]
        );
      }
    }

    await conn.commit();
    const expense = await _getExpense(expenseId);
    req.io.to(`group_${group_id}`).emit('expense_added', expense);
    res.status(201).json(expense);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
};

exports.getGroupExpenses = async (req, res) => {
  try {
    const { groupId } = req.params;
    const [expenses] = await pool.query(`
      SELECT e.*, u.name AS paid_by_name, u.avatar_color AS paid_by_color
      FROM expenses e JOIN users u ON u.id = e.paid_by
      WHERE e.group_id = ?
      ORDER BY e.created_at DESC
    `, [groupId]);

    for (const exp of expenses) {
      const [splits] = await pool.query(`
        SELECT es.owed_amount, u.id, u.name, u.avatar_color
        FROM expense_splits es JOIN users u ON u.id = es.user_id
        WHERE es.expense_id = ?
      `, [exp.id]);
      exp.splits = splits;
    }
    res.json(expenses);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.deleteExpense = async (req, res) => {
  try {
    const [[exp]] = await pool.query('SELECT * FROM expenses WHERE id=?', [req.params.id]);
    if (!exp) return res.status(404).json({ error: 'Not found' });
    if (exp.paid_by !== req.user.id) return res.status(403).json({ error: 'Not authorized' });

    await pool.query('DELETE FROM expenses WHERE id=?', [req.params.id]);
    req.io.to(`group_${exp.group_id}`).emit('expense_deleted', { id: req.params.id, group_id: exp.group_id });
    res.json({ message: 'Deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ─── BALANCES ────────────────────────────────────────────────
exports.getBalances = async (req, res) => {
  try {
    const { groupId } = req.params;

    // What each user is owed (paid for expenses)
    const [paid] = await pool.query(`
      SELECT paid_by AS user_id, SUM(amount) AS total_paid
      FROM expenses WHERE group_id=? GROUP BY paid_by
    `, [groupId]);

    // What each user owes (their splits)
    const [owes] = await pool.query(`
      SELECT es.user_id, SUM(es.owed_amount) AS total_owed
      FROM expense_splits es
      JOIN expenses e ON e.id = es.expense_id
      WHERE e.group_id=? GROUP BY es.user_id
    `, [groupId]);

    // Settlements
    const [settled] = await pool.query(`
      SELECT paid_by, paid_to, SUM(amount) AS total
      FROM settlements WHERE group_id=? GROUP BY paid_by, paid_to
    `, [groupId]);

    // Get members
    const [members] = await pool.query(`
      SELECT u.id, u.name, u.avatar_color
      FROM group_members gm JOIN users u ON u.id=gm.user_id WHERE gm.group_id=?
    `, [groupId]);

    // Build net balance map
    const balanceMap = {};
    for (const m of members) balanceMap[m.id] = { ...m, net: 0 };
    for (const p of paid) if (balanceMap[p.user_id]) balanceMap[p.user_id].net += parseFloat(p.total_paid);
    for (const o of owes) if (balanceMap[o.user_id]) balanceMap[o.user_id].net -= parseFloat(o.total_owed);
    for (const s of settled) {
      if (balanceMap[s.paid_by]) balanceMap[s.paid_by].net += parseFloat(s.total);
      if (balanceMap[s.paid_to]) balanceMap[s.paid_to].net -= parseFloat(s.total);
    }

    // Simplify debts
    const debts = _simplifyDebts(Object.values(balanceMap));
    res.json({ balances: Object.values(balanceMap), debts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.settle = async (req, res) => {
  try {
    const { group_id, paid_to, amount, note } = req.body;
    await pool.query(
      'INSERT INTO settlements (group_id, paid_by, paid_to, amount, note) VALUES (?,?,?,?,?)',
      [group_id, req.user.id, paid_to, amount, note || null]
    );
    req.io.to(`group_${group_id}`).emit('settlement_added', { group_id });
    res.json({ message: 'Settlement recorded' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Greedy debt simplification algorithm
function _simplifyDebts(balances) {
  const debts = [];
  const creditors = balances.filter(b => b.net > 0.01).sort((a, b) => b.net - a.net);
  const debtors   = balances.filter(b => b.net < -0.01).sort((a, b) => a.net - b.net);

  let i = 0, j = 0;
  const c = creditors.map(x => ({ ...x, net: +x.net.toFixed(2) }));
  const d = debtors.map(x => ({ ...x, net: +x.net.toFixed(2) }));

  while (i < c.length && j < d.length) {
    const amount = Math.min(c[i].net, -d[j].net);
    if (amount > 0.01) {
      debts.push({ from: d[j], to: c[i], amount: +amount.toFixed(2) });
    }
    c[i].net -= amount;
    d[j].net += amount;
    if (Math.abs(c[i].net) < 0.01) i++;
    if (Math.abs(d[j].net) < 0.01) j++;
  }
  return debts;
}

async function _getExpense(id) {
  const [[exp]] = await pool.query(`
    SELECT e.*, u.name AS paid_by_name, u.avatar_color AS paid_by_color
    FROM expenses e JOIN users u ON u.id = e.paid_by WHERE e.id=?
  `, [id]);
  if (!exp) return null;
  const [splits] = await pool.query(`
    SELECT es.owed_amount, u.id, u.name, u.avatar_color
    FROM expense_splits es JOIN users u ON u.id=es.user_id WHERE es.expense_id=?
  `, [id]);
  exp.splits = splits;
  return exp;
}
