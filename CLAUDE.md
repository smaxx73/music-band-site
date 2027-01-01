## Project Configuration

- **Language**: TypeScript
- **Package Manager**: pnpm
- **Add-ons**: none

---

# CLAUDE.md — Band Rehearsal App

Application web privée pour partager les enregistrements de répétitions d'un groupe de musique.
Accès restreint par comptes individuels. Les contenus sont isolés par groupe actif ; le référentiel de
morceaux est géré par tout membre du groupe actif. Chaque groupe a ses propres administrateurs
(`user_groups.role`), qui gèrent ses membres, son nom (et son nom court), son logo, sa photo, son visuel et ses liens (YouTube, Facebook,
Instagram) et la suppression du contenu d'autrui — le logo est public, image d'aperçu des liens
d'écoute ; les admins
globaux (`users.role`) gèrent en plus les comptes et les groupes eux-mêmes. Voir « Rôles et droits ».

## Références
- Schéma SQL complet : @schema.sql
- Conventions et architecture : @docs/conventions.md
- Comportements attendus par feature : @docs/features.md
- Règles spécifiques aux routes API : @src/routes/api/CLAUDE.md

## Stack
- SvelteKit (TypeScript), Node adapter (`@sveltejs/adapter-node`)
- PostgreSQL 16 via `postgres.js` — SQL brut, pas d'ORM
- Fichiers audio locaux dans `/data/audio/` (volume Docker)
- `ffmpeg` pour conversion et traitement audio
- WaveSurfer.js pour le lecteur
- Cookie signé pour l'auth, mots de passe individuels hashés en base
- Docker Compose (app + postgres + caddy) avec HTTPS automatique

## Commandes
```bash
npm run dev                          # dev local
docker compose up --build            # stack complète
docker compose logs -f app           # logs app
docker compose exec db psql -U band -d bandapp   # accès BDD
docker compose up --build app        # rebuild app seule
scripts/prod-to-dev.sh               # base et audio de prod → dev (PROD_SSH dans .env ; audio
                                     # dans data/audio-prod/, jamais data/audio/, suivi par git)
scripts/backup-prod.sh               # sauvegarde de la prod sur cette machine (--activer, --etat,
                                     # --tester) ; voir « Sauvegardes » dans deploy.md

# Appliquer une migration (dev et prod — même commande)
docker compose exec -T db psql -U band -d bandapp < migrations/006_calendar.sql
# Remplacer le nom du fichier par la migration à appliquer.
# Les migrations sont cumulatives et numérotées ; les appliquer dans l'ordre.
```

IMPORTANT (Claude) : dès qu'un changement ajoute un fichier dans `migrations/` ou modifie
`schema.sql`, avertir explicitement l'utilisateur qu'une migration doit être appliquée en
déploiement (dev et prod), avec la commande exacte à lancer. Ne jamais laisser deviner.

## Variables d'environnement (.env, ne jamais commiter)
```
DATABASE_URL=postgresql://band:secret@db:5432/bandapp
AUDIO_DIR=/data/audio
AUTH_SECRET=chaine_aleatoire_pour_cookies
PUBLIC_SHARE_ORIGIN=https://domaine-public.exemple   # domaine des liens d'écoute, voir deploy.md
SMTP_HOST= / SMTP_PORT= / SMTP_USER= / SMTP_PASSWORD=   # envoi des e-mails, voir deploy.md
NODE_ENV=production
```

## Règles absolues
- IMPORTANT : ne jamais charger un fichier audio en mémoire Node entièrement
- IMPORTANT : le calcul du `take` doit se faire dans une transaction
- IMPORTANT : les morceaux avec statut `abandonne` n'apparaissent pas dans le sélecteur d'upload
- IMPORTANT : un fichier déposé mais pas encore validé (import à découper) ne va JAMAIS dans
  `AUDIO_DIR` — ce dossier est celui des prises validées, exposé sous `/audio/`, où l'accès
  s'autorise par l'id de la prise. Un fichier que personne n'a validé n'y a pas d'identité et
  rien à y faire. Voir `src/lib/server/imports.ts`
- IMPORTANT : sur un import à découper, on analyse et on préécoute le proxy léger, mais le
  rendu final est TOUJOURS taillé dans l'original conservé — jamais dans le proxy
