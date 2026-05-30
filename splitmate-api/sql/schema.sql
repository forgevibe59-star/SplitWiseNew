-- =============================================================================
-- SplitMate — PostgreSQL schema (matches splitmate-api/app/models/entities.py)
-- =============================================================================
-- Run as a user that can create tables in your database, e.g.:
--   psql -h localhost -U splitmate -d splitmate -f sql/schema.sql
-- Or from psql:  \i sql/schema.sql
--
-- Requires: PostgreSQL 13+ (uses gen_random_uuid()).
-- =============================================================================

-- Clean slate (optional). Keep these commented for normal use.
-- Uncomment ONLY when you explicitly want to reset all data.
-- DROP TABLE IF EXISTS settlements CASCADE;
-- DROP TABLE IF EXISTS expenses CASCADE;
-- DROP TABLE IF EXISTS group_access_requests CASCADE;
-- DROP TABLE IF EXISTS recurring_templates CASCADE;
-- DROP TABLE IF EXISTS notifications CASCADE;
-- DROP TABLE IF EXISTS payer_score_events CASCADE;
-- DROP TABLE IF EXISTS payer_scores CASCADE;
-- DROP TABLE IF EXISTS group_members CASCADE;
-- DROP TABLE IF EXISTS groups CASCADE;
-- DROP TABLE IF EXISTS users CASCADE;

-- -----------------------------------------------------------------------------
-- users
-- -----------------------------------------------------------------------------
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(320) NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    full_name       VARCHAR(255) NOT NULL,
    upi_id          VARCHAR(128) NULL,
    role            VARCHAR(64) NOT NULL DEFAULT 'user',
    access_tier     INTEGER NOT NULL DEFAULT 1,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at   TIMESTAMPTZ NULL,
    suspended_at    TIMESTAMPTZ NULL,
    mfa_enabled     BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_secret      VARCHAR(128) NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_users_email ON users (email);

COMMENT ON TABLE users IS 'Registered accounts for SplitMate. Elevated console access uses access_tier (default 1).';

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
CREATE INDEX ix_groups_created_by_user_id_created_at ON groups (created_by_user_id, created_at DESC);

COMMENT ON TABLE groups IS 'Expense groups; members live in group_members.';

