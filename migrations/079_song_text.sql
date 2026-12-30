-- Un seul texte par morceau : les paroles et les accords de la fiche passent dans la feuille de
-- répétition, la fiche garde ses notes de jeu (`songs.music_notes`). Rien ne se perd :
--   - sans feuille, le texte de la fiche en devient une ;
--   - avec une feuille, elle reste telle quelle, et le texte de la fiche rejoint ses versions
--     précédentes sous le numéro 0, à relire et à rétablir au besoin ;
--   - des notes, ne partent que les lignes déjà mot pour mot dans la feuille.
-- `songs.lyrics` n'est plus lue ni écrite. Elle garde son contenu le temps de vérifier la reprise ;
-- une migration suivante la supprimera.
BEGIN;

-- Une ligne d'accords : au moins deux, et pas moins de la moitié des mots.
CREATE FUNCTION pg_temp.is_chords(line TEXT) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
    SELECT count(*) FILTER (WHERE chord) >= 2 AND count(*) FILTER (WHERE chord) * 2 >= count(*)
    FROM (
        SELECT word ~ '^(Do|R[eé]|Mi|Fa|Sol|La|Si|[A-G])(#|b|♯|♭)?(maj|min|dim|aug|sus|add|m|M|[0-9])*(/[A-Za-zé#♯♭]+)*$' AS chord
        FROM regexp_split_to_table(line, '[\s|:(),?–—→-]+') word WHERE word <> ''
    ) words
$$;

CREATE FUNCTION pg_temp.tidy(source TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
    SELECT NULLIF(btrim(replace(source, E'\r\n', E'\n'), E' \t\n'), '')
$$;

CREATE FUNCTION pg_temp.sheet_text(contents JSONB) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
    SELECT replace(string_agg(value, E'\n'), E'\r\n', E'\n') FROM jsonb_each_text(contents)
$$;

CREATE TEMP TABLE fiches ON COMMIT DROP AS
SELECT s.id AS song_id, s.title, pg_temp.tidy(s.lyrics) AS lyrics, pg_temp.tidy(s.music_notes) AS notes,
       EXISTS (SELECT 1 FROM regexp_split_to_table(s.music_notes, '\r?\n') line WHERE pg_temp.is_chords(line)) AS has_chords,
       d.id AS document_id
FROM songs s LEFT JOIN score_documents d ON d.song_id = s.id
WHERE pg_temp.tidy(s.lyrics) IS NOT NULL OR pg_temp.tidy(s.music_notes) IS NOT NULL;

INSERT INTO score_document_revisions (document_id, revision, title, manifest, contents, updated_by_user_id, updated_at)
SELECT f.document_id, 0, left(f.title, 200),
       CASE WHEN f.lyrics IS NULL THEN '[]'::jsonb ELSE '[{"id": 1, "type": "chordpro", "label": "Paroles"}]'::jsonb END
       || CASE WHEN f.notes IS NULL THEN '[]'::jsonb ELSE '[{"id": 2, "type": "chordpro", "label": "Accords / infos musicales"}]'::jsonb END,
       jsonb_strip_nulls(jsonb_build_object('1', f.lyrics, '2', f.notes)), NULL, now()
FROM fiches f JOIN score_documents d ON d.id = f.document_id
WHERE position(coalesce(f.lyrics, '') IN pg_temp.sheet_text(d.contents)) = 0
   OR (f.has_chords AND position(f.notes IN pg_temp.sheet_text(d.contents)) = 0);

INSERT INTO score_documents (song_id, title, manifest, contents)
SELECT song_id, left(title, 200),
       CASE WHEN lyrics IS NULL THEN '[]'::jsonb ELSE '[{"id": 1, "type": "chordpro", "label": "Paroles"}]'::jsonb END
       || CASE WHEN has_chords THEN '[{"id": 2, "type": "chordpro", "label": "Accords"}]'::jsonb ELSE '[]'::jsonb END,
       jsonb_strip_nulls(jsonb_build_object('1', lyrics, '2', CASE WHEN has_chords THEN notes END))
FROM fiches WHERE document_id IS NULL AND (lyrics IS NOT NULL OR has_chords);

-- Les notes, sans ce que la feuille dit déjà ; les blancs qui se suivent n'en font qu'un.
UPDATE songs s SET music_notes = pg_temp.tidy(regexp_replace((
    SELECT string_agg(line, E'\n' ORDER BY rank)
    FROM regexp_split_to_table(f.notes, '\n') WITH ORDINALITY AS lines(line, rank)
    WHERE btrim(line) = '' OR btrim(line) NOT IN (
        SELECT btrim(written) FROM regexp_split_to_table(pg_temp.sheet_text(d.contents), '\n') written
    )
), '\n\s*\n(\s*\n)+', E'\n\n', 'g'))
FROM fiches f JOIN score_documents d ON d.song_id = f.song_id
WHERE s.id = f.song_id AND f.has_chords;

-- Aucune parole ne doit manquer : dans la feuille, ou dans sa version 0.
DO $$
DECLARE missing TEXT;
BEGIN
    SELECT string_agg(f.title, ', ') INTO missing FROM fiches f
    WHERE f.lyrics IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM score_documents d LEFT JOIN score_document_revisions v ON v.document_id = d.id AND v.revision = 0
        WHERE d.song_id = f.song_id
          AND (position(f.lyrics IN pg_temp.sheet_text(d.contents)) > 0 OR v.contents->>'1' = f.lyrics)
    );
    IF missing IS NOT NULL THEN RAISE EXCEPTION 'Paroles non reprises : %', missing; END IF;
END $$;

COMMIT;
