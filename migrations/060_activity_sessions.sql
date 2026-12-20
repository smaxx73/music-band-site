-- Une activité de groupe, au plus une extension audio. Aucun rapprochement par date.
BEGIN;
LOCK TABLE sessions, calendar_events IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM sessions s JOIN calendar_events e ON e.session_id = s.id
        WHERE (s.group_id, s.date, s.type, s.title, s.location, s.location_lat, s.location_lon, s.notes)
          IS DISTINCT FROM
              (e.group_id, e.date, e.type, e.title, e.location, e.location_lat, e.location_lon, e.notes)
    ) OR EXISTS (
        SELECT session_id FROM calendar_events WHERE session_id IS NOT NULL
        GROUP BY session_id HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Liens multiples ou champs divergents entre sessions et agenda : vérifier avant migration';
    END IF;
END $$;

INSERT INTO calendar_events
    (group_id, user_id, date, type, author, title, notes, location, location_lat, location_lon, session_id, created_at)
SELECT group_id, created_by_user_id, date, type, created_by, title, notes, location, location_lat, location_lon, id, created_at
FROM sessions s WHERE NOT EXISTS (SELECT FROM calendar_events e WHERE e.session_id = s.id);

ALTER TABLE sessions RENAME TO session_details;
ALTER TABLE session_details ADD COLUMN event_id INTEGER;
UPDATE session_details s SET event_id = e.id FROM calendar_events e WHERE e.session_id = s.id;
ALTER TABLE calendar_events DROP COLUMN session_id;
ALTER TABLE session_details
    ALTER COLUMN event_id SET NOT NULL,
    ADD UNIQUE (event_id),
    DROP COLUMN date, DROP COLUMN type, DROP COLUMN title, DROP COLUMN notes,
    DROP COLUMN location, DROP COLUMN location_lat, DROP COLUMN location_lon;

ALTER TABLE calendar_events ADD UNIQUE (id, group_id);
ALTER TABLE session_details ADD CONSTRAINT session_activity_fk
    FOREIGN KEY (event_id, group_id) REFERENCES calendar_events(id, group_id) ON DELETE RESTRICT;

CREATE VIEW sessions AS
SELECT d.id, d.group_id, e.date, e.type, e.title, e.location, e.location_lat, e.location_lon,
       e.notes, d.members, d.created_by, d.created_by_user_id, d.created_at, d.event_id,
       to_char(e.start_time, 'HH24:MI') AS start_time, e.duration_min
FROM session_details d JOIN calendar_events e ON e.id = d.event_id;

COMMIT;
