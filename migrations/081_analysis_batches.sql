-- Analyses lancées par un admin : une prise, un morceau, un groupe ou plusieurs, maintenant ou à une heure
-- choisie, avec une priorité ; ou par l'admin d'un groupe, sur ses prises. Remplace analysis_sweeps, qui ne savait que tout relire.
-- Voir src/lib/server/analyses.ts.
BEGIN;

CREATE TABLE analysis_batches (
    id                   SERIAL PRIMARY KEY,
    kind                 TEXT NOT NULL CHECK (kind IN ('chords', 'tempo', 'completeness', 'grid', 'stems')),
    group_id             INTEGER REFERENCES groups(id) ON DELETE CASCADE,
                                                 -- le groupe dont sont toutes ses prises, que son admin voit ;
                                                 -- NULL : plusieurs groupes
    label                TEXT NOT NULL,          -- ce qu'on a choisi, en clair : « Le Temps · Brume »
    scope                JSONB NOT NULL,         -- { level: 'groups' | 'songs' | 'takes', ids, limit? } : relu au
                                                 -- départ d'un lancement programmé
    redo                 BOOLEAN NOT NULL DEFAULT false,
                                                 -- refaire aussi ce qui est déjà fait
    priority             SMALLINT NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 2),
                                                 -- 0 basse, 1 normale, 2 haute
    state                TEXT NOT NULL DEFAULT 'running' CHECK (state IN ('scheduled', 'running', 'paused', 'done')),
                                                 -- 'running' : en cours, ou qui attend son tour
    run_at               TIMESTAMPTZ,            -- heure choisie ; NULL = tout de suite
    pending              INTEGER[] NOT NULL,     -- les prises qui restent, dans l'ordre
    total                INTEGER NOT NULL,
    failed               INTEGER NOT NULL DEFAULT 0,
    spent_s              DOUBLE PRECISION NOT NULL DEFAULT 0,
                                                 -- temps de calcul, pour dire le temps restant
    error                TEXT,                   -- pourquoi il s'est mis en pause de lui-même
    requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at          TIMESTAMPTZ,
    CONSTRAINT analysis_batches_schedule CHECK (state != 'scheduled' OR run_at IS NOT NULL)
);

-- Une relecture en cours ou en pause continue là où elle en était. Tempo et complétude comptaient en
-- morceaux : ils se comptent désormais en prises, comme le reste.
INSERT INTO analysis_batches (kind, label, scope, redo, state, pending, total, failed, spent_s, error, requested_by_user_id, created_at)
SELECT w.kind, 'Tous les groupes', '{"level": "takes", "ids": []}', true, w.state, left_over.ids,
       CASE WHEN w.kind = 'chords' THEN w.total ELSE cardinality(left_over.ids) END,
       CASE WHEN w.kind = 'chords' THEN w.failed ELSE 0 END,
       CASE WHEN w.kind = 'chords' THEN w.spent_s ELSE 0 END, w.error, w.requested_by_user_id, w.started_at
FROM analysis_sweeps w CROSS JOIN LATERAL (
    SELECT CASE WHEN w.kind = 'chords' THEN w.pending
                ELSE coalesce((SELECT array_agg(r.id ORDER BY r.song_id, r.id) FROM recordings r
                               WHERE r.song_id = ANY(w.pending) AND r.file_path IS DISTINCT FROM 'pending'), '{}') END AS ids
) left_over
WHERE w.state IN ('running', 'paused');

DROP TABLE analysis_sweeps;

COMMIT;
