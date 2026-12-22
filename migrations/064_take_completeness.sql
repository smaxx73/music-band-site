BEGIN;
ALTER TABLE recordings
    ADD COLUMN completeness_auto TEXT CHECK (completeness_auto IN ('complete','partial','passage','unknown')),
    ADD COLUMN completeness_manual TEXT CHECK (completeness_manual IN ('complete','partial','passage','unknown')),
    ADD COLUMN coverage_pct SMALLINT CHECK (coverage_pct BETWEEN 0 AND 100);

-- Une correction humaine reste prioritaire lors des réanalyses.
CREATE FUNCTION invalidate_take_completeness() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.song_id IS DISTINCT FROM OLD.song_id OR NEW.duration_s IS DISTINCT FROM OLD.duration_s
       OR NEW.file_hash IS DISTINCT FROM OLD.file_hash THEN
        NEW.completeness_auto := NULL;
        NEW.coverage_pct := NULL;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER take_changed BEFORE UPDATE OF song_id, duration_s, file_hash ON recordings
    FOR EACH ROW EXECUTE FUNCTION invalidate_take_completeness();

CREATE FUNCTION invalidate_song_completeness() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE recordings SET completeness_auto=NULL, coverage_pct=NULL WHERE song_id=NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER song_duration_changed AFTER UPDATE OF reference_duration_s ON songs
    FOR EACH ROW WHEN (NEW.reference_duration_s IS DISTINCT FROM OLD.reference_duration_s)
    EXECUTE FUNCTION invalidate_song_completeness();
COMMIT;
