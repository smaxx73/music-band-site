-- Migration 057 : notifications de prises regroupées
--
-- Dix fichiers envoyés d'affilée faisaient dix lignes dans la cloche. Une prise qui arrive
-- prolonge désormais la notification non lue du même auteur pour la même session (6 h au
-- plus depuis la dernière prise) : « Marc a ajouté 6 prises ». La notification garde la
-- liste des prises qu'elle annonce, d'où se tirent leur nombre et leurs morceaux.
--
-- NULL pour tout autre type, et pour une notification de prise antérieure : elle vaut
-- alors `recording_id` seul. Une notification de plusieurs prises n'a plus de
-- `recording_id` (la suppression d'une prise n'emporte pas l'annonce des autres) : elle
-- part avec la session. Voir notifyRecordings, src/lib/server/notifications.ts.

BEGIN;

ALTER TABLE notifications ADD COLUMN recording_ids INTEGER[];

COMMIT;
