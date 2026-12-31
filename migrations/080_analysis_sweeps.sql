-- Relectures de tout le catalogue lancées par un admin (accords, tempo, complétude) : où elles en sont.
-- En base, pour reprendre après un redémarrage du serveur. Voir src/lib/server/analysis-sweeps.ts.
BEGIN;

CREATE TABLE analysis_sweeps (
    kind                 TEXT PRIMARY KEY CHECK (kind IN ('chords', 'tempo', 'completeness')),
    state                TEXT NOT NULL DEFAULT 'running' CHECK (state IN ('running', 'paused', 'done')),
    pending              INTEGER[] NOT NULL,     -- ce qui reste, dans l'ordre : des prises (accords), sinon des morceaux
    total                INTEGER NOT NULL,
    failed               INTEGER NOT NULL DEFAULT 0,
    spent_s              DOUBLE PRECISION NOT NULL DEFAULT 0,
                                                 -- temps de calcul, attentes exclues : il donne le temps restant
    error                TEXT,                   -- pourquoi elle s'est mise en pause d'elle-même
    requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    started_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at          TIMESTAMPTZ
);

COMMIT;
