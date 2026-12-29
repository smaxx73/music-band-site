-- Pistes séparées d'une prise : voix, batterie, basse, autres instruments. À la demande d'un membre,
-- par scripts/music/separate.py. Les sons sont des fichiers ({id}.stem-….mp3), jamais en base ; la
-- ligne dit où en est la séparation. Voir src/lib/server/recording-stems.ts.
BEGIN;

CREATE TABLE recording_stems (
    recording_id         INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
    source_version       TEXT NOT NULL,          -- le son séparé (empreinte, recadrage, durée)
    state                TEXT NOT NULL DEFAULT 'queued'
                         CHECK (state IN ('queued', 'running', 'done', 'failed')),
    error                TEXT,                   -- ce qui se dit au membre
    requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at          TIMESTAMPTZ             -- sert aussi de version dans l'URL, pour le cache
);

COMMIT;
