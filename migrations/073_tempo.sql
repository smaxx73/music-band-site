-- Tempo d'un morceau et tempo mesuré d'une prise.
--
-- La fiche disait un tempo ou rien. Elle dit maintenant lequel des quatre cas vaut : rien de
-- défini (NULL), un tempo, plusieurs (combien), ou un tempo volontairement variable.
BEGIN;

ALTER TABLE songs
    ADD COLUMN tempo_kind  TEXT CHECK (tempo_kind IN ('fixed', 'multiple', 'variable')),
    ADD COLUMN tempo_count SMALLINT CHECK (tempo_count BETWEEN 2 AND 9);

UPDATE songs SET tempo_kind = 'fixed' WHERE tempo_bpm IS NOT NULL;

ALTER TABLE songs ADD CONSTRAINT songs_tempo CHECK (CASE tempo_kind
    WHEN 'fixed'    THEN tempo_bpm IS NOT NULL AND tempo_count IS NULL
    WHEN 'multiple' THEN tempo_count IS NOT NULL
    ELSE tempo_bpm IS NULL AND tempo_count IS NULL
END);

ALTER TABLE recordings ADD COLUMN tempo_analysis JSONB;

-- La mesure s'appuie sur le son et sur la fiche : l'un ou l'autre change, elle est à refaire.
CREATE FUNCTION invalidate_take_tempo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.song_id IS DISTINCT FROM OLD.song_id OR NEW.duration_s IS DISTINCT FROM OLD.duration_s
       OR NEW.file_hash IS DISTINCT FROM OLD.file_hash THEN
        NEW.tempo_analysis := NULL;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER take_tempo_changed BEFORE UPDATE OF song_id, duration_s, file_hash ON recordings
    FOR EACH ROW EXECUTE FUNCTION invalidate_take_tempo();

CREATE FUNCTION invalidate_song_tempo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE recordings SET tempo_analysis = NULL WHERE song_id = NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER song_tempo_changed AFTER UPDATE OF tempo_kind, tempo_bpm, tempo_count ON songs
    FOR EACH ROW WHEN ((NEW.tempo_kind, NEW.tempo_bpm, NEW.tempo_count)
                       IS DISTINCT FROM (OLD.tempo_kind, OLD.tempo_bpm, OLD.tempo_count))
    EXECUTE FUNCTION invalidate_song_tempo();

COMMIT;
