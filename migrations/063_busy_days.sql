-- 063 — Pris ce jour-là dans un autre groupe.
-- Répondre « Présent » dans un groupe signale le membre « pris ce jour-là » dans ses autres
-- groupes. Le signal se déduit des réponses à la lecture ; seule sa levée par le membre
-- (« je suis disponible quand même ») est à retenir, sur la réponse qui le cause.

ALTER TABLE activity_participants ADD COLUMN blocks_day BOOLEAN NOT NULL DEFAULT true;
