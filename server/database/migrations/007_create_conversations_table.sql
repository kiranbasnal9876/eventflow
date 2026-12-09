-- Migration: 007_create_conversations_table.sql
-- Description: Unified conversations table supporting 1-to-1 direct messages and admin-created group chats

CREATE TABLE IF NOT EXISTS conversations (
    id BIGSERIAL PRIMARY KEY,
    type VARCHAR(20) NOT NULL CHECK (type IN ('direct', 'group')),
    name VARCHAR(150),
    description TEXT,
    direct_key VARCHAR(100),
    created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_conversations_direct_key UNIQUE (direct_key),
    CONSTRAINT chk_group_name_required CHECK (
        (type = 'direct' AND direct_key IS NOT NULL)
        OR (type = 'group' AND name IS NOT NULL AND char_length(trim(name)) >= 2)
    )
);

CREATE INDEX IF NOT EXISTS idx_conversations_type ON conversations(type);
CREATE INDEX IF NOT EXISTS idx_conversations_updated_at ON conversations(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_created_by ON conversations(created_by);

