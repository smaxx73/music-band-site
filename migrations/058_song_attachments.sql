-- 058 — Fichiers joints à un morceau : partitions et grilles en PDF.
-- En base, comme la pochette et les originaux d'une feuille de répétition : ils suivent le
-- morceau dans pg_dump et partent avec lui. Le type est une colonne pour accueillir d'autres
-- formats plus tard (MusicXML) ; seul le PDF est accepté pour l'instant.

CREATE TABLE song_attachments (
    id                  SERIAL PRIMARY KEY,
    song_id             INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    file_name           TEXT NOT NULL,           -- nom tel que déposé, pour l'affichage et le téléchargement
    mime_type           TEXT NOT NULL CHECK (mime_type IN ('application/pdf')),
    size_bytes          INTEGER NOT NULL,
    content             BYTEA NOT NULL,
    uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_song_attachments_song ON song_attachments(song_id, created_at);