- IMPORTANT : toutes les données groupe-scopées doivent être filtrées par `locals.user.current_group_id`
- IMPORTANT : le groupe actif ne s'écrit qu'avec `setActiveGroupCookie`
  (`src/lib/server/group-scope.ts`) — jamais par un `cookies.set('band_group', …)` écrit à la
  main, dont les attributs finiraient par diverger d'un point d'écriture à l'autre
- IMPORTANT : une page de détail groupe-scopée appelle `retargetActiveGroup` avant son `404`,
  pour qu'un lien reçu visant un autre groupe du membre bascule au lieu d'échouer. La bascule
  n'écrit le cookie que sur une vraie navigation (`isDataRequest` faux) : les liens sont
  préchargés au survol, et un survol ne doit rien changer
- IMPORTANT : toute décision de droit passe par les helpers de `src/lib/types.ts`
  (`canManageGroup`, `canAssignGroupAdmin`, `canDeleteGroupContent`, `canSharePublicly`) — jamais par une
  comparaison de rôle écrite à la main, pour que l'écran et l'API appliquent la même règle
- IMPORTANT : les opérations sur les membres d'un groupe passent par `src/lib/server/groups.ts`,
  jamais par un `INSERT`/`UPDATE`/`DELETE` direct sur `user_groups`
- Ne jamais exposer de mot de passe ou hash de mot de passe dans le code client ou les logs
- IMPORTANT : `locals.user.role` est le rôle **effectif** : `user` tant que le mode admin est éteint,
  même pour un superadmin. C'est lui, par les helpers ci-dessus, qui décide des droits. Le rôle du
  compte (`granted_role`) ne sert qu'à proposer le mode admin, jamais à autoriser. Passer par
  `src/lib/server/admin-mode.ts`. Voir « Mode admin » dans docs/features.md
- IMPORTANT : une page de `/admin` vérifie le rôle dans son propre `load` : une requête de données
  peut la demander sans exécuter `admin/+layout.server.ts`
- IMPORTANT : le cookie `band_session` ne s'écrit qu'avec `setSessionCookie`
  (`src/lib/server/session.ts`) : il est lié au mot de passe du compte, et se repose quand celui-ci
  change. Une ressource d'un autre site se déclare dans `csp` (`svelte.config.js`), sinon le
  navigateur la bloque. Voir « Auth » dans docs/conventions.md
- IMPORTANT : un e-mail part par `sendMail` (`src/lib/server/mailer.ts`), qui n'envoie rien en dev : la
  base y est souvent une copie de la prod, avec les vraies adresses. `users.email` ne porte qu'une
  adresse **vérifiée**, passe par `src/lib/server/account-email.ts` et n'est jamais rendue à un autre que
  son propriétaire, admins compris (`has_email` leur suffit). Voir « Adresse e-mail du compte » dans
  docs/features.md
- IMPORTANT : une invitation à rejoindre un groupe passe par `src/lib/server/invitations.ts` : le jeton de
  `/invitation/[token]` crée un compte ou fait rejoindre un groupe, et ne vaut que tant que son auteur
  peut encore inviter. Seul un superadmin invite un admin de groupe. Voir « Invitations » dans docs/features.md
- Une page dont l'adresse porte un jeton répond `Referrer-Policy: strict-origin`, jamais `no-referrer`,
  qui ferait refuser tous les formulaires ouverts ensuite dans l'onglet, et `Cache-Control: no-store`
- Un mot de passe se remplace par `setPassword` (`src/lib/server/password.ts`), jamais par un `UPDATE`
- IMPORTANT : `/mot-de-passe-oublie` répond la même chose que le compte existe ou non, et AVANT de le
  chercher : attendre l'envoi dirait qui est inscrit. Passer par `src/lib/server/password-reset.ts`.
  Voir « Mot de passe oublié » dans docs/features.md
- `$lib/server/` ne doit jamais être importé dans un composant client
- WaveSurfer.js doit être importé dynamiquement (`import()`) — accès à `window`
- IMPORTANT : `/audio/` passe TOUJOURS par Node, qui vérifie la session et le groupe actif
  avant d'ouvrir le fichier. Caddy proxyfie ce chemin, il ne le sert pas : une règle
  `file_server` sur `AUDIO_DIR` rendrait chaque prise publiquement téléchargeable, hors
  authentification et hors cloisonnement par groupe. Voir `deploy.md`