-- -----------------------------------------------------------------------------
-- group_members
-- -----------------------------------------------------------------------------
CREATE TABLE group_members (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id      UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    email         VARCHAR(320) NOT NULL,
    display_name  VARCHAR(255) NOT NULL DEFAULT '',
    access_level  VARCHAR(32) NOT NULL DEFAULT 'editor'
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
    incurred_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_at          TIMESTAMPTZ NULL,
    status          VARCHAR(32) NOT NULL DEFAULT 'pending',
    is_recurring    BOOLEAN NOT NULL DEFAULT FALSE,
    recurring_template_id UUID NULL,
    reminder_days   JSONB NOT NULL DEFAULT '[3,1,0]'::jsonb,
    currency        VARCHAR(8) NOT NULL DEFAULT '₹',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_expenses_group_id ON expenses (group_id);
CREATE INDEX ix_expenses_created_at ON expenses (created_at DESC);
CREATE INDEX ix_expenses_group_id_created_at_split_type ON expenses (group_id, created_at DESC, split_type);

COMMENT ON TABLE expenses IS 'Line-item expenses; splits JSON maps member email -> share amount.';

-- -----------------------------------------------------------------------------
-- settlements
-- -----------------------------------------------------------------------------
CREATE TABLE settlements (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    paid_by_email   VARCHAR(320) NOT NULL,
    paid_to_email   VARCHAR(320) NOT NULL,
    payee_upi_id    VARCHAR(128) NULL,
    amount          NUMERIC(14, 2) NOT NULL,
    currency        VARCHAR(8) NOT NULL DEFAULT '₹',
    note            VARCHAR(2000) NOT NULL DEFAULT '',
    due_at          TIMESTAMPTZ NULL,
    status          VARCHAR(32) NOT NULL DEFAULT 'confirmed',
    confirmation_state VARCHAR(32) NOT NULL DEFAULT 'confirmed',
    paid_at         TIMESTAMPTZ NULL,
    confirmed_by_email VARCHAR(320) NULL,
    confirmed_at    TIMESTAMPTZ NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_settlements_group_id ON settlements (group_id);
CREATE INDEX ix_settlements_created_at ON settlements (created_at DESC);
CREATE INDEX ix_settlements_group_id_created_at_status ON settlements (group_id, created_at DESC, status);

COMMENT ON TABLE settlements IS 'Recorded payments between members within a group.';

-- -----------------------------------------------------------------------------
-- group_access_requests
-- -----------------------------------------------------------------------------
CREATE TABLE group_access_requests (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    requester_email VARCHAR(320) NOT NULL,
    message         VARCHAR(500) NOT NULL DEFAULT '',
    status          VARCHAR(32) NOT NULL DEFAULT 'pending',
    reviewed_by_email VARCHAR(320) NULL,
    reviewed_at     TIMESTAMPTZ NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_group_access_requests_group_id ON group_access_requests (group_id);
CREATE INDEX ix_group_access_requests_requester_email ON group_access_requests (requester_email);

-- -----------------------------------------------------------------------------
-- recurring_templates
-- -----------------------------------------------------------------------------
CREATE TABLE recurring_templates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id        UUID NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
    title           VARCHAR(255) NOT NULL,
    amount          NUMERIC(14, 2) NOT NULL,
    currency        VARCHAR(8) NOT NULL DEFAULT '₹',
    split_type      VARCHAR(32) NOT NULL DEFAULT 'equal',
    splits          JSONB NOT NULL DEFAULT '{}'::jsonb,
    paid_by_email   VARCHAR(320) NOT NULL,
    frequency       VARCHAR(32) NOT NULL DEFAULT 'monthly',
    next_due_at     TIMESTAMPTZ NOT NULL,
    reminder_days   JSONB NOT NULL DEFAULT '[3,1,0]'::jsonb,
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_email VARCHAR(320) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_recurring_templates_group_id ON recurring_templates (group_id);
CREATE INDEX ix_recurring_templates_next_due_at ON recurring_templates (next_due_at);

-- -----------------------------------------------------------------------------
-- notifications
-- -----------------------------------------------------------------------------
CREATE TABLE notifications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_email      VARCHAR(320) NOT NULL,
    group_id        UUID NULL REFERENCES groups (id) ON DELETE CASCADE,
    type            VARCHAR(64) NOT NULL,
    title           VARCHAR(255) NOT NULL,
    body            VARCHAR(2000) NOT NULL,
    due_at          TIMESTAMPTZ NULL,
    dedupe_key      VARCHAR(255) NOT NULL UNIQUE,
    read_at         TIMESTAMPTZ NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_notifications_user_email ON notifications (user_email);
CREATE INDEX ix_notifications_created_at ON notifications (created_at DESC);

-- -----------------------------------------------------------------------------
-- payer_scores / payer_score_events
-- -----------------------------------------------------------------------------
CREATE TABLE payer_scores (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_email      VARCHAR(320) NOT NULL UNIQUE,
    score           INTEGER NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payer_score_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_email      VARCHAR(320) NOT NULL,
    settlement_id   UUID NOT NULL REFERENCES settlements (id) ON DELETE CASCADE,
    points          INTEGER NOT NULL,
    reason          VARCHAR(255) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_payer_score_events_user_email ON payer_score_events (user_email);

-- -----------------------------------------------------------------------------
-- admin_audit_logs
-- -----------------------------------------------------------------------------
CREATE TABLE admin_audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_email     VARCHAR(320) NOT NULL,
    action          VARCHAR(64) NOT NULL,
    target_type     VARCHAR(64) NOT NULL,
    target_id       VARCHAR(128) NOT NULL DEFAULT '',
    metadata_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_admin_audit_logs_admin_email ON admin_audit_logs (admin_email);
CREATE INDEX ix_admin_audit_logs_created_at ON admin_audit_logs (created_at DESC);

-- -----------------------------------------------------------------------------
-- refresh_tokens
-- -----------------------------------------------------------------------------
CREATE TABLE refresh_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash      VARCHAR(128) NOT NULL UNIQUE,
    expires_at      TIMESTAMPTZ NOT NULL,
    ip_address      VARCHAR(64) NULL,
    user_agent      VARCHAR(512) NULL,
    revoked_at      TIMESTAMPTZ NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_refresh_tokens_user_id ON refresh_tokens (user_id);

-- -----------------------------------------------------------------------------
-- login_events
-- -----------------------------------------------------------------------------
CREATE TABLE login_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NULL REFERENCES users (id) ON DELETE SET NULL,
    email           VARCHAR(320) NOT NULL,
    success         BOOLEAN NOT NULL DEFAULT TRUE,
    ip_address      VARCHAR(64) NULL,
    user_agent      VARCHAR(512) NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_login_events_email ON login_events (email);
CREATE INDEX ix_login_events_created_at ON login_events (created_at DESC);

-- -----------------------------------------------------------------------------
-- platform_settings
-- -----------------------------------------------------------------------------
CREATE TABLE platform_settings (
    key             VARCHAR(128) PRIMARY KEY,
    value           JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by_email VARCHAR(320) NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- Mobile feature delivery (DFM control plane)
-- -----------------------------------------------------------------------------
CREATE TABLE mobile_features (
    key                 VARCHAR(64) PRIMARY KEY,
    display_name        VARCHAR(255) NOT NULL,
    delivery_type       VARCHAR(32) NOT NULL DEFAULT 'config_only',
    play_module_name    VARCHAR(64) NULL,
    min_base_version    INTEGER NOT NULL DEFAULT 1,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE mobile_feature_flags (
    feature_key         VARCHAR(64) PRIMARY KEY REFERENCES mobile_features (key) ON DELETE CASCADE,
    enabled             BOOLEAN NOT NULL DEFAULT FALSE,
    config              JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE mobile_feature_rollouts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    feature_key         VARCHAR(64) NOT NULL REFERENCES mobile_features (key) ON DELETE CASCADE,
    priority            INTEGER NOT NULL DEFAULT 0,
    rule                JSONB NOT NULL DEFAULT '{}'::jsonb,
    enabled             BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_mobile_feature_rollouts_feature_key ON mobile_feature_rollouts (feature_key);

CREATE TABLE mobile_module_versions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    feature_key         VARCHAR(64) NOT NULL REFERENCES mobile_features (key) ON DELETE CASCADE,
    min_base_version    INTEGER NOT NULL,
    play_version_code   INTEGER NULL,
    release_notes       TEXT NULL,
    status              VARCHAR(32) NOT NULL DEFAULT 'draft',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_mobile_module_versions_feature_key ON mobile_module_versions (feature_key);

CREATE TABLE mobile_app_configs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key                 VARCHAR(128) NOT NULL UNIQUE,
    schema_version      INTEGER NOT NULL DEFAULT 1,
    payload             JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active           BOOLEAN NOT NULL DEFAULT FALSE,
    published_at        TIMESTAMPTZ NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_mobile_feature_access (
    user_id             UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    feature_key         VARCHAR(64) NOT NULL REFERENCES mobile_features (key) ON DELETE CASCADE,
    granted             BOOLEAN NOT NULL,
    reason              VARCHAR(512) NULL,
    expires_at          TIMESTAMPTZ NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, feature_key)
);

-- =============================================================================
-- Done
-- =============================================================================
