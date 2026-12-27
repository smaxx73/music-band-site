-- Migration 068 : code à 6 chiffres du mode admin
--
-- Le rôle d'admin global ne vaut plus d'office : il s'active par un code à usage unique
-- (TOTP), et s'éteint seul. Une ligne par admin qui a relié son application.
--
-- La clé doit se relire pour calculer les codes : elle est chiffrée par une clé dérivée
-- d'AUTH_SECRET, qui n'est pas en base. Une sauvegarde seule ne permet donc rien.

CREATE TABLE admin_second_factors (
    user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret_sealed   TEXT NOT NULL,
    last_step       INTEGER NOT NULL DEFAULT 0,   -- dernière période de 30 s acceptée :
                                                  -- un même code ne sert pas deux fois
    recovery_hashes TEXT[] NOT NULL DEFAULT '{}', -- codes de secours restants, par empreinte
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
