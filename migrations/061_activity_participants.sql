-- Une seule ligne par compte et activité. Un nom libre reste indépendant d'un compte.
BEGIN;
LOCK TABLE session_details, event_attendance IN ACCESS EXCLUSIVE MODE;

CREATE TABLE activity_participants (
    id          SERIAL PRIMARY KEY,
    event_id    INTEGER NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
    response    TEXT CHECK (response IN ('present', 'maybe', 'absent')),
    note        TEXT,
    answered_at TIMESTAMPTZ,
    attended    BOOLEAN, -- NULL : non renseigné, y compris les anciennes listes futures
    name_snapshot TEXT,  -- nom de l'invité ou nom du membre lors de la saisie
    position    INTEGER,
    UNIQUE (event_id, user_id),
    CHECK (user_id IS NOT NULL OR (position IS NOT NULL AND response IS NULL)),
    CHECK ((response IS NULL) = (answered_at IS NULL)),
    CHECK (response IS NOT NULL OR note IS NULL),
    CHECK (position IS NOT NULL OR (response IS NOT NULL AND attended IS NULL)),
    CHECK ((position IS NULL) = (name_snapshot IS NULL)),
    CHECK (position > 0 AND btrim(name_snapshot) <> '')
);
CREATE INDEX idx_participant_history ON activity_participants (user_id, event_id) WHERE attended;

INSERT INTO activity_participants (event_id,user_id,response,note,answered_at)
SELECT event_id,user_id,response,note,answered_at FROM event_attendance;

-- Rapprochement strict dans le groupe. Un homonyme ou une seconde occurrence reste libre.
WITH roster AS (
    SELECT d.event_id, m.name, m.ord, e.date, candidate.uid,
           row_number() OVER (PARTITION BY d.event_id, candidate.uid ORDER BY m.ord) AS occurrence
    FROM session_details d JOIN calendar_events e ON e.id=d.event_id
    CROSS JOIN LATERAL unnest(d.members) WITH ORDINALITY AS m(name,ord)
    LEFT JOIN LATERAL (
        SELECT min(u.id) AS uid FROM user_groups ug JOIN users u ON u.id=ug.user_id
        WHERE ug.group_id=d.group_id AND lower(btrim(u.display_name))=lower(btrim(m.name))
        HAVING count(*)=1
    ) candidate ON true
)
INSERT INTO activity_participants (event_id,user_id,name_snapshot,position,attended)
SELECT event_id, CASE WHEN occurrence=1 THEN uid END, name, ord, CASE WHEN date<=CURRENT_DATE THEN true END
FROM roster
ON CONFLICT (event_id,user_id) DO UPDATE SET
    name_snapshot=excluded.name_snapshot, position=excluded.position, attended=excluded.attended;

DO $$
BEGIN
    IF EXISTS (
        SELECT event_id,user_id,response,note,answered_at FROM event_attendance
        EXCEPT SELECT event_id,user_id,response,note,answered_at FROM activity_participants
    ) OR EXISTS (
        SELECT 1 FROM session_details d WHERE coalesce(d.members,'{}') IS DISTINCT FROM
        ARRAY(SELECT p.name_snapshot FROM activity_participants p
              WHERE p.event_id=d.event_id AND p.position IS NOT NULL ORDER BY p.position)
    ) THEN RAISE EXCEPTION 'Historique des présences incomplet'; END IF;
END $$;

DROP VIEW sessions;
DROP TABLE event_attendance;
ALTER TABLE session_details DROP COLUMN members;

CREATE VIEW sessions AS
SELECT d.id, d.group_id, e.date, e.type, e.title, e.location, e.location_lat, e.location_lon,
       e.notes, coalesce(roster.members, '{}') AS members, d.created_by, d.created_by_user_id,
       d.created_at, d.event_id, to_char(e.start_time, 'HH24:MI') AS start_time, e.duration_min,
       coalesce(roster.participants, '[]'::jsonb) AS participants
FROM session_details d JOIN calendar_events e ON e.id = d.event_id
CROSS JOIN LATERAL (
    SELECT array_agg(coalesce(u.display_name,p.name_snapshot) ORDER BY p.position)
               FILTER (WHERE p.attended) AS members,
           jsonb_agg(jsonb_build_object('user_id',p.user_id,'name',coalesce(u.display_name,p.name_snapshot),
                     'attended',p.attended) ORDER BY p.position) AS participants
    FROM activity_participants p LEFT JOIN users u ON u.id=p.user_id
    WHERE p.event_id=d.event_id AND p.position IS NOT NULL
) roster;

COMMIT;
