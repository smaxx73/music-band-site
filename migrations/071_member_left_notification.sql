-- Migration 071 : un membre a quitté le groupe
--
-- Qui part de lui-même (src/lib/server/groups.ts, `leaveGroup`) est annoncé aux admins du
-- groupe, et à eux seuls. Rien d'autre n'est gardé d'un départ que cette notification.

BEGIN;

ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
    CHECK (type IN ('recording', 'comment', 'mention', 'session', 'playlist', 'agenda', 'setlist', 'post', 'attendance', 'deletion_request', 'member_left'));

COMMIT;