- IMPORTANT : un commentaire porte sur UNE cible — une prise (`recording_id`) ou une
  setlist (`setlist_id`), jamais les deux ni aucune (contrainte `comments_target`). Tout
  code qui lit ou écrit un commentaire passe par `src/lib/server/comments.ts`
  (`commentsWithReactions`, `findCommentThread`, `commentThread`) : c'est la cible qui dit
  à quel groupe le commentaire appartient. Voir « Setlists » dans docs/features.md
- IMPORTANT : l'espace perso (`personal_recordings`) n'est PAS groupe-scopé : il appartient
  à son propriétaire, filtré par `user_id = locals.user.id` — admins compris, personne d'autre
  ne le lit. Ses fichiers sont dans `AUDIO_DIR/perso/`, servis par `/audio/perso/` (Node),
  qui n'ouvre qu'au propriétaire ou à un membre du groupe actif où l'enregistrement est
  publié. Passer par `src/lib/server/personal.ts`. Voir « Espace personnel » dans docs/features.md
- Un commentaire peut aussi viser une publication (`post_id`) : c'est la troisième cible de
  `comments_target`
- IMPORTANT : `/ecoute/[token]` est la SEULE porte de l'application ouverte sans compte vers
  du contenu (les logos de groupe, publics, sont une vitrine et non un contenu). Le jeton de l'URL est l'autorisation : il est retrouvé par son empreinte SHA-256
  (`share_links.token_hash`) et n'est relisible que chiffré par une clé dérivée
  d'`AUTH_SECRET` (`token_sealed`, jamais en clair en base), revérifié à chaque requête (page ET fichier audio), et tout ce
  qui franchit cette porte passe par `src/lib/server/share-links.ts`, qui décide seul de ce
  qui est exposé : fichier audio, titre, date, nom du groupe. Jamais commentaires, note ni
  participants. Voir « Lien d'écoute public » dans docs/features.md
- IMPORTANT : une prise au son amélioré (`recordings.enhanced_at`) a DEUX fichiers :
  `{id}.mp3` (la version améliorée, celle que tout joue) et `{id}.original.mp3`. Les
  fichiers d'une prise s'effacent par `removeRecordingFiles` (`src/lib/server/storage.ts`),
  jamais par un `unlink(audioPath(id))` qui laisserait l'original. Tout passe par
  `src/lib/server/audio-enhance.ts`. Voir « Amélioration du son d'une prise » dans docs/features.md
- IMPORTANT : un enregistrement recadré à l'envoi (`trim_start_s` renseigné) a TROIS fichiers :
  `{id}.mp3` (le passage écouté) et `{id}.head`, `{id}.tail` (`perso/{id}.…` pour un
  enregistrement perso), qui portent peut-être ce qu'on a voulu écarter : jamais servis, ni par
  `/audio/` ni par `/ecoute/`. Ils s'effacent avec `removeRecordingFiles` / `removePersonalFiles`,
  et se recollent par `src/lib/server/audio-trim.ts` (`canRestoreTrimmedAudio`). Voir « Rétablir un enregistrement recadré » dans docs/features.md
- La photo de profil (`user_avatars`) n'est ni publique ni groupe-scopée : la voient le
  compte, les membres d'un de ses groupes et les admins globaux. Passer par
  `src/lib/server/avatars.ts`, l'afficher par `Avatar.svelte`. Les instruments vivent sur
  l'appartenance (`user_groups.instruments`) et seul le membre les écrit, via
  `setMemberInstruments`. Voir « Profil d'un membre » dans docs/features.md
- Les préférences de notification (`user_groups.notification_prefs`) se lisent par
  `readNotificationPrefs` (`src/lib/notification-prefs.ts`) : une clé absente vaut « tout ».
  Elles filtrent le fan-out de `notifyGroup`, jamais les mentions. Seul le membre les écrit,
  via `setMemberNotificationPrefs`
- Un membre qui ne peut pas supprimer une prise la **demande** : une notification
  `deletion_request` au déposant et aux admins du groupe, rien d'autre en base. Passer par
  `src/lib/server/deletion-requests.ts`. Voir « Demande de suppression d'une prise » dans
  docs/features.md
- `/members/[id]` n'a pas de groupe propriétaire unique : sa bascule de groupe passe par
  `retargetActiveGroupToMember`, pas par `retargetActiveGroup`
