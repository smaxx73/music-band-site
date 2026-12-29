-- Grille d'une prise : ses mesures, ses accords et ses sections, calés sur le son.
--
-- L'analyse (scripts/music/harmony.py) propose, les membres corrigent : les deux ne partagent
-- jamais la même ligne, et une analyse terminée ne remplace jamais ce que quelqu'un a enregistré.
BEGIN;

-- Analyses demandées. Une à la fois pour les mêmes réglages.
CREATE TABLE recording_grid_runs (
    id                   SERIAL PRIMARY KEY,
    recording_id         INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
    source_version       TEXT NOT NULL,          -- le son analysé (empreinte, recadrage, durée)
    analysis_key         TEXT NOT NULL,          -- ce son, ces réglages, cette version du calcul
    params               JSONB NOT NULL,         -- { meter, bpm }
    state                TEXT NOT NULL DEFAULT 'queued'
                         CHECK (state IN ('queued', 'running', 'done', 'failed', 'cancelled')),
    proposal             JSONB,                  -- ce que rend harmony.py, tel quel
    error                TEXT,                   -- ce qui se dit au membre
    requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at          TIMESTAMPTZ,
    CONSTRAINT recording_grid_runs_done CHECK ((state = 'done') = (proposal IS NOT NULL))
);
CREATE UNIQUE INDEX recording_grid_runs_active ON recording_grid_runs (analysis_key, recording_id)
    WHERE state IN ('queued', 'running');
CREATE INDEX idx_recording_grid_runs ON recording_grid_runs (recording_id, id DESC);

-- La grille de travail, une par prise. `revision` monte à chaque enregistrement : c'est elle qui
-- empêche deux membres de s'écraser l'un l'autre.
CREATE TABLE recording_grids (
    recording_id       INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
    source_version     TEXT NOT NULL,
    revision           INTEGER NOT NULL DEFAULT 1,
    document           JSONB NOT NULL,           -- GridV1, src/lib/recording-grid.ts
    based_on_run_id    INTEGER REFERENCES recording_grid_runs(id) ON DELETE SET NULL,
    updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Les versions remplacées, pour revenir en arrière.
CREATE TABLE recording_grid_revisions (
    recording_id       INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
    revision           INTEGER NOT NULL,
    source_version     TEXT NOT NULL,
    document           JSONB NOT NULL,
    updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at         TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (recording_id, revision)
);

COMMIT;
