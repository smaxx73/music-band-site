-- Migration 065 : photo d'une setlist
--
-- Le bandeau et l'affiche d'une setlist montrent une scène dessinée. Tout membre du groupe
-- peut désormais y poser une image : la salle, l'affiche du concert.
--
-- Même principe que session_photos : en base, elle suit la setlist dans pg_dump et part avec
-- elle (ON DELETE CASCADE, donc aussi à la suppression du groupe). Table à part pour que
-- `SELECT s.*` ne remonte jamais les octets. L'original n'est pas gardé, ni ses métadonnées.
-- Deux cadrages tirés de l'original : le bandeau est large, l'affiche est haute.

CREATE TABLE setlist_photos (
    setlist_id          INTEGER PRIMARY KEY REFERENCES setlists(id) ON DELETE CASCADE,
    image               BYTEA NOT NULL,         -- JPEG 1600 × 600 (bandeau)
    thumbnail           BYTEA NOT NULL,         -- JPEG 480 × 640 (affiche, fil)
    veil                SMALLINT NOT NULL DEFAULT 75 CHECK (veil BETWEEN 20 AND 95),
                                                -- opacité (%) du voile sombre sous le titre du bandeau
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
                                                -- sert aussi de version dans l'URL, pour le cache
    updated_by_user_id  INTEGER REFERENCES users(id) ON DELETE SET NULL
);
