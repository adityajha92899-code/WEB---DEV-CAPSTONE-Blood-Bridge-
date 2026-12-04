ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

ALTER TABLE donors
  ADD COLUMN IF NOT EXISTS radius_km integer NOT NULL DEFAULT 25 CHECK (radius_km BETWEEN 1 AND 200);

ALTER TABLE hospitals
  ADD COLUMN IF NOT EXISTS document_name text,
  ADD COLUMN IF NOT EXISTS document_data text,
  ADD COLUMN IF NOT EXISTS signatory_name text NOT NULL DEFAULT 'Medical Officer';

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_retry_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_error text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS verification_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  purpose    text NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS verification_tokens_user_idx ON verification_tokens (user_id, purpose);

CREATE TABLE IF NOT EXISTS request_alerts (
  request_id uuid NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  donor_id   uuid NOT NULL REFERENCES donors(user_id) ON DELETE CASCADE,
  alerted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, donor_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL,
  target_type text NOT NULL,
  target_id   text NOT NULL,
  details     text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs (created_at DESC);
