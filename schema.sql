-- schema.sql — source de vérité
-- Toute modification du schéma = nouveau fichier dans migrations/

CREATE TABLE users (
    id                  SERIAL PRIMARY KEY,
    nickname            TEXT NOT NULL UNIQUE,
    first_name          TEXT,
    last_name           TEXT,
    display_name_format TEXT NOT NULL DEFAULT 'nickname'
                        CHECK (display_name_format IN ('nickname', 'first_name', 'first_name_last_initial', 'first_name_last_name')),
    -- Le nom affiché est toujours replié sur le pseudo si les champs nécessaires ne sont pas renseignés.
    display_name        TEXT GENERATED ALWAYS AS (
                        CASE
                            WHEN display_name_format = 'first_name'
                                AND NULLIF(btrim(first_name), '') IS NOT NULL
                                THEN btrim(first_name)
                            WHEN display_name_format = 'first_name_last_initial'
                                AND NULLIF(btrim(first_name), '') IS NOT NULL
                                AND NULLIF(btrim(last_name), '') IS NOT NULL
                                THEN btrim(first_name) || ' ' || left(btrim(last_name), 1) || '.'
                            WHEN display_name_format = 'first_name_last_name'
                                AND NULLIF(btrim(first_name), '') IS NOT NULL
                                AND NULLIF(btrim(last_name), '') IS NOT NULL
                                THEN btrim(first_name) || ' ' || btrim(last_name)
                            ELSE nickname
                        END
                    ) STORED,
    password_hash       TEXT NOT NULL,
    role                TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'superadmin')),
                                                  -- superadmin = tous les pouvoirs d'admin,
                                                  -- + seul rôle pouvant gérer les comptes admin/superadmin
    active              BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ DEFAULT now(),
    email               TEXT                 -- adresse VÉRIFIÉE seulement (migration 069) : saisie,
                                             -- elle attend dans email_tokens ; jamais montrée à un autre
);
CREATE UNIQUE INDEX users_email ON users (lower(email));

-- Liens envoyés par e-mail (migration 069), par empreinte, un seul en cours par compte et par
-- usage. Voir src/lib/server/email-tokens.ts.
CREATE TABLE email_tokens (
    token_hash  TEXT PRIMARY KEY,            -- SHA-256 hex du jeton, jamais le jeton
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose     TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
                                             -- 'verify' confirme une adresse ; 'reset' permet de
                                             -- choisir un nouveau mot de passe
    email       TEXT NOT NULL,               -- où le lien a été envoyé
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, purpose)
);

CREATE TABLE groups (
    id          SERIAL PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    short_name  TEXT CHECK (char_length(short_name) BETWEEN 1 AND 16),
                                             -- facultatif (migration 066) : remplace le nom là où
                                             -- la place manque ; NULL = nom complet
    created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ DEFAULT now(),
    youtube_url   TEXT,                      -- liens normalisés en https par src/lib/server/groups.ts
    facebook_url  TEXT,
    instagram_url TEXT,
    emblem        TEXT NOT NULL DEFAULT 'case' CHECK (emblem IN ('pass', 'case', 'tee'))
                                             -- visuel du groupe sans photo (migration 072) : pass de
                                             -- coulisses, caisse de tournée, t-shirt
);

-- Logo du groupe, en base : il suit le groupe dans pg_dump et part avec lui.
-- Table à part pour que `SELECT g.*` ne remonte jamais les octets de l'image.
CREATE TABLE group_logos (
    group_id    INTEGER PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
    mime_type   TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
                                             -- pas de SVG : servi depuis notre origine, il pourrait exécuter du script
    data        BYTEA NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
                                             -- sert aussi de version dans l'URL, pour le cache navigateur
    thumbnail   BYTEA                        -- JPEG carré léger, image d'aperçu des liens partagés
                                             -- (migration 034) ; fabriqué à la première demande,
                                             -- remis à NULL quand le logo change
);

-- Photo du groupe (migration 062), fond de la prochaine activité du tableau de bord quand sa
-- session n'a pas la sienne. Réservée aux membres, contrairement au logo. L'original n'est
-- pas gardé, seulement un JPEG recadré.
CREATE TABLE group_photos (
    group_id    INTEGER PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
    image       BYTEA NOT NULL,              -- JPEG 1500 × 1000
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
                                             -- sert aussi de version dans l'URL, pour le cache
);

