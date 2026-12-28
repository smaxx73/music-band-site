-- Migration 072 : visuel d'un groupe
--
-- Ce qui représente le groupe en tête de sa page quand il n'a pas de photo : un pass de coulisses,
-- une caisse de tournée ou un t-shirt, qui portent son nom ou son logo. Choisi par l'admin du
-- groupe (src/lib/server/groups.ts, `setGroupEmblem`). La caisse d'office, y compris pour les
-- groupes existants : c'est celle qui se lit le mieux en petit.

ALTER TABLE groups
    ADD COLUMN emblem TEXT NOT NULL DEFAULT 'case' CHECK (emblem IN ('pass', 'case', 'tee'));
