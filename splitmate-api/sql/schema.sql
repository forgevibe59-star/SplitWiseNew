-- =============================================================================
-- SplitMate — PostgreSQL schema (matches splitmate-api/app/models/entities.py)
-- =============================================================================
-- Run as a user that can create tables in your database, e.g.:
--   psql -h localhost -U splitmate -d splitmate -f sql/schema.sql
-- Or from psql:  \i sql/schema.sql
--
-- Requires: PostgreSQL 13+ (uses gen_random_uuid()).
-- =============================================================================

-- Clean slate (optional). Comment out these lines if you only want CREATE on empty DB.
DROP TABLE IF EXISTS settlements CASCADE;
DROP TABLE IF EXISTS expenses CASCADE;
DROP TABLE IF EXISTS group_members CASCADE;
DROP TABLE IF EXISTS groups CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- -----------------------------------------------------------------------------
-- users
-- -----------------------------------------------------------------------------
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(320) NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    full_name       VARCHAR(255) NOT NULL,
    role            VARCHAR(64) NOT NULL DEFAULT 'user',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_users_email ON users (email);

COMMENT ON TABLE users IS 'Registered accounts for SplitMate (email/password auth).';

-- -----------------------------------------------------------------------------
-- groups
-- -----------------------------------------------------------------------------
CREATE TABLE groups (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(255) NOT NULL,
    description         VARCHAR(2000) NOT NULL DEFAULT '',
    category            VARCHAR(64) NOT NULL DEFAULT 'friends',
    currency            VARCHAR(8) NOT NULL DEFAULT '₹',
    created_by_user_id  UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_groups_created_by_user_id ON groups (created_by_user_id);
CREATE INDEX ix_groups_created_at ON groups (created_at DESC);

COMMENT ON TABLE groups IS 'Expense groups; members live in group_members.';

-- -----------------------------------------------------------------------------
-- group_members
-- -----------------------------------------------------------------------------
CREATE TABLE group_members (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id      UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    email         VARCHAR(320) NOT NULL,
    display_name  VARCHAR(255) NOT NULL DEFAULT ''
);

CREATE INDEX ix_group_members_group_id ON group_members (group_id);
CREATE INDEX ix_group_members_email ON group_members (email);

COMMENT ON TABLE group_members IS 'Member emails per group (may include users not yet registered).';

-- -----------------------------------------------------------------------------
-- expenses
-- -----------------------------------------------------------------------------
CREATE TABLE expenses (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    description     VARCHAR(2000) NOT NULL,
    amount          NUMERIC(14, 2) NOT NULL,
    paid_by_email   VARCHAR(320) NOT NULL,
    split_type      VARCHAR(32) NOT NULL DEFAULT 'equal',
    splits          JSONB NOT NULL DEFAULT '{}'::jsonb,
    expense_date    DATE NOT NULL,
    currency        VARCHAR(8) NOT NULL DEFAULT '₹',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_expenses_group_id ON expenses (group_id);
CREATE INDEX ix_expenses_created_at ON expenses (created_at DESC);

COMMENT ON TABLE expenses IS 'Line-item expenses; splits JSON maps member email -> share amount.';

-- -----------------------------------------------------------------------------
-- settlements
-- -----------------------------------------------------------------------------
CREATE TABLE settlements (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    paid_by_email   VARCHAR(320) NOT NULL,
    paid_to_email   VARCHAR(320) NOT NULL,
    amount          NUMERIC(14, 2) NOT NULL,
    currency        VARCHAR(8) NOT NULL DEFAULT '₹',
    note            VARCHAR(2000) NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_settlements_group_id ON settlements (group_id);
CREATE INDEX ix_settlements_created_at ON settlements (created_at DESC);

COMMENT ON TABLE settlements IS 'Recorded payments between members within a group.';

-- =============================================================================
-- Done
-- =============================================================================
