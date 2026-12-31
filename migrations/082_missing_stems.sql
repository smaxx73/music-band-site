-- Les pistes qui ne portent rien, faute de batteur, de bassiste ou de chant : l'écran ne les propose pas.
-- Une prise déjà séparée est mesurée au démarrage de l'application, sans refaire la séparation.
-- Voir src/lib/server/recording-stems.ts.
BEGIN;

ALTER TABLE recording_stems ADD COLUMN absent TEXT[];

COMMIT;
