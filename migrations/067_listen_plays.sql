-- Migration 067 : nombre de lectures d'une prise
--
-- La ligne par membre, prise et jour (migration 054) disait qui avait écouté et quand, pas
-- combien de fois. `plays` compte chaque lecture du jour : c'est ce qui permettra de
-- repérer les prises peu écoutées avant un rangement. Ni l'heure ni la durée ne sont gardées.
--
-- Les lignes existantes prennent 1 : leur nombre réel n'a jamais été enregistré, c'est un
-- minimum.

ALTER TABLE recording_listens
    ADD COLUMN plays INTEGER NOT NULL DEFAULT 1 CHECK (plays > 0);
