-- Session rows now store SHA-256(token); rows written before that held the raw cookie
-- value and can never match again, so remove them (affected users sign in once more).
DELETE FROM "sessions";
--> statement-breakpoint
-- OAuth provider tokens are only needed during the sign-in callback and are no longer kept.
UPDATE "accounts"
SET "access_token" = NULL,
    "refresh_token" = NULL,
    "id_token" = NULL,
    "expires_at" = NULL,
    "token_type" = NULL,
    "session_state" = NULL;
