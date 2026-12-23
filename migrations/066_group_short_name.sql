-- Migration 066 : nom court d'un groupe
--
-- Facultatif, en plus du nom : il le remplace là où la place manque (barre du haut au
-- téléphone, barre latérale). NULL = pas de nom court, le nom complet est coupé au besoin.
-- Pas d'unicité : c'est un libellé, le nom complet reste ce qui distingue deux groupes.

ALTER TABLE groups
    ADD COLUMN short_name TEXT CHECK (char_length(short_name) BETWEEN 1 AND 16);
