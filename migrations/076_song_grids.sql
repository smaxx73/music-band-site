-- Grille de référence d'un morceau : la grille d'une prise, que quelqu'un a déclarée juste pour le
-- morceau. Une copie, en mesures et en temps (jamais en secondes : chaque prise a son tempo).
-- Corriger ou supprimer la prise ensuite n'y touche pas. Voir src/lib/song-grid.ts.
BEGIN;

CREATE TABLE song_grids (
    song_id              INTEGER PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
    document             JSONB NOT NULL,         -- SongGridV1
    recording_id         INTEGER REFERENCES recordings(id) ON DELETE SET NULL,
                                                 -- la prise d'où elle vient
    recording_revision   INTEGER NOT NULL,       -- et la version de sa grille
    validated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    validated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