CREATE TABLE user_groups (
    user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
    group_id    INTEGER REFERENCES groups(id) ON DELETE CASCADE,
    role        TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
                                             -- 'admin' = administrateur de CE groupe (membres, nom,
                                             -- suppression du contenu d'autrui). Attribué par le
                                             -- superadmin uniquement — voir src/lib/types.ts.
    joined_at   TIMESTAMPTZ DEFAULT now(),
    instruments TEXT[] NOT NULL DEFAULT '{}', -- ce que le membre joue dans CE groupe (migration 046) ;
                                             -- saisi par lui seul, normalisé par src/lib/instruments.ts
    notification_prefs JSONB NOT NULL DEFAULT '{}',
                                             -- ce qui lui parvient de CE groupe (migration 047) ;
                                             -- clé absente = valeur par défaut, voir
                                             -- src/lib/notification-prefs.ts
    PRIMARY KEY (user_id, group_id)
);

-- Photo de profil (migration 046). En base, comme une pochette : elle suit le compte dans
-- pg_dump et part avec lui. L'original n'est pas gardé, seulement deux JPEG carrés.
-- Visible du membre, des membres de ses groupes et des admins globaux — voir
-- src/lib/server/avatars.ts.
CREATE TABLE user_avatars (
    user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    image       BYTEA NOT NULL,              -- JPEG carré 256 px (profil)
    thumbnail   BYTEA NOT NULL,              -- JPEG carré 96 px (barre du haut, fil, commentaires)
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
                                             -- sert aussi de version dans l'URL, pour le cache
);

-- Invitations par e-mail à rejoindre un groupe (migration 070) : une ligne par adresse, effacée
-- une fois acceptée, annulée, ou expirée depuis une semaine. Voir src/lib/server/invitations.ts.
CREATE TABLE group_invitations (
    id                 SERIAL PRIMARY KEY,
    group_id           INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    email              TEXT NOT NULL,
    role               TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
                                                 -- 'admin' : invité par un superadmin seulement
    token_hash         TEXT NOT NULL UNIQUE,     -- SHA-256 hex du jeton, jamais le jeton
    invited_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                                                 -- l'invitation ne vaut que s'il peut encore inviter
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at         TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX group_invitations_address ON group_invitations (group_id, lower(email));

-- Code à 6 chiffres du mode admin (migration 068) : le rôle global ne vaut qu'une fois activé,
-- voir src/lib/server/admin-mode.ts. Une ligne par admin qui a relié son application.
CREATE TABLE admin_second_factors (
    user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret_sealed   TEXT NOT NULL,           -- clé chiffrée (AES-256-GCM, clé dérivée d'AUTH_SECRET)
    last_step       INTEGER NOT NULL DEFAULT 0,
                                             -- dernière période de 30 s acceptée : un même code
                                             -- ne sert pas deux fois
    recovery_hashes TEXT[] NOT NULL DEFAULT '{}',
                                             -- codes de secours restants, par empreinte
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE songs (
    id          SERIAL PRIMARY KEY,
    group_id    INTEGER NOT NULL REFERENCES groups(id),
    title       TEXT NOT NULL,
    composer    TEXT,                        -- qui l'a écrit ; pour une composition du groupe, ses
                                             -- auteurs (NULL = le groupe), pour une reprise le
                                             -- compositeur s'il diffère de l'interprète
    key         TEXT,                        -- ex: "Dm", "Bb"
    release_year          INTEGER,           -- année de sortie / composition d'origine
    original_artist       TEXT,              -- artiste/groupe d'origine : renseigné = reprise,
                                             -- NULL = composition du groupe (distinct de `composer`)
    reference_duration_s  INTEGER,           -- durée cible/de référence, en secondes
    tempo_kind  TEXT CHECK (tempo_kind IN ('fixed', 'multiple', 'variable')),
                                             -- NULL = rien de défini ; un tempo, plusieurs, ou
                                             -- volontairement variable (migration 073)
    tempo_bpm   INTEGER CHECK (tempo_bpm BETWEEN 20 AND 300),
                                             -- tempo de référence (migration 050), celui du départ
                                             -- à plusieurs ; donne le clic de la feuille de répétition
    tempo_count SMALLINT CHECK (tempo_count BETWEEN 2 AND 9),
                                             -- 'multiple' : combien de tempi différents
    lyrics      TEXT,                        -- plus lue ni écrite depuis la migration 079 : les paroles sont
                                             -- dans score_documents. À supprimer une fois la reprise vérifiée
    music_notes TEXT,                        -- notes de jeu : son du clavier, qui joue quoi
    status      TEXT DEFAULT 'en_apprentissage',
                                             -- en_apprentissage | proposition_de_travail | au_repertoire | abandonne
    created_at  TIMESTAMPTZ DEFAULT now(),
    UNIQUE (group_id, title),
    CONSTRAINT songs_tempo CHECK (CASE tempo_kind
        WHEN 'fixed'    THEN tempo_bpm IS NOT NULL AND tempo_count IS NULL
        WHEN 'multiple' THEN tempo_count IS NOT NULL
        ELSE tempo_bpm IS NULL AND tempo_count IS NULL
    END)
);

-- Pochette d'un morceau, déposée par un membre (migration 036). En base, comme le logo :
-- elle suit le morceau dans pg_dump. L'original n'est pas gardé, seulement deux JPEG
-- carrés recadrés à l'envoi. Sans pochette, l'écran dessine un disque teinté (songHue).
CREATE TABLE song_covers (
    song_id             INTEGER PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
    image               BYTEA NOT NULL,         -- JPEG carré 512 px (en-têtes)
    thumbnail           BYTEA NOT NULL,         -- JPEG carré 160 px (listes, mini-lecteur)
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
                                                -- sert aussi de version dans l'URL, pour le cache
    updated_by_user_id  INTEGER REFERENCES users(id) ON DELETE SET NULL
);

-- Fichiers joints à un morceau (migration 058) : partitions et grilles en PDF, déposés par
-- tout membre. En base, comme la pochette : ils suivent le morceau dans pg_dump et partent
-- avec lui. Voir src/lib/server/song-attachments.ts.
CREATE TABLE song_attachments (
    id                  SERIAL PRIMARY KEY,
    song_id             INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    file_name           TEXT NOT NULL,           -- nom tel que déposé
    mime_type           TEXT NOT NULL CHECK (mime_type IN ('application/pdf')),
                                                 -- d'autres formats viendront peut-être (MusicXML)
    size_bytes          INTEGER NOT NULL,
    content             BYTEA NOT NULL,
    uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE session_details (
    id          SERIAL PRIMARY KEY,
    group_id    INTEGER NOT NULL REFERENCES groups(id),
    event_id    INTEGER NOT NULL UNIQUE,
    created_by  TEXT NOT NULL,
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ DEFAULT now()
);

-- Photo de bandeau d'une session, déposée par un membre (migration 037). En base, comme
-- la pochette : elle suit la session dans pg_dump. L'original n'est pas gardé, seulement
-- un JPEG recadré au format du bandeau. Sans photo, le bandeau prend la teinte du type.
CREATE TABLE session_photos (
    session_id          INTEGER PRIMARY KEY REFERENCES session_details(id) ON DELETE CASCADE,
    image               BYTEA NOT NULL,         -- JPEG 1600 × 600, recadré au centre
    veil                SMALLINT NOT NULL DEFAULT 75 CHECK (veil BETWEEN 20 AND 95),
                                                -- opacité (%) du voile sombre sous le titre
                                                -- (migration 038), réglée à l'édition
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
                                                -- sert aussi de version dans l'URL, pour le cache
    updated_by_user_id  INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE recordings (
    id          SERIAL PRIMARY KEY,
    session_id  INTEGER REFERENCES session_details(id) ON DELETE CASCADE,
    song_id     INTEGER REFERENCES songs(id),
    take        INTEGER NOT NULL DEFAULT 1,  -- compteur global du morceau, calculé automatiquement
    -- Une prise a une piste audio, une vidéo YouTube, ou les deux (contrainte recordings_source).
    file_path   TEXT,                        -- "{id}.mp3" ; NULL = pas de piste audio (vidéo seule)
    youtube_video_id TEXT CHECK (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
                                             -- vidéo du morceau : identifiant seul, jamais l'URL saisie ;
                                             -- rien n'est téléchargé, la lecture passe par YouTube
    youtube_title TEXT,                      -- titre de la vidéo (oEmbed), pour l'affichage
    source_file_name TEXT,                   -- nom du fichier audio tel que déposé, pour l'affichage
                                             -- NULL pour les prises antérieures à la migration 023
    duration_s  INTEGER,
    status      TEXT,                        -- qualité libre : 'À revoir' | 'Moyen' | 'Bon' | 'Référence' | texte court personnalisé ;
                                             -- NULL = pas encore évaluée (migration 048)
    file_hash   TEXT,
    notes       TEXT,
    uploaded_by TEXT NOT NULL,
    uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ DEFAULT now(),
    -- Amélioration du son (migration 045) : mesures de l'original, gardées en cache ;
    -- enhanced_at renseigné = {id}.mp3 est la version améliorée, l'original est à côté
    -- dans {id}.original.mp3 et se rétablit à la demande
    audio_analysis      JSONB,
    enhanced_at         TIMESTAMPTZ,
    enhanced_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    enhancement         JSONB,                   -- réglages choisis : { eq, compression }
    -- Recadrage à l'envoi (migration 053) : renseignés = {id}.mp3 ne porte que le passage
    -- écouté, ce qui l'entoure est dans {id}.head et {id}.tail, et les trois recollés
    -- redonnent le fichier entier — voir src/lib/server/audio-trim.ts
    trim_start_s DOUBLE PRECISION,               -- bornes dans le temps du fichier entier
    trim_end_s   DOUBLE PRECISION,
    source_file_hash TEXT,                       -- empreinte du fichier déposé, que file_hash
                                                 -- retrouvera une fois le recadrage défait
    UNIQUE (song_id, take),
    CONSTRAINT recordings_source CHECK (file_path IS NOT NULL OR youtube_video_id IS NOT NULL),
    CONSTRAINT recordings_trim CHECK (num_nonnulls(trim_start_s, trim_end_s, source_file_hash) IN (0, 3))
);

ALTER TABLE recordings
    ADD COLUMN completeness_auto TEXT CHECK (completeness_auto IN ('complete','partial','passage','unknown')),
    ADD COLUMN completeness_manual TEXT CHECK (completeness_manual IN ('complete','partial','passage','unknown')),
    ADD COLUMN coverage_pct SMALLINT CHECK (coverage_pct BETWEEN 0 AND 100);

-- Une correction humaine reste prioritaire lors des réanalyses.
CREATE FUNCTION invalidate_take_completeness() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.song_id IS DISTINCT FROM OLD.song_id OR NEW.duration_s IS DISTINCT FROM OLD.duration_s
       OR NEW.file_hash IS DISTINCT FROM OLD.file_hash THEN
        NEW.completeness_auto := NULL;
        NEW.coverage_pct := NULL;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER take_changed BEFORE UPDATE OF song_id, duration_s, file_hash ON recordings
    FOR EACH ROW EXECUTE FUNCTION invalidate_take_completeness();

CREATE FUNCTION invalidate_song_completeness() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE recordings SET completeness_auto=NULL, coverage_pct=NULL WHERE song_id=NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER song_duration_changed AFTER UPDATE OF reference_duration_s ON songs
    FOR EACH ROW WHEN (NEW.reference_duration_s IS DISTINCT FROM OLD.reference_duration_s)
    EXECUTE FUNCTION invalidate_song_completeness();

-- Tempo mesuré d'une prise (migration 073), par scripts/music/tempo.py ; NULL = pas encore mesuré.
-- La mesure s'appuie sur le son et sur la fiche : l'un ou l'autre change, elle est à refaire.
ALTER TABLE recordings ADD COLUMN tempo_analysis JSONB;
CREATE FUNCTION invalidate_take_tempo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.song_id IS DISTINCT FROM OLD.song_id OR NEW.duration_s IS DISTINCT FROM OLD.duration_s
       OR NEW.file_hash IS DISTINCT FROM OLD.file_hash THEN
        NEW.tempo_analysis := NULL;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER take_tempo_changed BEFORE UPDATE OF song_id, duration_s, file_hash ON recordings
    FOR EACH ROW EXECUTE FUNCTION invalidate_take_tempo();

CREATE FUNCTION invalidate_song_tempo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE recordings SET tempo_analysis = NULL WHERE song_id = NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER song_tempo_changed AFTER UPDATE OF tempo_kind, tempo_bpm, tempo_count ON songs
    FOR EACH ROW WHEN ((NEW.tempo_kind, NEW.tempo_bpm, NEW.tempo_count)
                       IS DISTINCT FROM (OLD.tempo_kind, OLD.tempo_bpm, OLD.tempo_count))
    EXECUTE FUNCTION invalidate_song_tempo();

-- Accords entendus dans une prise (migration 074), par scripts/music/chords.py. Une table à part :
-- une centaine d'accords par prise, que les listes de prises n'ont pas à transporter.
-- Pas de ligne = pas encore écoutée ; '[]' = rien à en dire.
CREATE TABLE recording_chords (
    recording_id INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
    chords       JSONB NOT NULL              -- [[début en secondes, "Bm" | null], …], dans l'ordre
);

-- Le son change (recadrage défait) : la lecture est à refaire. Changer de morceau n'y touche pas.
CREATE FUNCTION forget_recording_chords() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM recording_chords WHERE recording_id = NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER take_chords_changed AFTER UPDATE OF duration_s, file_hash ON recordings
    FOR EACH ROW WHEN ((NEW.duration_s, NEW.file_hash) IS DISTINCT FROM (OLD.duration_s, OLD.file_hash))
    EXECUTE FUNCTION forget_recording_chords();

-- Grille d'une prise (migration 075) : mesures, accords et sections calés sur le son. L'analyse
-- (scripts/music/harmony.py) propose, les membres corrigent : jamais dans la même ligne. Voir
-- src/lib/server/recording-grids.ts.
-- Analyses demandées. Une à la fois pour les mêmes réglages.
CREATE TABLE recording_grid_runs (
    id                   SERIAL PRIMARY KEY,
    recording_id         INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
    source_version       TEXT NOT NULL,          -- le son analysé (empreinte, recadrage, durée)
    analysis_key         TEXT NOT NULL,          -- ce son, ces réglages, cette version du calcul
    params               JSONB NOT NULL,         -- { meter, bpm }
    state                TEXT NOT NULL DEFAULT 'queued'
                         CHECK (state IN ('queued', 'running', 'done', 'failed', 'cancelled')),
    proposal             JSONB,                  -- ce que rend harmony.py, tel quel
    error                TEXT,                   -- ce qui se dit au membre
    requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at          TIMESTAMPTZ,
    CONSTRAINT recording_grid_runs_done CHECK ((state = 'done') = (proposal IS NOT NULL))
);
CREATE UNIQUE INDEX recording_grid_runs_active ON recording_grid_runs (analysis_key, recording_id)
    WHERE state IN ('queued', 'running');
CREATE INDEX idx_recording_grid_runs ON recording_grid_runs (recording_id, id DESC);

-- La grille de travail, une par prise. `revision` monte à chaque enregistrement : c'est elle qui
-- empêche deux membres de s'écraser l'un l'autre.
CREATE TABLE recording_grids (
    recording_id       INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
    source_version     TEXT NOT NULL,
    revision           INTEGER NOT NULL DEFAULT 1,
    document           JSONB NOT NULL,           -- GridV1, src/lib/recording-grid.ts
    based_on_run_id    INTEGER REFERENCES recording_grid_runs(id) ON DELETE SET NULL,
    updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Les versions remplacées, pour revenir en arrière.
CREATE TABLE recording_grid_revisions (
    recording_id       INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
    revision           INTEGER NOT NULL,
    source_version     TEXT NOT NULL,
    document           JSONB NOT NULL,
    updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at         TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (recording_id, revision)
);

-- Grille de référence d'un morceau (migration 076) : copie de la grille d'une prise, en mesures et en
-- temps, jamais en secondes. Voir src/lib/song-grid.ts et src/lib/server/song-grids.ts.
CREATE TABLE song_grids (
    song_id              INTEGER PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
    document             JSONB NOT NULL,         -- SongGridV1
    recording_id         INTEGER REFERENCES recordings(id) ON DELETE SET NULL,
                                                 -- la prise d'où elle vient
    recording_revision   INTEGER NOT NULL,       -- et la version de sa grille
    validated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    validated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pistes séparées d'une prise (migration 077) : voix, batterie, basse, autres instruments, à la demande.
-- Les sons sont des fichiers ({id}.stem-….mp3) ; la ligne dit où en est la séparation. Voir
-- src/lib/server/recording-stems.ts.
CREATE TABLE recording_stems (
    recording_id         INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
    source_version       TEXT NOT NULL,          -- le son séparé (empreinte, recadrage, durée)
    state                TEXT NOT NULL DEFAULT 'queued'
                         CHECK (state IN ('queued', 'running', 'done', 'failed')),
    error                TEXT,                   -- ce qui se dit au membre
    requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at          TIMESTAMPTZ,            -- sert aussi de version dans l'URL, pour le cache
    absent               TEXT[]                  -- pistes qui ne portent rien, faute de batteur par exemple
                                                 -- (migration 082) ; NULL : pas encore mesuré
);

-- Analyses lancées par un admin, ou par l'admin d'un groupe sur ses prises (migration 081) : sur des prises, des morceaux ou des groupes, maintenant ou à
-- une heure choisie. Voir src/lib/server/analyses.ts.
CREATE TABLE analysis_batches (
    id                   SERIAL PRIMARY KEY,
    kind                 TEXT NOT NULL CHECK (kind IN ('chords', 'tempo', 'completeness', 'grid', 'stems')),
    group_id             INTEGER REFERENCES groups(id) ON DELETE CASCADE,
                                                 -- le groupe dont sont toutes ses prises, que son admin voit ;
                                                 -- NULL : plusieurs groupes
    label                TEXT NOT NULL,          -- ce qu'on a choisi, en clair : « Le Temps · Brume »
    scope                JSONB NOT NULL,         -- { level: 'groups' | 'songs' | 'takes', ids, limit? } : relu au
                                                 -- départ d'un lancement programmé
    redo                 BOOLEAN NOT NULL DEFAULT false,
                                                 -- refaire aussi ce qui est déjà fait
    priority             SMALLINT NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 2),
                                                 -- 0 basse, 1 normale, 2 haute
    state                TEXT NOT NULL DEFAULT 'running' CHECK (state IN ('scheduled', 'running', 'paused', 'done')),
                                                 -- 'running' : en cours, ou qui attend son tour
    run_at               TIMESTAMPTZ,            -- heure choisie ; NULL = tout de suite
    pending              INTEGER[] NOT NULL,     -- les prises qui restent, dans l'ordre
    total                INTEGER NOT NULL,
    failed               INTEGER NOT NULL DEFAULT 0,
    spent_s              DOUBLE PRECISION NOT NULL DEFAULT 0,
                                                 -- temps de calcul, pour dire le temps restant
    error                TEXT,                   -- pourquoi il s'est mis en pause de lui-même
    requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at          TIMESTAMPTZ,
    CONSTRAINT analysis_batches_schedule CHECK (state != 'scheduled' OR run_at IS NOT NULL)
);

-- Calcul du take à l'upload (dans une transaction) :
-- SELECT COALESCE(MAX(take), 0) + 1 FROM recordings WHERE song_id = $1;

-- Une setlist est un programme : l'ordre dans lequel le groupe jouera ses morceaux.
-- Elle vise le référentiel (`songs`), là où une playlist vise des prises précises.
-- Le temps total ne se stocke pas : il se somme depuis songs.reference_duration_s.
CREATE TABLE setlists (
    id          SERIAL PRIMARY KEY,
    group_id    INTEGER NOT NULL REFERENCES groups(id),
    name        TEXT NOT NULL,
    description TEXT,
    created_by  TEXT NOT NULL,
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ
);

CREATE TABLE setlist_items (
    id          SERIAL PRIMARY KEY,
    setlist_id  INTEGER NOT NULL REFERENCES setlists(id) ON DELETE CASCADE,
    song_id     INTEGER NOT NULL REFERENCES songs(id)    ON DELETE CASCADE,
    position    INTEGER NOT NULL,            -- ordre dans le programme
    UNIQUE (setlist_id, position),
    UNIQUE (setlist_id, song_id)             -- un morceau ne se programme qu'une fois
);

-- Photo d'une setlist, déposée par un membre (migration 065). Comme session_photos : en base,
-- l'original n'est pas gardé. Deux cadrages, le bandeau est large et l'affiche haute. Sans
-- photo, la scène dessinée (ConcertScene).
CREATE TABLE setlist_photos (
    setlist_id          INTEGER PRIMARY KEY REFERENCES setlists(id) ON DELETE CASCADE,
    image               BYTEA NOT NULL,         -- JPEG 1600 × 600 (bandeau)
    thumbnail           BYTEA NOT NULL,         -- JPEG 480 × 640 (affiche, fil)
    veil                SMALLINT NOT NULL DEFAULT 75 CHECK (veil BETWEEN 20 AND 95),
                                                -- opacité (%) du voile sombre sous le titre du bandeau
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
                                                -- sert aussi de version dans l'URL, pour le cache
    updated_by_user_id  INTEGER REFERENCES users(id) ON DELETE SET NULL
);

-- Espace perso : à un utilisateur, jamais à un groupe (migration 031).
CREATE TABLE personal_recordings (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    notes       TEXT,
    -- Même forme qu'une prise : une piste audio, une vidéo YouTube, ou les deux.
    file_path   TEXT,                        -- "perso/{id}.mp3", relatif à AUDIO_DIR
    youtube_video_id TEXT CHECK (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
    youtube_title TEXT,
    source_file_name TEXT,
    duration_s  INTEGER,
    file_hash   TEXT,                        -- doublon cherché dans l'espace du seul propriétaire
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ,
    -- Recadrage à l'envoi, comme une prise (migration 053) : perso/{id}.head et perso/{id}.tail
    trim_start_s DOUBLE PRECISION,
    trim_end_s   DOUBLE PRECISION,
    source_file_hash TEXT,
    CONSTRAINT personal_recordings_source CHECK (file_path IS NOT NULL OR youtube_video_id IS NOT NULL),
    CONSTRAINT personal_recordings_trim CHECK (num_nonnulls(trim_start_s, trim_end_s, source_file_hash) IN (0, 3))
);

-- Ce qu'un membre apporte au groupe depuis l'extérieur des répétitions.
CREATE TABLE posts (
    id          SERIAL PRIMARY KEY,
    group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    type        TEXT NOT NULL CHECK (type IN ('recording', 'youtube', 'song_suggestion')),
    message     TEXT,
    author      TEXT NOT NULL,
    author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    -- Renvoi, pas copie : la publication tombe avec l'enregistrement qu'elle montre.
    personal_recording_id INTEGER REFERENCES personal_recordings(id) ON DELETE CASCADE,
    youtube_video_id TEXT CHECK (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
    youtube_title TEXT,
    song_title  TEXT,                        -- suggestion : le morceau proposé
    song_artist TEXT,
    -- Morceau créé depuis la suggestion ; supprimé du référentiel, la suggestion
    -- redevient ajoutable.
    song_id     INTEGER REFERENCES songs(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    edited_at   TIMESTAMPTZ,
    CONSTRAINT posts_shape CHECK (
        (type = 'recording'       AND personal_recording_id IS NOT NULL)
     OR (type = 'youtube'         AND personal_recording_id IS NULL AND youtube_video_id IS NOT NULL)
     OR (type = 'song_suggestion' AND personal_recording_id IS NULL AND song_title IS NOT NULL)
    ),
    -- Publié dans plusieurs groupes, oui ; deux fois dans le même, non.
    UNIQUE (group_id, personal_recording_id)
);

-- Un commentaire se rattache à UNE cible : une prise, une setlist ou une publication
-- (contrainte comments_target). Même table pour les trois : mêmes réactions, mêmes
-- mentions, même édition — voir migrations 029 et 031.
CREATE TABLE comments (
    id           SERIAL PRIMARY KEY,
    recording_id INTEGER REFERENCES recordings(id) ON DELETE CASCADE,
    setlist_id   INTEGER REFERENCES setlists(id)   ON DELETE CASCADE,
    post_id      INTEGER REFERENCES posts(id)      ON DELETE CASCADE,
    author       TEXT NOT NULL,
    author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    content      TEXT NOT NULL,
    timestamp_s  FLOAT,                      -- null = commentaire global ; toujours NULL sur une setlist
                                             -- et sur une publication sans rien à lire
    created_at   TIMESTAMPTZ DEFAULT now(),
    edited_at    TIMESTAMPTZ,                -- NULL = jamais modifié ; seul l'auteur modifie
    CONSTRAINT comments_target CHECK (num_nonnulls(recording_id, setlist_id, post_id) = 1)
);

CREATE TABLE comment_reactions (
    comment_id  INTEGER REFERENCES comments(id) ON DELETE CASCADE,
    user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
    value       SMALLINT NOT NULL CHECK (value IN (-1, 1)),  -- 1 = pouce haut, -1 = pouce bas
    created_at  TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (comment_id, user_id)
);

-- Pouce sur une publication, comme sur un commentaire (migration 032).
CREATE TABLE post_reactions (
    post_id     INTEGER REFERENCES posts(id) ON DELETE CASCADE,
    user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
    value       SMALLINT NOT NULL CHECK (value IN (-1, 1)),  -- 1 = pouce haut, -1 = pouce bas
    created_at  TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (post_id, user_id)
);

CREATE TABLE playlists (
    id          SERIAL PRIMARY KEY,
    group_id    INTEGER NOT NULL REFERENCES groups(id),
    name        TEXT NOT NULL,
    description TEXT,
    created_by  TEXT NOT NULL,
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ
);

CREATE TABLE playlist_items (
    id           SERIAL PRIMARY KEY,
    playlist_id  INTEGER REFERENCES playlists(id) ON DELETE CASCADE,
    recording_id INTEGER REFERENCES recordings(id) ON DELETE CASCADE,
    position     INTEGER NOT NULL,           -- ordre dans la playlist
    note         TEXT,                       -- ex: "version live Ducasse"
    UNIQUE (playlist_id, position)
);

-- Lien d'écoute public : un enregistrement ouvert sans compte à qui détient le jeton
-- (migration 033). Une prise du groupe OU un enregistrement perso (share_links_target).
-- Le jeton est retrouvé par son empreinte ; il n'est relisible que scellé par AUTH_SECRET.
CREATE TABLE share_links (
    id                    SERIAL PRIMARY KEY,
    token_hash            TEXT NOT NULL UNIQUE,    -- SHA-256 hex du jeton
    token_sealed          TEXT,                    -- jeton chiffré (AES-256-GCM, clé dérivée
                                                   -- d'AUTH_SECRET), pour le recopier (migration
                                                   -- 042) ; NULL pour un lien plus ancien
    recording_id          INTEGER REFERENCES recordings(id)          ON DELETE CASCADE,
    personal_recording_id INTEGER REFERENCES personal_recordings(id) ON DELETE CASCADE,
    created_by_user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at            TIMESTAMPTZ NOT NULL,    -- toujours borné : 6 mois par défaut
    allow_download        BOOLEAN NOT NULL DEFAULT false,
                                                   -- téléchargement du fichier, choisi à la création
                                                   -- du lien (migration 051) ; sinon écoute seule
    last_accessed_at      TIMESTAMPTZ,             -- dernière ouverture de la page d'écoute
    CONSTRAINT share_links_target CHECK (num_nonnulls(recording_id, personal_recording_id) = 1)
);

-- Écoutes d'une prise par les membres (migration 054) : une ligne par membre, prise et jour.
-- C'est le navigateur qui dit qu'il y a eu écoute (30 s lues, ou la moitié d'une prise
-- courte) — voir src/lib/listen-meter.ts et src/lib/server/listens.ts. Ni l'espace perso,
-- ni les liens d'écoute publics.
CREATE TABLE recording_listens (
    recording_id INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day          DATE NOT NULL DEFAULT CURRENT_DATE,
    plays        INTEGER NOT NULL DEFAULT 1 CHECK (plays > 0),
                                             -- lectures de ce jour-là (migration 067) ; 1 au
                                             -- minimum pour une ligne antérieure
    PRIMARY KEY (recording_id, user_id, day)
);

-- Lieux du groupe (migration 039) : une étiquette (« Chez Élise ») et, si on la connaît,
-- son adresse. Gérés depuis /group par les admins du groupe, proposés à la saisie du lieu
-- d'une session. La session porte l'étiquette (`location`) ; l'adresse se relit ici.
CREATE TABLE group_places (
    id                  SERIAL PRIMARY KEY,
    group_id            INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    label               TEXT NOT NULL,              -- l'étiquette, ce que portent les sessions
    address             TEXT,                       -- NULL : adresse pas encore renseignée
    latitude            DOUBLE PRECISION,           -- NULL : adresse saisie à la main, pas de carte
    longitude           DOUBLE PRECISION,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ,
    CONSTRAINT group_places_coords CHECK ((latitude IS NULL) = (longitude IS NULL)),
    CONSTRAINT group_places_coords_address CHECK (latitude IS NULL OR address IS NOT NULL)
);

CREATE TABLE audio_formats (
    id          SERIAL PRIMARY KEY,
    label       TEXT NOT NULL,
    mime_types  TEXT[] NOT NULL,
    enabled     BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE calendar_events (
    id          SERIAL PRIMARY KEY,
    group_id    INTEGER REFERENCES groups(id) ON DELETE CASCADE,
                                             -- NULL pour les indisponibilités personnelles
    user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
                                             -- auteur réel de l'événement (et propriétaire des indisponibilités)
    date        DATE NOT NULL,
    type        TEXT NOT NULL CHECK (type IN ('indisponibilite', 'repetition', 'concert', 'studio', 'autre')),
                                             -- les 4 derniers reflètent sessions.type
    author      TEXT NOT NULL,
    title       TEXT,
    notes       TEXT,
    location    TEXT,
    location_lat DOUBLE PRECISION,           -- comme sessions.location_lat (migration 039)
    location_lon DOUBLE PRECISION,
    start_time  TIME,                        -- heure de début, locale au groupe (migration 052)
    duration_min INTEGER CHECK (duration_min BETWEEN 1 AND 1440),
                                             -- déduite de l'heure de fin saisie ; fin après minuit possible
    attendance_requested BOOLEAN NOT NULL DEFAULT false,
                                             -- présences demandées au groupe (date à venir, ou à la
                                             -- demande) ; remis à zéro quand la date change
    created_at  TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT calendar_events_location_coords CHECK ((location_lat IS NULL) = (location_lon IS NULL)),
    CONSTRAINT calendar_events_duration_start CHECK (duration_min IS NULL OR start_time IS NOT NULL)
);

ALTER TABLE calendar_events ADD UNIQUE (id, group_id);
ALTER TABLE session_details ADD CONSTRAINT session_activity_fk
    FOREIGN KEY (event_id, group_id) REFERENCES calendar_events(id, group_id) ON DELETE RESTRICT;

CREATE TABLE activity_participants (
    id          SERIAL PRIMARY KEY,
    event_id    INTEGER NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
    response    TEXT CHECK (response IN ('present', 'maybe', 'absent')),
    note        TEXT,
    answered_at TIMESTAMPTZ,
    attended    BOOLEAN, -- NULL : non renseigné, y compris les anciennes listes futures
    name_snapshot TEXT,  -- nom de l'invité ou nom du membre lors de la saisie
    position    INTEGER,
    blocks_day  BOOLEAN NOT NULL DEFAULT true,
                         -- une réponse « present » signale le membre « pris ce jour-là » dans ses
                         -- AUTRES groupes ; false : il a levé ce signal (migration 063)
    UNIQUE (event_id, user_id),
    CHECK (user_id IS NOT NULL OR (position IS NOT NULL AND response IS NULL)),
    CHECK ((response IS NULL) = (answered_at IS NULL)),
    CHECK (response IS NOT NULL OR note IS NULL),
    CHECK (position IS NOT NULL OR (response IS NOT NULL AND attended IS NULL)),
    CHECK ((position IS NULL) = (name_snapshot IS NULL)),
    CHECK (position > 0 AND btrim(name_snapshot) <> '')
);
CREATE INDEX idx_participant_history ON activity_participants (user_id, event_id) WHERE attended;

CREATE VIEW sessions AS
SELECT d.id, d.group_id, e.date, e.type, e.title, e.location, e.location_lat, e.location_lon,
       e.notes, coalesce(roster.members, '{}') AS members, d.created_by, d.created_by_user_id,
       d.created_at, d.event_id, to_char(e.start_time, 'HH24:MI') AS start_time, e.duration_min,
       coalesce(roster.participants, '[]'::jsonb) AS participants
FROM session_details d JOIN calendar_events e ON e.id = d.event_id
CROSS JOIN LATERAL (
    SELECT array_agg(coalesce(u.display_name,p.name_snapshot) ORDER BY p.position)
               FILTER (WHERE p.attended) AS members,
           jsonb_agg(jsonb_build_object('user_id',p.user_id,'name',coalesce(u.display_name,p.name_snapshot),
                     'attended',p.attended) ORDER BY p.position) AS participants
    FROM activity_participants p LEFT JOIN users u ON u.id=p.user_id
    WHERE p.event_id=d.event_id AND p.position IS NOT NULL
) roster;

-- Programme de travail d'un événement de groupe (migration 055) : les morceaux qu'on prévoit
-- de travailler à cette date, dans l'ordre. Voir src/lib/server/event-program.ts.
CREATE TABLE event_program_songs (
    event_id    INTEGER NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    song_id     INTEGER NOT NULL REFERENCES songs(id)           ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    PRIMARY KEY (event_id, song_id),
    UNIQUE (event_id, position)
);

-- Annonces fermées par un membre (migration 059). Les annonces sont dans le code
-- (src/lib/server/announcements.ts) ; seule la fermeture est ici, par compte.
CREATE TABLE announcement_dismissals (
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    announcement_id TEXT NOT NULL,               -- id d'une entrée d'ANNOUNCEMENTS, jamais réutilisé
    dismissed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, announcement_id)
);

CREATE TABLE notifications (
    id            SERIAL PRIMARY KEY,
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- destinataire
    group_id      INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    type          TEXT NOT NULL CHECK (type IN ('recording', 'comment', 'mention', 'session', 'playlist', 'agenda', 'setlist', 'post', 'attendance', 'deletion_request', 'member_left')),
                                                 -- 'mention' : membre cité (@pseudo) dans un commentaire
                                                 -- 'attendance' : « tu viens ? », on y répond depuis la cloche
                                                 -- 'deletion_request' : demande de supprimer une prise, adressée
                                                 -- à ceux qui le peuvent (migration 056) ; excerpt = le motif
                                                 -- 'member_left' : un membre est parti de lui-même, dit aux
                                                 -- seuls admins du groupe (migration 071)
    actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                                                 -- auteur de l'action ; jamais destinataire de la sienne
    actor_name    TEXT NOT NULL,                 -- repli si le compte a disparu
    subject       TEXT,                          -- morceau, nom de playlist, titre de session...
    excerpt       TEXT,                          -- extrait tronque a l'ecriture
    link          TEXT NOT NULL,                 -- cible dans l'application
    -- Une notification disparait avec le contenu qu'elle annonce.
    session_id    INTEGER REFERENCES session_details(id)   ON DELETE CASCADE,
    recording_id  INTEGER REFERENCES recordings(id) ON DELETE CASCADE,
    playlist_id   INTEGER REFERENCES playlists(id)  ON DELETE CASCADE,
    setlist_id    INTEGER REFERENCES setlists(id)   ON DELETE CASCADE,
    post_id       INTEGER REFERENCES posts(id)      ON DELETE CASCADE,
    event_id      INTEGER REFERENCES calendar_events(id) ON DELETE CASCADE,
    recording_ids INTEGER[],                     -- 'recording' : les prises annoncées, une ou
                                                 -- plusieurs déposées d'affilée (migration 057) ;
                                                 -- à plusieurs, recording_id est NULL et la
                                                 -- notification part avec la session
    read_at       TIMESTAMPTZ,                   -- NULL = non lue
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Zone de transit des outils audio d'apres upload (decoupe sur les silences).
-- Un import est un fichier deja depose mais pas encore devenu des prises : il vit le
-- temps de la decoupe, puis disparait. Les octets n'habitent PAS AUDIO_DIR, que Caddy
-- sert tel quel sous /audio/ sans passer par Node -- voir src/lib/server/imports.ts.
-- Deux fichiers par import : l'ORIGINAL intact, dans lequel les prises sont taillees,
-- et un proxy leger qui porte l'analyse et la preecoute.
CREATE TABLE audio_imports (
    id          UUID PRIMARY KEY,
    group_id    INTEGER          REFERENCES groups(id)   ON DELETE CASCADE,
                                                 -- NULL = decoupe vers l'espace perso
                                                 -- (migration 035) : les passages deviennent
                                                 -- des personal_recordings, pas des prises
    user_id     INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
    session_id  INTEGER          REFERENCES session_details(id) ON DELETE SET NULL,
                                                 -- session proposee a la decoupe ; supprimee,
                                                 -- l'import reste et en fera choisir une
                                                 -- autre (migration 044)
    file_name   TEXT NOT NULL,                   -- nom d'origine, pour l'affichage
    source_mime TEXT,                            -- type de l'original conserve
    file_hash   TEXT NOT NULL,                   -- SHA-256 de la source, comme recordings.file_hash
    duration_s  INTEGER,
    consumed_at TIMESTAMPTZ,                     -- verrou : une decoupe ne se valide qu'une fois
    trim_start_s DOUBLE PRECISION,               -- recadrage avant l'envoi (migration 053) : le
    trim_end_s   DOUBLE PRECISION,               -- fichier reste entier, ces bornes disent ce qui
                                                 -- part ecarte sur l'ecran de decoupe
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT audio_imports_personal_no_session CHECK (group_id IS NOT NULL OR session_id IS NULL),
    CONSTRAINT audio_imports_trim CHECK ((trim_start_s IS NULL) = (trim_end_s IS NULL))
);

CREATE INDEX idx_songs_group_id     ON songs(group_id);
CREATE INDEX idx_sessions_group_id  ON session_details(group_id);
CREATE INDEX idx_playlists_group_id ON playlists(group_id);
CREATE INDEX idx_setlists_group_id  ON setlists(group_id);
CREATE INDEX idx_setlist_items_setlist ON setlist_items(setlist_id, position);
CREATE INDEX idx_comments_setlist   ON comments(setlist_id) WHERE setlist_id IS NOT NULL;
CREATE INDEX idx_user_groups_user   ON user_groups(user_id);
CREATE INDEX idx_user_groups_group  ON user_groups(group_id);
CREATE INDEX idx_recordings_file_hash ON recordings(file_hash);
CREATE INDEX idx_recordings_youtube_video ON recordings(youtube_video_id) WHERE youtube_video_id IS NOT NULL;
CREATE INDEX idx_calendar_events_group_date ON calendar_events(group_id, date);
CREATE INDEX idx_calendar_events_user ON calendar_events(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_comment_reactions_comment ON comment_reactions(comment_id);
CREATE INDEX idx_sessions_created_by_user ON session_details(created_by_user_id) WHERE created_by_user_id IS NOT NULL;
CREATE INDEX idx_recordings_uploaded_by_user ON recordings(uploaded_by_user_id) WHERE uploaded_by_user_id IS NOT NULL;
CREATE INDEX idx_comments_author_user ON comments(author_user_id) WHERE author_user_id IS NOT NULL;
CREATE INDEX idx_playlists_created_by_user ON playlists(created_by_user_id) WHERE created_by_user_id IS NOT NULL;
CREATE INDEX idx_notifications_recipient ON notifications(user_id, group_id, created_at DESC);
CREATE INDEX idx_notifications_unread    ON notifications(user_id, group_id) WHERE read_at IS NULL;
CREATE INDEX idx_audio_imports_owner  ON audio_imports(user_id, created_at DESC);
CREATE INDEX idx_personal_recordings_user ON personal_recordings(user_id, created_at DESC);
CREATE INDEX idx_personal_recordings_hash ON personal_recordings(user_id, file_hash);
CREATE INDEX idx_posts_group            ON posts(group_id, created_at DESC);
CREATE INDEX idx_posts_personal         ON posts(personal_recording_id) WHERE personal_recording_id IS NOT NULL;
CREATE INDEX idx_comments_post          ON comments(post_id) WHERE post_id IS NOT NULL;
CREATE INDEX idx_share_links_recording  ON share_links(recording_id) WHERE recording_id IS NOT NULL;
CREATE INDEX idx_share_links_personal   ON share_links(personal_recording_id) WHERE personal_recording_id IS NOT NULL;
CREATE UNIQUE INDEX group_places_label  ON group_places (group_id, lower(btrim(label)));
CREATE INDEX idx_recording_listens_user ON recording_listens(user_id);
CREATE INDEX idx_song_attachments_song ON song_attachments(song_id, created_at);
-- Feuilles de répétition (voir migration 041)
CREATE TABLE score_documents (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                                             -- auteur ; NULL si son compte a disparu (migration 043).
                                             -- Une feuille de morceau reste au groupe ; une feuille
                                             -- libre (song_id NULL) part avec le compte, effacée
                                             -- explicitement à sa suppression
    song_id INTEGER UNIQUE REFERENCES songs(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    manifest JSONB NOT NULL DEFAULT '[]'::jsonb,
    contents JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                                             -- dernier à l'avoir enregistrée (migration 049) ;
                                             -- NULL pour une feuille antérieure, ou compte disparu
    revision INTEGER NOT NULL DEFAULT 1      -- monte à chaque enregistrement (migration 078) : c'est
                                             -- elle qui empêche deux membres de s'écraser
);
-- Les versions remplacées d'une feuille (migration 078), pour revenir en arrière. Voir
-- src/lib/server/score-documents.ts.
CREATE TABLE score_document_revisions (
    document_id        INTEGER NOT NULL REFERENCES score_documents(id) ON DELETE CASCADE,
    revision           INTEGER NOT NULL,        -- 0 : le texte de l'ancienne fiche (migration 079)
    title              TEXT NOT NULL,
    manifest           JSONB NOT NULL,
    contents           JSONB NOT NULL,
    updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at         TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (document_id, revision)
);
CREATE TABLE score_originals (
    document_id INTEGER NOT NULL REFERENCES score_documents(id) ON DELETE CASCADE,
    block_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    format TEXT NOT NULL CHECK (format IN ('musicxml', 'mxl')),
    warning TEXT,
    content BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, block_id)
);
CREATE INDEX idx_score_documents_user ON score_documents(user_id, updated_at DESC);
