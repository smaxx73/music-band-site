-- 062 — Photo du groupe.
-- Fond de la prochaine activité sur le tableau de bord, quand sa session n'a pas sa propre
-- photo. En base, comme le logo : elle suit le groupe dans pg_dump et part avec lui. Table à
-- part pour que `SELECT g.*` ne remonte jamais les octets. Contrairement au logo, elle n'est
-- pas publique : on y voit des gens, et seuls les membres du groupe la reçoivent.

CREATE TABLE group_photos (
    group_id    INTEGER PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
    image       BYTEA NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
