-- ============================================================
--  Expense Splitter — Raw SQL Migration
--  Run once: mysql -u root -p < migration.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS splitwise_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE splitwise_db;

-- ─── USERS ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100)  NOT NULL,
  email         VARCHAR(255)  NOT NULL UNIQUE,
  password_hash VARCHAR(255)  NOT NULL,
  avatar_color  VARCHAR(7)    NOT NULL DEFAULT '#10b981',
  created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ─── GROUPS ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `groups` (
  id          INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100)  NOT NULL,
  description VARCHAR(255)  DEFAULT NULL,
  created_by  INT           NOT NULL,
  created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_groups_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

-- ─── GROUP MEMBERS ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS group_members (
  id        INT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  group_id  INT       NOT NULL,
  user_id   INT       NOT NULL,
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_group_user (group_id, user_id),
  CONSTRAINT fk_gm_group FOREIGN KEY (group_id) REFERENCES `groups`(id) ON DELETE CASCADE,
  CONSTRAINT fk_gm_user  FOREIGN KEY (user_id)  REFERENCES users(id)   ON DELETE CASCADE
);

-- ─── EXPENSES ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS expenses (
  id          INT             NOT NULL AUTO_INCREMENT PRIMARY KEY,
  group_id    INT             NOT NULL,
  paid_by     INT             NOT NULL,
  title       VARCHAR(200)    NOT NULL,
  amount      DECIMAL(10, 2)  NOT NULL CHECK (amount > 0),
  split_type  ENUM('equal','exact','percent') NOT NULL DEFAULT 'equal',
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_exp_group FOREIGN KEY (group_id) REFERENCES `groups`(id) ON DELETE CASCADE,
  CONSTRAINT fk_exp_payer FOREIGN KEY (paid_by)  REFERENCES users(id)   ON DELETE CASCADE
);

-- ─── EXPENSE SPLITS ──────────────────────────────────────────
-- Stores how much each member owes for a given expense
CREATE TABLE IF NOT EXISTS expense_splits (
  id          INT            NOT NULL AUTO_INCREMENT PRIMARY KEY,
  expense_id  INT            NOT NULL,
  user_id     INT            NOT NULL,
  owed_amount DECIMAL(10,2)  NOT NULL,
  UNIQUE KEY uq_split (expense_id, user_id),
  CONSTRAINT fk_split_expense FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
  CONSTRAINT fk_split_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE
);

-- ─── SETTLEMENTS ─────────────────────────────────────────────
-- Records when someone pays back another person
CREATE TABLE IF NOT EXISTS settlements (
  id          INT            NOT NULL AUTO_INCREMENT PRIMARY KEY,
  group_id    INT            NOT NULL,
  paid_by     INT            NOT NULL,   -- who paid
  paid_to     INT            NOT NULL,   -- who received
  amount      DECIMAL(10,2)  NOT NULL CHECK (amount > 0),
  note        VARCHAR(255)   DEFAULT NULL,
  created_at  TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_set_group   FOREIGN KEY (group_id) REFERENCES `groups`(id) ON DELETE CASCADE,
  CONSTRAINT fk_set_paidby  FOREIGN KEY (paid_by)  REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_set_paidto  FOREIGN KEY (paid_to)  REFERENCES users(id)    ON DELETE CASCADE
);

-- ─── INDEXES ─────────────────────────────────────────────────
CREATE INDEX idx_expenses_group     ON expenses(group_id);
CREATE INDEX idx_splits_expense     ON expense_splits(expense_id);
CREATE INDEX idx_settlements_group  ON settlements(group_id);
