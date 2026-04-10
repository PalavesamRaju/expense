# ⚡ Splitwise — Real-Time Expense Splitting App

A simplified Splitwise clone built with React, Node.js/Express, MySQL, and Socket.io.

---

## 🗄️ Database Setup (MySQL)

```bash
# 1. Log in to MySQL
mysql -u root -p

# 2. Run the migration
source /path/to/splitwise/backend/migration.sql
```

### Tables Created
| Table | Purpose |
|-------|---------|
| `users` | Auth — name, email, bcrypt password |
| `groups` | Expense groups |
| `group_members` | Who belongs to which group |
| `expenses` | Each shared expense with payer |
| `expense_splits` | Per-user owed amounts |
| `settlements` | Payment records between members |

---

## ⚙️ Backend Setup

```bash
cd backend
npm install
cp .env.example .env
# Edit .env with your MySQL credentials
npm run dev        # runs on http://localhost:5000
```

### .env variables
```
PORT=5000
JWT_SECRET=your_long_secret_here
MYSQL_HOST=localhost
MYSQL_USER=root
MYSQL_PASSWORD=your_password
MYSQL_DATABASE=splitwise_db
FRONTEND_URL=http://localhost:3000
```

---

## 💻 Frontend Setup

```bash
cd frontend
npm install
npm start          # runs on http://localhost:3000
```

---

## 🔌 API Reference

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | ❌ | Register new user |
| POST | `/api/auth/login` | ❌ | Login, get JWT |
| GET | `/api/auth/me` | ✅ | Current user info |
| GET | `/api/groups` | ✅ | My groups |
| POST | `/api/groups` | ✅ | Create group |
| GET | `/api/groups/:id` | ✅ | Group + members |
| POST | `/api/groups/:id/members` | ✅ | Add member by email |
| POST | `/api/expenses` | ✅ | Add expense |
| GET | `/api/expenses/group/:id` | ✅ | Group expenses |
| DELETE | `/api/expenses/:id` | ✅ | Delete own expense |
| GET | `/api/expenses/group/:id/balances` | ✅ | Balances + debts |
| POST | `/api/settlements` | ✅ | Record settlement |

---

## 🏗️ Architecture Decisions

### Why MySQL only (not MongoDB too)?
The data is highly relational: users → groups → expenses → splits → settlements. A relational schema with foreign keys and JOINs is the natural fit. Raw SQL migration files are included as required.

### Split Calculation
Balances are computed purely in SQL using `SUM` aggregations on `expenses`, `expense_splits`, and `settlements`, then combined in Node to produce net balance per user.

### Debt Simplification
A greedy algorithm minimises the number of transactions needed to settle all debts. For example, if A owes B ₹100 and B owes C ₹100, instead of two transactions it suggests A pays C ₹100 directly.

### Real-time with Socket.io
When any expense or settlement is added, the server emits an event to the `group_{id}` room. All connected clients in that group refetch data automatically — no polling needed.

### JWT Auth
Tokens are signed with `jsonwebtoken`, stored in `localStorage` on the frontend, and verified by Express middleware on every protected route.

---

## 📁 Project Structure

```
splitwise/
├── backend/
│   ├── migration.sql          ← Raw SQL — run this first
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── index.js           ← Express + Socket.io server
│       ├── config/db.js       ← MySQL connection pool
│       ├── middleware/auth.js ← JWT guard
│       ├── routes/index.js    ← All routes
│       └── controllers/
│           ├── authController.js
│           ├── groupController.js
│           └── expenseController.js
└── frontend/
    ├── package.json
    └── src/
        ├── App.js
        ├── index.js
        ├── styles/global.css
        ├── utils/api.js
        ├── context/AuthContext.js
        ├── pages/
        │   ├── Auth.js          ← Login + Register
        │   ├── Dashboard.js     ← Groups list
        │   └── GroupDetail.js   ← Expenses + Balances
        └── components/
            ├── Navbar.js
            ├── CreateGroupModal.js
            ├── AddExpenseModal.js
            ├── AddMemberModal.js
            └── SettleModal.js
```

---

## ✅ Features

- JWT authentication (register / login / protected routes)
- Create groups, invite members by email
- Add expenses with **equal** or **exact** split
- Real-time updates via Socket.io (all group members see changes instantly)
- Balance calculation — who owes what
- Debt simplification algorithm — minimises number of settlements
- Record settlements / payments
- Delete own expenses
- Category icons auto-detected from expense title
