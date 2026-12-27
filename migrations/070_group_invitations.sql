-- Migration 070 : invitations par e-mail à rejoindre un groupe
--
-- Une ligne par adresse invitée dans un groupe, le temps qu'elle réponde. Acceptée, annulée ou
-- expirée depuis une semaine, elle est effacée : l'adresse d'une personne qui n'a pas de compte
-- n'a pas à rester. Le lien n'est gardé que par empreinte, comme dans `email_tokens`.

CREATE TABLE group_invitations (
    id                 SERIAL PRIMARY KEY,
    group_id           INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    email              TEXT NOT NULL,
    role               TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
                                                 -- 'admin' : invité par un superadmin seulement
    token_hash         TEXT NOT NULL UNIQUE,     -- SHA-256 hex du jeton, jamais le jeton
    invited_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                                 -- l'invitation ne vaut que s'il peut encore inviter
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at         TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX group_invitations_address ON group_invitations (group_id, lower(email));
