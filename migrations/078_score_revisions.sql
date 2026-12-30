-- Versions d'une feuille de répétition : chaque enregistrement garde celle qu'il remplace, et dit sur
-- laquelle il s'appuie. Voir src/lib/server/score-documents.ts.
BEGIN;

ALTER TABLE score_documents ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;

CREATE TABLE score_document_revisions (
    document_id        INTEGER NOT NULL REFERENCES score_documents(id) ON DELETE CASCADE,
    revision           INTEGER NOT NULL,
    title              TEXT NOT NULL,
    manifest           JSONB NOT NULL,
    contents           JSONB NOT NULL,
    updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at         TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (document_id, revision)
);

COMMIT;
