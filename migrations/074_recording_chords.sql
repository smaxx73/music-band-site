-- Accords entendus dans une prise, par scripts/music/chords.py.
--
-- Une table à part : une centaine d'accords par prise, que les listes de prises (`SELECT r.*`)
-- n'ont pas à transporter. Pas de ligne = pas encore écoutée ; '[]' = rien à en dire.
BEGIN;

CREATE TABLE recording_chords (
    recording_id INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
    chords       JSONB NOT NULL              -- [[début en secondes, "Bm" | null], …], dans l'ordre
);

-- Le son change (recadrage défait) : la lecture est à refaire. Changer de morceau n'y touche pas.
CREATE FUNCTION forget_recording_chords() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM recording_chords WHERE recording_id = NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER take_chords_changed AFTER UPDATE OF duration_s, file_hash ON recordings
    FOR EACH ROW WHEN ((NEW.duration_s, NEW.file_hash) IS DISTINCT FROM (OLD.duration_s, OLD.file_hash))
    EXECUTE FUNCTION forget_recording_chords();

COMMIT;