- Les présences (« tu viens ? ») sont portées par l'événement d'agenda (`calendar_events`),
  jamais par la session, et passent par `src/lib/server/attendance.ts`. « Présent » dans
  un groupe signale « pris ce jour-là » dans les autres, déduit à la lecture (`listBusyDays`), sans
  jamais rendre le groupe ni l'événement. Une indisponibilité
  ne répond pas à la place du membre. La notification `attendance` n'est pas désactivable,
  comme une mention. Voir « Présences » dans docs/features.md
- Le programme de travail d'une date (`event_program_songs`) est porté par l'événement d'agenda,
  comme les présences, et passe par `src/lib/server/event-program.ts`. Reprendre une setlist le
  copie, sans lien gardé. Voir « Programme de travail » dans docs/features.md
- Une activité se crée par `createActivity` (`src/lib/server/create-activity.ts`), que partagent
  `POST /api/agenda` et `POST /api/sessions`, et à l'écran par `NewDateForm.svelte`, jamais par un
  second formulaire. Une date à venir n'a pas de session avant sa première prise, une date passée
  l'a tout de suite. Voir « Agenda : liste et calendrier » dans docs/features.md
- Une écoute de prise se compte dans le navigateur (`ListenMeter`, `src/lib/listen-meter.ts`,
  branché sur le lecteur partagé), jamais dans `/audio/` : les requêtes par plages et le
  préchargement n'y disent rien de ce qui a été entendu. Une ligne par membre, prise et jour,
  qui compte ses lectures (`plays`), via `src/lib/server/listens.ts`. Le groupe n'en voit que le nombre, les noms restent dans
  `/group/listens`, pour l'admin du groupe. Voir « Écoutes d'une prise » dans docs/features.md
- Le tempo d'un morceau tient en trois champs solidaires (`tempo_kind`, `tempo_bpm`, `tempo_count`) : les lire par
  `parseSongTempo` et les afficher par `songTempoLabel` (`src/lib/tempo.ts`), jamais `tempo_bpm` seul. Le tempo mesuré
  d'une prise (`tempo_analysis`) n'est écrit que par `scripts/music/tempo.mjs`. Voir « Tempo d'un morceau et de ses
  prises » dans docs/features.md
- Lancer des analyses en nombre (admin) passe par `src/lib/server/analyses.ts` (`analysis_batches`), une prise à la fois dans la file
  commune, jamais par une boucle à part : les demandes des membres passent entre deux. L'admin d'un groupe y passe par `launchForGroup`,
  jamais par `launchAnalyses`, qui ne vérifie pas le groupe. Voir « Analyses des prises » dans docs/features.md
- Les accords entendus dans une prise (`recording_chords`) ne sont écrits que par `scripts/music/chords.mjs`, et ne
  touchent jamais à la fiche ni à la feuille du morceau. Voir « Accords d'une prise » dans docs/features.md
- La grille d'une prise a deux moitiés qui ne se mélangent pas : l'analyse propose (`recording_grid_runs`, par
  `scripts/music/harmony.py`), les membres enregistrent (`recording_grids`). Une analyse ne remplace jamais une grille
  enregistrée, une section qu'elle propose reste `suggested` jusqu'à ce qu'un membre la valide (`confirmParts`), et un enregistrement porte la révision attendue (`409` sinon). Passer par
  `src/lib/server/recording-grids.ts` ; toute retouche par `src/lib/recording-grid.ts`. Voir « Grille d'une prise » dans
  docs/features.md
- Les pistes séparées d'une prise (`recording_stems`, fichiers `{id}.stem-….mp3`) passent par `src/lib/server/recording-stems.ts`,
  jamais servies par `/audio/` ; elles s'effacent avec `removeRecordingFiles`. L'encodage de `scripts/music/separate.py` et le découpage
  de `src/lib/stems.ts` vont ensemble. Un instrument qui ne joue pas (`absent`) n'a pas de réglage : sa piste suit les autres, par `gainsOf`. Voir « Pistes séparées d'une prise » dans docs/features.md
