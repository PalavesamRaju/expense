require('dotenv').config();
const router = require('express').Router();
const auth = require('../middleware/auth');
const authCtrl    = require('../controllers/authController');
const groupCtrl   = require('../controllers/groupController');
const expenseCtrl = require('../controllers/expenseController');

// Auth
router.post('/auth/register', authCtrl.register);
router.post('/auth/login',    authCtrl.login);
router.get ('/auth/me',       auth, authCtrl.me);

// Groups
router.post('/groups',              auth, groupCtrl.createGroup);
router.get ('/groups',              auth, groupCtrl.getMyGroups);
router.get ('/groups/:id',          auth, groupCtrl.getGroup);
router.post('/groups/:id/members',  auth, groupCtrl.addMember);

// Expenses
router.post('/expenses',                     auth, expenseCtrl.addExpense);
router.get ('/expenses/group/:groupId',      auth, expenseCtrl.getGroupExpenses);
router.delete('/expenses/:id',               auth, expenseCtrl.deleteExpense);
router.get ('/expenses/group/:groupId/balances', auth, expenseCtrl.getBalances);

// Settlements
router.post('/settlements', auth, expenseCtrl.settle);

module.exports = router;
