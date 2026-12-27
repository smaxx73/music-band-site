-- Migration 069 : adresse e-mail d'un compte
--
-- `users.email` ne porte qu'une adresse VÉRIFIÉE : saisie, elle attend dans `email_tokens` que
-- le lien reçu soit ouvert. Une faute de frappe n'est donc jamais une adresse de secours.
--
-- `email_tokens` : les liens envoyés, par empreinte, un seul en cours par compte et par usage.
-- 'verify' confirme une adresse, 'reset' servira au mot de passe oublié.

ALTER TABLE users ADD COLUMN email TEXT;
CREATE UNIQUE INDEX users_email ON users (lower(email));

CREATE TABLE email_tokens (
    token_hash  TEXT PRIMARY KEY,                -- SHA-256 hex du jeton, jamais le jeton
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose     TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
    email       TEXT NOT NULL,                   -- où le lien a été envoyé
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, purpose)                    -- un nouveau lien annule le précédent
);