- La grille de référence d'un morceau (`song_grids`) est une copie, en mesures et en temps, jamais en secondes : aucune analyse
  ne l'écrit, corriger la prise d'origine ne la change pas. « Ce qu'on joue » (`src/lib/takes-grid.ts`, `src/lib/server/song-takes.ts`) la propose d'après
  toutes les prises ; un membre la valide. Passer par `src/lib/server/song-grids.ts` ; comparer par
  `compareGrids` (`src/lib/song-grid.ts`). Voir « Grille de référence d'un morceau » dans docs/features.md
- La grille de référence (ce que le groupe a décidé) et la feuille de répétition (ce qu'il lit) restent deux choses : aucune ne se récrit
  d'après l'autre sans un membre. Leurs écarts se calculent par `sheetGaps` (`src/lib/sheet-reference.ts`) et se reprennent par `setBars`,
  enregistrés par `rewriteSheet` (`src/lib/sheet-edit.ts`). Voir « La référence et la feuille de répétition » dans docs/features.md
- IMPORTANT : une feuille de répétition s'enregistre par `saveScoreDocument` (`src/lib/server/score-documents.ts`), jamais par un `UPDATE` :
  c'est lui qui garde la version remplacée et refuse d'écraser celle d'un autre. Les paroles et les accords d'un morceau n'existent que là ; hors de sa
  page, ils se lisent par `SheetText.svelte`. `songs.lyrics` ne se lit ni ne s'écrit plus. Voir « Feuille de répétition » dans docs/features.md
- Choisir un accord dans la feuille (« Corriger » de l'écran « Jouer ») écrit la feuille par `rewriteSheet`, puis le décide par `decideInSheet`
  (`src/lib/server/sheet-choices.ts`). Une mesure `open` de `song_grids` est recopiée de la feuille, jamais décidée : tout code qui lit la
  référence comme un choix du groupe l'écarte. Voir « Corriger » dans docs/features.md
- L'écran « Jouer » (`/songs/[id]/jouer`), avec une prise ou sans, n'a rien en base : le texte est la feuille de répétition écrite en mesures, lue par
  `readMeasuredSheet` (`src/lib/measured-sheet.ts`), le temps vient de la grille de la prise, par `followTake` (`src/lib/practice.ts`). La page d'une prise la suit de même (`TakeSheet.svelte`) ; les deux la dessinent par `PlayedSheet.svelte`.
  Jamais de temps de paroles enregistré à part. Un accord d'une feuille se corrige par `correctChord`
  (`src/lib/chord-correction.ts`), ses paroles se décalent d'une mesure à l'autre par `shiftLine` (`src/lib/line-shift.ts`), qui ne touche jamais
  à la musique, jamais par un remplacement de texte. Voir « Jouer un morceau » dans docs/features.md
- Une annonce en bandeau se déclare dans `ANNOUNCEMENTS` (`src/lib/server/announcements.ts`),
  jamais en base ni par un bandeau écrit à la main dans le layout. Son `id` ne se réutilise
  pas : c'est lui que mémorise la fermeture, par compte. Voir « Annonces » dans docs/features.md
- Le bilan de l'année (`/bilan/[annee]`) traverse tous les groupes du membre : filtré par ses appartenances, jamais par le groupe actif, il passe
  par `src/lib/server/year-review.ts`. L'image et la vidéo à partager ne portent ni nom de membre, ni commentaire, ni son, ni photo (sauf en deux encres dans la vidéo, si le membre le coche). Voir « Bilan de l'année » dans
  docs/features.md
- Une prise peut n'avoir qu'une vidéo YouTube, sans fichier : tout code qui touche à `AUDIO_DIR`,
  au lecteur audio partagé ou aux playlists vérifie `file_path IS NOT NULL`. Voir « Prises vidéo
  YouTube » dans docs/features.md

## Rôles et droits

Deux axes indépendants, à ne pas confondre :

| Colonne | Valeurs | Portée |
|---|---|---|
| `users.role` | `user` / `admin` / `superadmin` | toute la plateforme |
| `user_groups.role` | `member` / `admin` | un groupe donné |

- **member** — tout le contenu de son groupe actif : sessions, prises, morceaux, playlists,
  setlists, publications, commentaires, agenda. Crée et révoque les liens d'écoute publics
  des prises du groupe (`canSharePublicly`) ; ceux de son espace perso, lui seul. Ne supprime que les sessions, les prises,
  les playlists, les setlists et les publications dont il est l'auteur. Seul à voir son espace perso.
  Quitte un groupe de lui-même, sauf s'il en est le dernier membre ou le seul admin (`leaveGroup`).
- **admin de groupe** — en plus, sur SON groupe : inviter (par e-mail), ajouter et retirer des membres, renommer le
  groupe, changer son logo, sa photo, son visuel et ses liens réseaux, voir qui a écouté les prises, lancer les
  analyses qui leur manquent, supprimer les
  sessions, prises, playlists, setlists et publications créées par d'autres.
- **admin global** — tout ce qui précède sur tous les groupes, plus la création de groupes
  et la gestion des comptes `user`.
- **superadmin** — en plus, seul à pouvoir gérer les comptes `admin`/`superadmin`, à attribuer
  ou retirer le rôle d'admin de groupe, et à **supprimer un groupe**.

Les droits d'un admin global et du superadmin ne valent que **mode admin activé** (code à 6 chiffres,
30 minutes) ; le reste du temps, ils sont de simples membres. L'admin de groupe n'est pas concerné.

Le rôle d'admin de groupe s'attribue depuis `/admin/groups/[id]` (superadmin uniquement).
Un admin de groupe gère son groupe depuis `/group`, sans accès à `/admin`.

La suppression d'un groupe vit dans la « zone dangereuse » en bas de `/admin/groups/[id]` :
sauvegarde à télécharger d'abord (archive JSON du groupe ou dump SQL complet), impact chiffré
affiché, saisie du nom exigée, puis cascade complète (contenu + fichiers audio). Irréversible.

## Navigation
```
/                   tableau de bord : prochaine activité en grand (action selon le moment),
                    dernière session à réécouter, ce qui attend le membre, 3 lignes d'activité
/fil                fil d'actualité complet du groupe actif, par pages
/sessions           agenda, vue Liste : activités à venir, sessions passées ; `?nouvelle` ouvre
                    le formulaire « Nouvelle date »
/sessions/[id]      détail session → morceaux groupés → prises
/songs              liste + gestion du référentiel de morceaux (tout membre du groupe actif)
/songs/[id]         un morceau : ses prises toutes sessions confondues, sa feuille de répétition (`#feuille` : lecture,
                    grille d'après les prises, partitions PDF), sa fiche
/songs/[id]/partition  atelier de la feuille (`?modifier`) ; sans ce paramètre, mène à `#feuille`
/songs/[id]/jouer   la feuille en pleine fenêtre : elle suit une prise (`?prise=`), ou avance au tempo
/recording/[id]     lecteur waveform + commentaires (`?t=1:23` ouvre au repère,
                    `#comment-<id>` cible un commentaire, `?depuis=morceau` : ouverte
                    depuis le morceau, y revient et parcourt ses prises)
/playlists          liste des playlists + création
/playlists/[id]     lecture en continu d'une playlist
/setlists           liste des setlists + création
/setlists/[id]      programme d'une setlist : morceaux ordonnés, durée totale, commentaires
/upload             formulaire d'upload (fichier audio ou vidéo YouTube)
/record             enregistrement en direct (micro, interface audio), classé après coup
/decoupe/[id]       découpe automatique d'un enregistrement long sur les blancs
/profile            infos du compte connecté : photo, adresse e-mail, instruments et notifications
                    par groupe, mot de passe
/verifier-email/[token]  confirmation d'une adresse e-mail, par le lien reçu
/plus               ce que la barre d'onglets (téléphone) et le rail (tablette) ne portent pas :
                    sections secondaires (fil en tête), autres groupes, compte, pages légales
/members/[id]       un membre du groupe actif : photo, instruments, ses prises, commentaires,
                    publications et indisponibilités à venir dans ce groupe
/group              infos + membres du groupe actif (consultation pour tout membre,
                    gestion des membres, du nom, du logo, de la photo, du visuel et des liens pour l'admin du groupe)
/group/listens      qui a écouté les prises du groupe actif (admin du groupe)
/group/analyses     analyses et pistes séparées des prises du groupe actif : faites, manquantes, à lancer (admin du groupe)
/admin/users        gestion des comptes
/admin/groups       gestion des groupes et membres
/admin/analyses     analyses des prises : faites et manquantes par groupe, morceau (`?groupe=`) et prise (`&morceau=`), en cours,
                    à lancer maintenant ou plus tard, avec une priorité (admin global)
/admin/settings     formats audio acceptés à l'import (admin global)
/mode-admin         activation du mode admin par un code à 6 chiffres (admins globaux)
/admin/partition    laboratoire des feuilles de répétition (superadmin, prototype)
/agenda             agenda, vue Calendrier : le mois du groupe, indisponibilités comprises ;
                    `?vue=semaine` ou `?vue=jour` (avec `&date=`) pour la grille horaire
/perso              espace personnel : enregistrements à soi, non partagés + publication
                    (un enregistrement s'y classe après coup en prise d'une session)
/perso/[id]         un enregistrement perso : lecteur, titre, note, publications
/posts/[id]         une publication dans le groupe : lecteur ou suggestion + commentaires
/ecoute/[token]     écoute publique d'un enregistrement, sans compte (lien à jeton)
/accueil            page d'accueil publique (aussi sur `/` hors connexion)
/login              connexion
/mot-de-passe-oublie demande d'un lien par e-mail (publique)
/reinitialiser/[token]  choix d'un nouveau mot de passe, par le lien reçu (publique)
/invitation/[token] rejoindre un groupe par le lien reçu, en créant son compte ou avec le sien (publique)
/nouveautes         journal des nouveautés (CHANGELOG.md) ; un bandeau annonce les versions
                    sorties depuis la dernière visite
/bilan/[annee]      bilan de l'année du membre connecté, tous ses groupes réunis ; image ou vidéo à partager
/mentions-legales   mentions légales (publique)
/confidentialite    politique de confidentialité et cookies (publique)
```

Les pages de contenu sont des permaliens destinés à être partagés entre membres : la
destination survit à la connexion (`?redirectTo=`) et un lien vers un autre de ses groupes
bascule le groupe actif au lieu de répondre « introuvable ». Voir « Partager un lien vers du
contenu » dans docs/features.md.

La navigation change avec la largeur — barre latérale (ordinateur), rail d'icônes
(tablette), barre d'onglets et page « Plus » (téléphone) —, toutes les créations passent
par « + Ajouter ». Voir « Navigation » dans docs/features.md.

Les notifications d'activité n'ont pas de route : elles vivent dans la cloche de la barre
du haut, alimentée par `src/lib/server/notifications.ts`, et se règlent par groupe dans
`/profile`. Voir « Notifications d'activité »
dans docs/features.md.

## Non implémenté — ne pas inventer
- Notifications email (les notifications d'activité, elles, existent — voir docs/features.md). Seuls
  partent les e-mails du compte — confirmer une adresse, choisir un nouveau mot de passe, prévenir que
  l'un ou l'autre a changé —, et les invitations à rejoindre un groupe
- Inscription libre, création d'un groupe par un nouveau venu, paiement : on entre par une invitation, ou
  par un compte qu'ouvre un admin
- Purge / archivage des notifications
- Pagination (à faire quand > 50 éléments) — seul le fil d'actualité (`/fil`) est paginé,
  par curseur : voir « Fil d'actualité » dans docs/features.md
- Tests automatisés couvrant l'application : seuls quelques modules purs sont testés
  (`tests/` : éditeur ABC, ChordPro, chaîne d'amélioration du son, courbes et profil de son
  mode expert, reconnexion audio, coupe
  d'un mp3, périodes et grille horaire du calendrier, segments d'un fichier recadré, seuil d'une écoute, durée cumulée d'une setlist, sens d'un changement de page, adresse e-mail et textes des e-mails, tempo d'un morceau, accords d'une prise, pistes séparées, grille d'une prise, comparaison avec la grille de référence, grille commune aux prises, feuille en mesures, paroles posées sur une grille, paroles décalées, écarts entre feuille et référence, choix dans la feuille, lancement d'analyses, versions d'une feuille, positions de guitare, texte ajusté à un cadre, bilan de l'année, vidéo rangée en MP4, images d'une vidéo envoyées au serveur),
  lancés par `pnpm test`. Ni routes, ni composants, ni SQL
- Accords au-delà du majeur, du mineur, du diminué et de la quinte (septièmes, sus, renversements), correction à la main des accords entendus,
  feuille de répétition remplie d'office : non. La correction se fait dans la grille. Voir « Accords d'une prise » dans docs/features.md
- Grille d'une prise : sections acquises sans validation, noms tirés des paroles ou de la feuille, accords séparés par instrument, analyse d'un enregistrement perso,
  accords repris d'une prise à l'autre (seules les sections de la référence se reportent, à valider), barres corrigées ou choix gardés en cours de route sur la page du morceau, grille écrite collée depuis un texte : non. Voir « Grille d'une prise » dans docs/features.md
- Paroles placées à l'écoute : non, leur place dans une feuille est estimée (`src/lib/lyric-placement.ts`), à relire. Voir « Commencer une feuille » dans docs/features.md
- Écran « Jouer » : mots des paroles ou mesures corrigés sur la page, pistes séparées réglées là : non. Voir
  « Jouer un morceau » dans docs/features.md
- Pistes séparées : séparation d'office de toutes les prises, plus de quatre pistes (guitare et piano à part), réglages gardés ou partagés,
  enregistrement perso, lien d'écoute public : non. Voir « Pistes séparées d'une prise » dans docs/features.md
- Autres outils d'amélioration audio (fondus, déclippage) : seules la découpe sur les
  blancs, la recopie d'un canal muet et l'amélioration du son d'une prise (loudness,
  égalisation dosée sur l'équilibre aigus / grave, grave allégé, et en mode expert le
  débruitage et le réglage fin de chaque étage) existent — voir docs/features.md. Pas
  d'amélioration sur un enregistrement perso
- Débruitage **proposé** par le module, ou réglé hors du mode expert : non. Il n'existe
  qu'en mode expert, jamais d'office — le bruit de fond ne se mesure que sur une prise qui
  a des blancs, et aucun réglage n'a encore été retenu à l'oreille. Un son trop brillant
  n'est pas détecté non plus : il se corrige à la main, en mode expert
- Écoute en direct des réglages de l'amélioration du son (Web Audio) : non. Les curseurs du
  mode expert montrent leur effet par des graphiques, mais le son s'écoute après un rendu
  (« Préparer ») : un aperçu dans le navigateur ne sonnerait pas comme le rendu de ffmpeg,
  et le débruitage ne s'y ferait pas. Hors du mode expert, les paliers (égalisation aucune /
  douce / franche, grave allégé / tel quel / renforcé, compression oui / non) restent ce que
  l'oreille distingue
- Égalisation séparée par zone (médium creusé / aigus éclaircis) **dans les paliers** :
  écartée après écoute. À volume égal, creuser le carton ou éclaircir donnaient presque le
  même résultat — la compensation de volume remonte les aigus dans les deux cas. Un seul
  réglage d'égalisation suffit ; seul le grave, qui s'entendait, a son choix à part. Le mode
  expert, lui, règle chaque bande
- Score de confiance par coupure, et seuil de silence déduit du bruit de fond : différés
  volontairement, ils se règlent sur des fichiers réels et non a priori
- Waveform zoomable avec marqueurs déplaçables : la retouche des bornes se fait au clavier
  et au bouton (±0,5 s / ±5 s, couper, fusionner)
- Durée de conservation du passage écarté par un recadrage : pas de limite pour l'instant, il
  part avec la prise ou l'enregistrement. À reconsidérer si un passage retiré exprès doit
  pouvoir disparaître sans supprimer la prise. Recadré puis découpé, il suit la rétention des
  imports (7 jours) : choix assumé, la découpe se trie sur le moment
- Recherche full-text
- PWA : ni manifeste, ni service worker, ni installation sur l'écran d'accueil. Écarté
  volontairement — le gain se limite à une icône et à la barre d'adresse en moins, et rien
  là-dedans ne rend l'enregistrement plus fiable
- Contrôles de l'enregistrement sur l'écran verrouillé d'un téléphone : impossible depuis
  une page web. La Media Session API ne s'attache qu'à une lecture audible, et sur iOS le
  verrouillage suspend la page, donc l'enregistrement s'arrête. C'est le Wake Lock qui
  répond au besoin — voir « Enregistrement en direct » dans docs/features.md
- Partage hors du groupe au-delà d'un fichier audio : le seul contenu ouvert sans compte est
  la piste audio d'une prise ou d'un enregistrement perso, par lien d'écoute (`/ecoute/`).
  Ni commentaires, ni setlists, ni sessions, ni vidéo seule — voir « Lien d'écoute public »
  dans docs/features.md
