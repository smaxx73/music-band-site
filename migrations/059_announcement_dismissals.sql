-- 059 — Annonces fermées par un membre.
-- Les annonces elles-mêmes sont dans le code (src/lib/server/announcements.ts) : elles
-- partent avec la fonctionnalité qu'elles annoncent, et leur condition est du code. Seule
-- la fermeture est en base, par compte : une annonce fermée sur le téléphone ne revient pas
-- sur l'ordinateur. Pas de clé étrangère sur `announcement_id`, qui désigne une entrée du code.

CREATE TABLE announcement_dismissals (
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    announcement_id TEXT NOT NULL,
    dismissed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, announcement_id)
);
