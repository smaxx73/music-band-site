# Conventions routes API

## Verbes HTTP
- `GET`    → lecture, paginé si liste (`?limit=20&offset=0`)
- `POST`   → création, retourne l'objet créé avec son `id`
- `PATCH`  → modification partielle, retourne l'objet mis à jour
- `DELETE` → suppression, retourne `{ success: true }`

## Erreurs
Toujours retourner une erreur structurée avec le bon status HTTP :
```typescript
return json({ error: "message lisible" }, { status: 400 })
```

## Validation
Toujours valider les inputs côté serveur avant toute requête SQL.
Ne jamais faire confiance aux données du body sans vérification.

## Structure des routes
```
api/upload/+server.ts
api/imports/+server.ts
api/imports/music/+server.ts
api/imports/[id]/+server.ts
api/imports/[id]/audio/+server.ts
api/imports/[id]/music/+server.ts
api/imports/[id]/split/+server.ts
api/imports/[id]/redo/+server.ts
api/sessions/+server.ts
api/sessions/[id]/+server.ts
api/sessions/[id]/reorder/+server.ts
api/sessions/[id]/photo/+server.ts
api/songs/+server.ts
api/songs/[id]/+server.ts
api/songs/[id]/cover/+server.ts
api/songs/[id]/grid/+server.ts
api/songs/[id]/takes-grid/+server.ts
api/songs/[id]/sheet-choices/+server.ts
api/songs/[id]/attachments/+server.ts
api/songs/[id]/attachments/[attachmentId]/+server.ts
api/score-documents/+server.ts
api/score-documents/[id]/+server.ts
api/score-documents/[id]/originals/[blockId]/+server.ts
api/score-documents/[id]/revisions/+server.ts
api/score-documents/[id]/revisions/[revision]/+server.ts
api/places/+server.ts
api/places/addresses/+server.ts
api/catalog/search/+server.ts
api/catalog/tracks/[id]/+server.ts
api/recordings/[id]/+server.ts
api/recordings/[id]/peaks/+server.ts
api/recordings/[id]/enhance/+server.ts
api/recordings/[id]/enhance/preview/+server.ts
api/recordings/[id]/enhance/audio/+server.ts
api/recordings/[id]/trim/+server.ts
api/recordings/[id]/grid/+server.ts
api/recordings/[id]/grid/runs/+server.ts
api/recordings/[id]/grid/runs/[runId]/+server.ts
api/recordings/[id]/grid/revisions/+server.ts
api/recordings/[id]/grid/revisions/[revision]/+server.ts
api/recordings/[id]/sheet/+server.ts
api/recordings/[id]/stems/+server.ts
api/recordings/[id]/stems/[stem]/+server.ts
api/recordings/[id]/listens/+server.ts
api/recordings/[id]/deletion-request/+server.ts
api/youtube/+server.ts
api/comments/+server.ts
api/comments/[id]/+server.ts
api/comments/[id]/reactions/+server.ts
api/notifications/+server.ts
api/notifications/[id]/+server.ts
api/playlists/+server.ts
api/playlists/[id]/+server.ts
api/playlists/[id]/items/+server.ts
api/playlists/[id]/items/[itemId]/+server.ts
api/setlists/+server.ts
api/setlists/[id]/+server.ts
api/setlists/[id]/photo/+server.ts
api/setlists/[id]/items/+server.ts
api/setlists/[id]/items/[itemId]/+server.ts
api/personal/+server.ts
api/personal/youtube/+server.ts
api/personal/[id]/+server.ts
api/personal/[id]/take/+server.ts
api/personal/[id]/trim/+server.ts
api/posts/+server.ts
api/posts/[id]/+server.ts
api/posts/[id]/song/+server.ts
api/posts/[id]/reactions/+server.ts
api/feed/+server.ts
api/share-links/+server.ts
api/share-links/[id]/+server.ts
api/announcements/[id]/dismissal/+server.ts
api/agenda/+server.ts
api/agenda/busy-days/+server.ts
api/agenda/[id]/+server.ts
api/agenda/[id]/attendance/+server.ts
api/agenda/[id]/attendance/remind/+server.ts
api/groups/+server.ts
api/groups/[id]/+server.ts
api/groups/[id]/export/+server.ts
api/groups/[id]/logo/+server.ts
api/groups/[id]/photo/+server.ts
api/groups/[id]/members/+server.ts
api/groups/[id]/members/[userId]/+server.ts
api/groups/switch/+server.ts
api/admin/backup/+server.ts
api/admin/stats/+server.ts
api/users/[id]/avatar/+server.ts
api/year-review/photos/[sessionId]/+server.ts
api/year-review/covers/[songId]/+server.ts
api/year-review/extracts/[groupId]/+server.ts
api/year-review/video/+server.ts
```

## Auth
Toutes les routes API vérifient le cookie `band_session`.
Si absent → `return json({ error: "Non autorisé" }, { status: 401 })`
Seule exception : `GET /api/groups/[id]/logo`, public (voir plus bas).
Les routes qui manipulent du contenu partagé vérifient aussi `locals.user.current_group_id`.

Deux niveaux de droits au-delà de l'authentification :
- **admin global** (`isAdmin(locals.user.role)`) → création/suppression de groupes, comptes,
  sauvegardes, statistiques. `role` est le rôle effectif : `user` hors du mode admin, d'où un `403`
- **admin du groupe visé** (`canManageGroup(locals.user, groupId)`) → membres, nom, logo, liens
  et lieux du groupe, suppression du contenu d'autrui. Vrai aussi pour un admin global.
  `PATCH /api/groups/[id]` accepte `name`, `short_name` (16 caractères au plus, vide ou `null` = retiré), `youtube_url`, `facebook_url`, `instagram_url`
  (chaîne vide ou `null` = lien retiré). `POST /api/groups/[id]/logo` (multipart, champ `logo`)
  crée ou remplace le logo, `DELETE` le retire ; `GET` le sert **publiquement**, sans
  cookie — seule route de `api/` ouverte sans compte : c'est l'image d'aperçu des liens
  d'écoute. `?size=thumb` sert la miniature JPEG 512 px (`getGroupLogoThumbnail`).
  `GET /api/groups/[id]/photo` sert la photo du groupe à ses **seuls membres** (`canViewGroup`,
  `404` sinon) ; son dépôt et son retrait sont des actions de `/group` (`uploadPhoto`,
  `removePhoto`), par `setGroupPhoto` et `removeGroupPhoto`. Le visuel d'un groupe sans photo
  (`emblem`) se choisit de même par une action de `/group` (`setEmblem`), par `setGroupEmblem`.
- **superadmin** (`canDeleteGroup`) → suppression et export d'un groupe.
  `DELETE /api/groups/[id]` exige en plus `?confirm=<nom exact du groupe>` et supprime tout
  le contenu en cascade ; `GET /api/groups/[id]/export` en fournit l'archive JSON préalable.
  Une archive ne contient jamais de `password_hash`.

`DELETE /api/groups/[id]/members/[userId]?revoke_links=true` révoque en plus, dans la même transaction,
les liens d'écoute publics que ce membre a créés vers les prises du groupe ; sans lui, ils restent.

Les routes **`api/admin/`** sont réservées aux admins globaux (`isAdmin`, `403` sinon) :
`GET /api/admin/backup` rend le dump `pg_dump` complet, `GET /api/admin/stats` les compteurs
du groupe actif et le volume audio. `GET /api/recordings/[id]/peaks` rend la forme d'onde
d'une prise du groupe actif (`400` sans piste audio), calculée une fois par ffmpeg et gardée
à côté du mp3 (`src/lib/server/peaks.ts`).

Les **imports** (`api/imports/`) sont la zone de transit des outils audio d'après upload :
un fichier déposé qui n'est pas encore devenu des prises. Ils font exception au scope de
groupe seul — un import est **personnel** : le filtre `user_id = locals.user.id` s'ajoute
au groupe (ou le remplace pour un import destiné à l'espace perso), et l'import d'un autre
répond `404`. Rien n'y est publié, personne d'autre n'a
à le voir. Passer par `src/lib/server/imports.ts`, jamais par un SQL direct.
`POST /api/imports` (multipart, champs `audio` + `session_id`) dépose le fichier : l'original
est conservé tel quel et un proxy léger est fabriqué pour le travail. `trim_start` et `trim_end`
n'y coupent rien : les bornes sont retenues, et `GET /api/imports/[id]` marque `outside_trim` les
segments qui en sortent, que l'écran propose écartés (`splitAtTrim`). Avec `destination=perso`
(sans `session_id`, sans groupe actif requis), l'import vise l'espace perso : `group_id` NULL,
visible de son déposant quel que soit le groupe actif, et `/split` y prend
`{ segments: [{ start_s, end_s, title }] }` pour créer des `personal_recordings` au lieu de prises ;
`GET /api/imports/[id]` relance la détection des blancs
(`?threshold_db=&min_silence_s=&min_segment_s=&pad_s=`, bornés côté serveur par
`normalizeParams`, qui retombe sur les défauts pour tout paramètre absent) ; `GET /api/imports/[id]/audio` sert le **proxy**
pour la pré-écoute, toujours par Node ; `POST /api/imports/[id]/split`
(`{ session_id, segments: [{ start_s, end_s, song_id }] }`) taille les extraits dans
l'**original**, crée les prises et consomme l'import **sans détruire l'original** ; `POST /api/imports/[id]/redo` rouvre une découpe
validée tant que l'original est en rétention (7 jours) — les prises déjà créées ne sont pas
touchées ; `DELETE /api/imports/[id]` l'abandonne et purge tout, y compris après validation.
Une découpe déjà validée répond `409` à `/split` et `404` aux routes d'analyse tant qu'elle
n'a pas été reprise.

Une prise a une **piste audio** (`file_path`), une **vidéo YouTube** (`youtube_video_id`,
`youtube_title`), ou les deux. `POST /api/youtube` (`{ session_id, song_id, video_url, duration_s? }`)
crée une prise vidéo seule ; `POST /api/upload` accepte un champ multipart `youtube_url` pour
rattacher la vidéo à la piste audio envoyée. Les deux passent par `resolveYouTubeVideo`
(`src/lib/server/youtube.ts`) : lien reconnu, vidéo lisible, `409` si déjà dans le groupe. Toute
route qui touche à `AUDIO_DIR` (peaks, suppression, volume, manifeste) filtre sur
`file_path IS NOT NULL` ; une prise sans piste audio ne va jamais dans une playlist (`400`).

L'**amélioration du son** d'une prise (`api/recordings/[id]/enhance`) est groupe-scopée,
ouverte à tout membre du groupe actif, comme la note : elle se défait. `GET` mesure
l'original (gardé ensuite dans `recordings.audio_analysis`) et rend un `EnhanceState` :
mesures, diagnostic, réglages proposés (`proposed`), état (`enhanced` avec ses réglages,
`previews` : réglages des aperçus déjà rendus, le plus récent d'abord) et `session` — les autres prises de la
session avec piste audio, et la dernière améliorée avec ses réglages, que l'écran reprend
et peut appliquer aux autres, une requête `POST .../enhance` par prise. Les réglages sont
`{ eq: 'none' | 'soft' | 'full', bass: 'cut' | 'none' | 'boost', compression: boolean }`
(`bass` absent — réglages gardés avant ce choix — vaut `boost` avec une égalisation,
`none` sans), avec en plus `expert` (facultatif) : les réglages fins du mode expert,
`{ denoise_db?, denoise_floor_db?, denoise_track?, highpass_hz?, mud_db?, presence_db?,
air_db?, bass_db?, ratio?, threshold_db?, attack_ms?, release_ms?, target_lufs?, limit_db? }`,
chacun dans les bornes d'`EXPERT_PARAMS` (`src/lib/audio-enhance.ts`) et ramené à son pas.
Le tout est validé par `parseEnhanceSettings` (`400` sinon — réglage inconnu ou hors bornes
compris), qui ne garde que les écarts aux paliers. `GET .../enhance?profile=1` ajoute à la
mesure le profil du fichier (`analysis.profile` : spectre, bruit de fond, répartition des
niveaux), calculé à la première demande puis gardé avec elle ; un débruitage sans seuil
donné le calcule aussi, pour en tirer le sien. `POST .../enhance/preview` (réglages en corps)
prépare la version améliorée hors d'`AUDIO_DIR` (`201`) — un aperçu par réglage, rien
n'est rendu deux fois —, `DELETE` les écarte tous ;
`GET .../enhance/audio?version=original|enhanced` sert l'une ou l'autre pour les comparer,
toujours par Node ; avant amélioration, `&settings=<clé>` (`settingsKey`) désigne l'aperçu
écouté. `POST .../enhance` (réglages en corps) garde l'aperçu de ces réglages — rendu
d'abord s'il n'existe pas, jamais un aperçu d'autres réglages — et enregistre les
réglages dans `recordings.enhancement` (`409` si déjà fait) ; `DELETE .../enhance`
rétablit l'original, et la version améliorée redevient un aperçu. Une prise sans
piste audio répond `400`, une prise quasi muette aussi à l'aperçu. Passer par
`src/lib/server/audio-enhance.ts`.

Un **recadrage** à l'envoi (`trim_start`, `trim_end` de `POST /api/upload` et
`POST /api/personal`) garde ce qu'il écarte à côté du mp3 et ses bornes réelles (`trim_start_s`,
`trim_end_s`). `DELETE /api/recordings/[id]/trim` le défait : réservé au déposant et aux admins
du groupe (`canRestoreTrimmedAudio`, `403` sinon), `409` si la prise n'est pas recadrée ou si
son son est amélioré. Les repères des commentaires sont décalés d'autant, la mesure est
effacée. `DELETE /api/personal/[id]/trim` fait de même pour le propriétaire seul (`404` sinon).
Passer par `src/lib/server/audio-trim.ts`.

La **grille** d'une prise (`api/recordings/[id]/grid`) est groupe-scopée, tout membre, sur une prise avec piste audio
(`400` sinon). `GET` rend un `GridState` (`src/lib/recording-grid-state.ts`) : grille enregistrée, dernière analyse, proposition,
et `stems_unused` si les pistes ont été séparées depuis cette analyse ; il ne lance rien. `POST .../runs` (`{ meter?, bpm? }`) demande une analyse : `202`, `200` si la même existe déjà, `409` si une
autre tourne. `GET .../runs/[runId]` la suit, `DELETE` l'arrête. `PATCH .../grid`
(`{ source_version, expected_revision, document, run_id? }`, révision `0` la première fois) enregistre ; `409` avec
`reason: 'revision'` et `state` si quelqu'un l'a fait entre-temps, `reason: 'source'` si le son a changé. `GET .../revisions`
et `.../revisions/[revision]` relisent les versions remplacées. Passer par `src/lib/server/recording-grids.ts`.

`GET /api/recordings/[id]/sheet`, mêmes droits, rend la **feuille** du morceau calée sur cette prise, `{ sheet, ready, timing }` : `sheet` est
`null` si elle n'est pas en mesures, `ready` faux tant que la prise n'a pas de grille. Ne lance rien. Passer par `src/lib/server/practice.ts`.

Les **pistes séparées** d'une prise (`api/recordings/[id]/stems`) suivent les mêmes droits que sa grille : tout membre, prise du groupe
actif avec piste audio. `GET` rend un `StemsState` (`src/lib/stems.ts`) et ne lance rien. `POST` demande la séparation : `202`, `200` si
elle est faite ou en route, `400` au-delà de 20 min. `DELETE` l'arrête ou efface les pistes. `GET .../stems/[stem]` (`vocals`, `drums`,
`bass`, `other`) sert une piste par plages, toujours par Node, `?v=` pour un cache long, `?download` pour le fichier à son nom ; `404`
tant qu'elle n'existe pas. `absent` nomme les pistes d'un instrument qui ne joue pas : à ne pas proposer, mais toujours servies, le lecteur
les joue avec les autres. Passer par `src/lib/server/recording-stems.ts`.

La **grille de référence** d'un morceau (`api/songs/[id]/grid`) est groupe-scopée. `GET` la rend (`SongReference`, `null` sans).
`POST` (`{ recording_id, revision }`) y copie la grille enregistrée de cette prise, tout membre : `404` si elle n'en a pas ou est
d'un autre morceau, `409` si sa révision a changé, `400` s'il reste des sections à valider. Ou, tirée
de plusieurs prises, `{ document, takes, replaces }` : la grille, le nombre de prises, et le `validated_at` de la référence qu'on voyait
(`null` sans), `409` si elle a changé. `DELETE` la retire
(`canDeleteGroupContent` sur qui l'a validée, `403` sinon). `GET /api/recordings/[id]/grid` la rend aussi (`reference`). Passer
par `src/lib/server/song-grids.ts`.

Les **choix dans la feuille** (`api/songs/[id]/sheet-choices`), tout membre. `GET` rend `{ revision, counted, choices }`, `null` sans feuille en
mesures, et ne lance aucune analyse. `POST` (`{ revision, bars }`) décide ce que la feuille dit dans ces mesures ; la feuille s'écrit avant, par
`PATCH /api/score-documents/[id]`. `409` si elle a changé, ou si les accords décidés lui ressemblent trop peu. Passer par
`src/lib/server/sheet-choices.ts`.

La **grille commune aux prises** d'un morceau (`api/songs/[id]/takes-grid`), tout membre. `GET` rend un `SongTakesState`
(`src/lib/recording-grid-state.ts`) et ne lance rien ; `?base=` choisit la prise qui donne la structure. `POST` analyse les prises qui
n'ont pas de grille (`202`, `200` si rien ne manque), `DELETE` l'arrête. Passer par `src/lib/server/song-takes.ts`.

Une **écoute** (`POST /api/recordings/[id]/listens`, sans corps) est envoyée par le lecteur
partagé quand 30 s d'une prise ont été lues (`src/lib/listen-meter.ts`). Tout membre, pour une
prise avec piste audio du groupe actif (`404` sinon) ; une ligne par membre, prise et jour,
chaque envoi du même jour y ajoute une lecture (`plays`). Passer par
`src/lib/server/listens.ts`.

Une **demande de suppression** (`api/recordings/[id]/deletion-request`) est faite par un membre
qui ne peut pas supprimer la prise lui-même (`400` sinon, via `canDeleteGroupContent`) ; prise
hors du groupe actif : `404`. `GET` rend `{ recipients: [{ id, display_name, is_uploader }],
requested_at }` (sa dernière demande, `null` sinon) ; `POST` (`{ reason? }`, 200 caractères au
plus, `400` au-delà) notifie `deletion_request` le déposant et les admins membres du groupe, en
remplaçant sa demande précédente, et répond `201` avec `{ recipients, requested_at }` — `409`
s'il n'y a personne pour la recevoir. Passer par `src/lib/server/deletion-requests.ts`.

La **pochette** d'un morceau (`api/songs/[id]/cover`) est groupe-scopée : tout membre du
groupe actif la dépose (`POST`, multipart, champ `cover`, 8 Mo au plus) ou la retire
(`DELETE`) ; `GET` la sert aux mêmes membres (`?size=thumb` pour la vignette, `?v=` pour
un cache long). Un morceau d'un autre groupe répond `404`. Passer par
`src/lib/server/song-covers.ts`. Le `POST` accepte aussi `{ deezer_track_id }` en JSON :
la pochette de l'album de ce titre, que le serveur va chercher chez Deezer — l'id seul,
jamais une URL venue du client.

Les **partitions PDF** d'un morceau (`api/songs/[id]/attachments`) sont groupe-scopées :
`GET` les liste (sans contenu), `POST` (multipart, un ou plusieurs champs `file`, 10 au plus,
20 Mo chacun, 50 Mo par envoi — `413` au-delà, `415` si un fichier n'est pas un PDF) les
dépose, tout membre du groupe actif, et répond `201` avec `{ attachments }`. Tous les
fichiers sont vérifiés avant d'en écrire un. `GET .../[attachmentId]` sert le PDF
(`?download` pour le télécharger sous son nom), `DELETE` le retire — déposant et admins du
groupe (`canDeleteGroupContent`, `403` sinon). Un morceau d'un autre groupe répond `404`.
Passer par `src/lib/server/song-attachments.ts`.

La **photo de bandeau** d'une session (`api/sessions/[id]/photo`) suit les mêmes règles que
la pochette : groupe-scopée, tout membre du groupe actif la dépose (`POST`, multipart, champ
`photo`, 8 Mo au plus, `veil` facultatif — réponse `{ session_id, photo_version, veil }`) ou
la retire (`DELETE`) ; `PATCH` (`{ veil }`) règle l'intensité du voile sombre, entier de 20 à
95 (`parseSessionPhotoVeil`, `src/lib/session-photo.ts`), sans changer la version de l'image ;
`GET` la sert aux mêmes membres (`?v=` pour un cache long). Une session d'un autre groupe
répond `404`. Passer par `src/lib/server/session-photos.ts`.

La **photo d'une setlist** (`api/setlists/[id]/photo`) suit exactement les mêmes règles (réponse
`{ setlist_id, photo_version, veil }`) ; `GET` accepte en plus `?size=thumb`, l'affiche 480 × 640.
Passer par `src/lib/server/setlist-photos.ts`.

La **photo de profil** (`GET /api/users/[id]/avatar`) n'est pas groupe-scopée : un compte
appartient à plusieurs groupes. La voient le compte lui-même, ceux qui partagent un de ses
groupes et les admins globaux ; hors de cette portée, `404`, comme une photo absente.
`?size=thumb` sert la vignette 96 px, `?v=` un cache long. Le dépôt et le retrait ne sont
pas des routes API : ce sont des actions de `/profile` (`uploadAvatar`, `removeAvatar`), sur
le seul compte connecté, comme `updateInstruments` pour les instruments d'un groupe.
Passer par `src/lib/server/avatars.ts`.

Le **bilan de l'année** (`api/year-review/`) n'est pas groupe-scopé non plus : il traverse tous les groupes du membre connecté, et c'est
l'appartenance au groupe de la ressource qui vaut droit (`404` sinon). `GET .../photos/[sessionId]` (`?size=strip` pour une bande légère),
`.../covers/[songId]` et `.../extracts/[groupId]?annee=`, l'extrait retenu pour ce groupe. Lecture seule. Passer par
`src/lib/server/year-review.ts`.
`POST .../video` assemble en MP4 les images dessinées par un navigateur qui ne sait pas encoder (`application/octet-stream`, format de
`src/lib/frame-pack.ts`, 80 Mo et 900 images au plus) et rend le fichier, sans rien garder : `413` trop lourd, `422` illisible, `429` au-delà de
12 par heure, `503` si trop attendent. Passer par `src/lib/server/review-video.ts`.

Les **lieux** (`api/places/`) sont groupe-scopés. Le lieu d'une session ou d'un événement
reste un texte (`location`) : l'étiquette d'un lieu du groupe (`group_places`, comparée sans
casse ni espaces de bord, dont l'adresse se relit en base), ou une adresse ponctuelle dont
les coordonnées accompagnent le texte. `POST /api/sessions`, `PATCH /api/sessions/[id]` et
`POST /api/agenda` acceptent donc `location_coords: { lat, lon } | null` (`parseCoords`,
`400` si mal formé) ; au `PATCH`, changer `location` sans coordonnées les efface, et
l'événement lié à une session les reprend. `GET /api/places` rend
`{ places: [{ id, label, address: { label, lat, lon } | null, uses }] }` à tout membre, les
plus employés d'abord. La **gestion** des lieux n'est pas une route API : ce sont les
actions de `/group` (`addPlace`, `updatePlace`, `removePlace`), réservées à
`canManageGroup` et vérifiées dans `src/lib/server/places.ts` ; renommer un lieu y réécrit
le texte des sessions et événements qui le portaient. `GET /api/places/addresses?q=` (3 à
200 caractères, tout compte connecté) cherche dans la Base Adresse Nationale, `502` si elle
ne répond pas (`src/lib/server/addresses.ts`).

Le **catalogue** (`api/catalog/`) cherche une reprise chez Deezer, pour tout compte
connecté : `GET /api/catalog/search?q=` (2 à 120 caractères, 8 résultats sans année),
`GET /api/catalog/tracks/[id]` (détail avec l'année). Deezer injoignable → `502`. Passer
par `src/lib/server/deezer.ts`.

Une **feuille de répétition** (`api/score-documents/`) est celle d'un morceau du groupe
actif (`?song_id=`), lisible et modifiable par tout membre ; la supprimer suit
`canDeleteScoreDocument` (auteur ou admin du groupe, `403` sinon). `POST` crée
(`{ title, song_id, manifest, contents }`, `409` si le morceau en a déjà une), `PATCH`
remplace le tout sans changer de morceau. Il prend en plus `expected_revision`, la version ouverte (`400` sans), et répond `409` avec
`reason: 'revision'` et `document` si quelqu'un a enregistré entre-temps (`POST` aussi, si la feuille vient d'être créée), ou
`reason: 'practice'` et `loss` si « Jouer » la suivrait moins bien : renvoyer avec `accept: true` pour passer outre.
`GET .../revisions` et `.../revisions/[revision]` relisent les versions remplacées ; en rétablir une est un `PATCH`. La révision `0` est le texte de l'ancienne
fiche (migration 079). `originals/[blockId]` reçoit ou sert l'original
MusicXML/MXL d'une mini-partition. Une feuille sans morceau reste à son auteur, admins
seuls. La page du morceau et l'atelier la chargent eux-mêmes, par `songSheet`. Passer par `src/lib/server/score-documents.ts`.

`POST /api/songs` répond `409` avec `{ error, song: { id, title, status } }` quand le titre
existe déjà : un sélecteur qui crée un morceau à la volée choisit alors l'existant.
`music_notes` porte les notes de jeu ; les paroles et les accords sont dans la feuille de répétition.
`PATCH /api/songs/[id]` prend le tempo par ses trois champs ensemble, `{ tempo_kind: 'fixed' | 'multiple' |
'variable' | null, tempo_bpm, tempo_count }` (`parseSongTempo`, `400` si incomplet ou hors bornes) ; sans `tempo_kind`,
le tempo ne change pas. Le changer fait remesurer les prises du morceau.
`GET /api/recordings/[id]` rend aussi `heard_chords`, `[[début en secondes, "Bm" | null], …]`, `null` tant que la prise
n'a pas été analysée. Lecture seule.
`PATCH /api/recordings/[id]` accepte `{ song_id }`, **seul** (`400` avec un autre champ) :
la prise change de morceau et prend le numéro suivant de celui-ci, dans une transaction qui
verrouille le morceau visé (`400` s'il est `abandonne`). Un morceau « À nommer — … » vidé de
sa dernière prise, absent de toute setlist et de tout programme de travail, et sans rien d'écrit ni déposé (notes de jeu,
pochette, feuille, partition PDF, grille de référence, suggestion d'origine) est supprimé au passage (`removed_song_id`).

Une **playlist** (`api/playlists/`) désigne des prises du groupe actif.
`DELETE /api/playlists/[id]` est réservé à son auteur et aux admins du groupe
(`canDeleteGroupContent`, `403` sinon) ; entrées et notifications partent en cascade, les
prises restent. `DELETE .../items/[itemId]` retire une prise et réindexe.

Une **setlist** (`api/setlists/`) est un programme : des `songs` du groupe actif dans un
ordre. `GET /api/setlists` accepte `?song_id=` : chaque setlist porte alors `contains_song`,
pour que le sélecteur d'une vue morceau marque celles où le morceau est déjà programmé.
`POST /api/setlists` (`{ name, description?, song_id? }`) la crée et notifie le groupe ; avec
`song_id`, la setlist et son premier morceau naissent dans la **même transaction** — une erreur
ne laisse pas derrière elle une setlist vide que personne n'a demandée ; avec `playlist_id`
(jamais avec `song_id`, `400`), elle reprend dans la même transaction les morceaux de cette
playlist du groupe actif, dans son ordre, chacun une fois et sans les abandonnés — `404` si
la playlist est hors du groupe, `400` s'il ne reste aucun morceau ;
`PATCH /api/setlists/[id]` accepte `name` et/ou `description` (tout membre) ;
`DELETE /api/setlists/[id]` est réservé à son auteur et aux admins du groupe
(`canDeleteGroupContent`, `403` sinon) et emporte programme et commentaires en cascade.
`POST /api/setlists/[id]/items` (`{ song_id }`) programme un morceau en fin de liste —
`409` s'il y est déjà, `400` s'il est `abandonne` ; `PATCH` du même chemin réécrit tout
l'ordre (`[{ id, position }]`) dans une transaction ; `DELETE .../items/[itemId]` retire un
morceau et réindexe. Les positions passent par le négatif avant d'être réécrites :
`UNIQUE (setlist_id, position)` refuserait les états intermédiaires. Passer par
`src/lib/server/setlists.ts` pour la lecture.

Un **commentaire** porte sur une prise, une setlist **ou** une publication — une seule
(contrainte `comments_target`). `GET /api/comments` prend `?recording_id=`, `?setlist_id=` ou
`?post_id=`, `POST` le champ correspondant ; un `timestamp_s` sur une cible qui ne se lit pas
(setlist, suggestion de morceau) répond `400` — il n'y a rien à y ancrer.
C'est `findCommentThread` qui le dit (`anchorable`). La vérification de droit est la **cible** : c'est elle qui appartient au groupe
actif, via `findCommentThread` (`src/lib/server/comments.ts`). Ne jamais rejoindre
`recordings` à la main pour retrouver le groupe d'un commentaire : un commentaire de
setlist n'a pas de prise.

Depuis la migration 060, `sessions` est une vue de lecture. Les champs communs sont dans
`calendar_events`, les membres réels et le créateur de la session dans `session_details`.
`POST /api/sessions` avec `link_event_id` réutilise l'activité du groupe sans réécrire ses
champs. La création est idempotente (201, puis 200). Sans cet identifiant, la création
insère les deux lignes dans une transaction. `POST /api/agenda` crée une date depuis le
formulaire « Nouvelle date » : sans session si elle est à venir ou du jour, avec si elle est passée
ou si `participants` n'est pas vide (`400` pour une date future) ; il rend l'événement et
`session_id` (`null` sans session). Les deux passent par `createActivity`
(`src/lib/server/create-activity.ts`). `GET /api/sessions?activities` sert les sélecteurs audio.
Les deux PATCH passent par `activityPatch` pour la date, le type, le titre, le lieu, les notes,
les horaires et le programme. La date seule déclenche la remise à zéro des présences.
Une indisponibilité reste personnelle et ne peut pas recevoir de session.

Le **programme de travail** d'un événement de groupe s'écrit par `song_ids` (entiers, dans
l'ordre, 50 au plus), facultatif à la création dans l’agenda et sur les deux PATCH, où il
réécrit toute la liste (`[]` = plus de programme, absent = inchangé). `400` si un morceau
n'est pas du groupe actif, ou s'il est `abandonne` sans figurer déjà au programme. Ignoré
sur une indisponibilité. Passer par `src/lib/server/event-program.ts`.

Les **présences** (`api/agenda/[id]/attendance`) portent sur un événement de groupe du
groupe actif (une indisponibilité répond `404`). `POST /api/agenda` et `PATCH /api/agenda/[id]`
acceptent `start_time` / `end_time` (« HH:MM », `parseEventTime`, `src/lib/event-time.ts` ;
`400` pour une fin sans début). La question se pose à la création d'une date à venir —
`POST /api/agenda` dès le jour même (sauf avec `participants`), `POST /api/sessions` à partir du lendemain — et la
notification `attendance` remplace alors celle de la création. `POST .../attendance`
(`{ response: 'present' | 'maybe' | 'absent', note? }`, `note` absente = gardée) répond pour
le membre connecté, `409` si la question n'est pas posée ou la date passée ; il rend
`{ attendance }`. `POST .../attendance/remind` relance les sans-réponse (tout membre), ou pose
la question si elle ne l'était pas : `{ reminded, attendance }`, `409` sur une date passée.
Changer la date d'une session efface les réponses et repose la question
(`resetAttendance` dans la transaction, puis `askAttendance`). Voir `src/lib/server/attendance.ts`.
`PATCH /api/agenda/busy-days` (`{ date, busy }`) lève (`false`) ou rétablit le signal « pris ce
jour-là » que les réponses « Présent » du membre connecté donnent dans ses autres groupes :
`404` si aucun autre groupe ne le prend ce jour-là, `409` sur une date passée.

Les sessions acceptent `participants: [{user_id, name, attended}]` dès le jour de l’activité.
Le serveur relit le nom de chaque compte du groupe. Un invité a un `user_id` nul.
Le PATCH conserve la liste si elle est omise. Un tableau vide efface seulement les présences
réelles. `activity_participants` porte aussi les réponses, avec une seule ligne par compte et
activité. `sessions.members` reste la liste calculée des présents pour la lecture.

Une **annonce** se ferme par `POST /api/announcements/[id]/dismissal`, pour le compte
connecté (`201`), `404` si l'id n'est pas dans `ANNOUNCEMENTS`. Les annonces sont dans le code,
seule la fermeture est en base. Passer par `src/lib/server/announcements.ts`.

Les notifications font exception au scope habituel : elles appartiennent à un destinataire.
Le filtre `user_id = locals.user.id` **est** la vérification de droit — personne, admin compris,
ne marque la notification d'un autre. Une notification d'autrui répond `404`, pas `403`.
`PATCH /api/notifications` marque tout comme lu dans le groupe actif ;
`PATCH /api/notifications/[id]` porte `{ read: true | false }` et ne touche que le groupe actif.
Le menu passe `?group_id=` (groupe pour lequel il est rendu) sur ces trois appels : le cookie
`band_group` étant commun aux onglets, un écart avec le groupe actif répond `409` et le client
recharge ses données au lieu d'afficher les notifications d'un autre groupe.

Ne jamais réécrire ces règles à la main : utiliser les helpers de `src/lib/types.ts`, et pour
les membres d'un groupe passer par `src/lib/server/groups.ts`, qui renvoie un
`GroupOpResult` (`{ ok: false, status, error }`) à rendre tel quel.

L'**espace perso** (`api/personal/`) fait exception au scope de groupe : il appartient à son
propriétaire, et le filtre `user_id = locals.user.id` **est** la vérification de droit —
admins compris. Un enregistrement d'autrui répond `404`. Il ne demande pas de groupe actif.
`GET /api/personal` liste ; `POST /api/personal` (multipart : `audio`, `title`, `notes?`,
`youtube_url?`) suit le chemin d'un upload — conversion, durée, doublon par hash **dans
l'espace de l'utilisateur** (`409`) ; `POST /api/personal/youtube`
(`{ title?, notes?, video_url, duration_s? }`) crée une entrée vidéo seule ;
`PATCH /api/personal/[id]` accepte `title` et/ou `notes` ; `DELETE` emporte fichier,
publications et leurs commentaires. `POST /api/personal/[id]/take`
(`{ session_id, song_id }`) fait de l'enregistrement une **prise** de la session visée dans
le groupe actif : le fichier déménage vers `AUDIO_DIR`, la ligne perso est supprimée (ses
publications avec elle), le `take` est calculé dans la transaction et le groupe est notifié.
`409` sur un son déjà déposé comme prise (`file_hash`). Passer par
`src/lib/server/personal.ts`.

Une **publication** (`api/posts/`) est groupe-scopée comme le reste. `POST /api/posts` crée
dans le groupe actif : `{ type: 'recording', personal_recording_id, message? }` (l'enregistrement
doit appartenir à l'auteur — `404` sinon —, `409` s'il est déjà publié dans ce groupe),
`{ type: 'youtube', video_url, message? }` ou
`{ type: 'song_suggestion', song_title, song_artist?, video_url?, message? }`. Elle notifie
le groupe (`post`). `PATCH /api/posts/[id]` porte `{ message }`, auteur seul (`canEditPost`,
`403`) ; `DELETE` suit `canDeleteGroupContent` et ne touche jamais l'enregistrement perso.
`POST /api/posts/[id]/song` fait entrer une suggestion au référentiel (statut
`proposition_de_travail`), tout membre : `409` si le titre existe déjà (avec `song_id`), ou si
la suggestion est déjà reliée à un morceau. `POST /api/posts/[id]/reactions` (`{ value: 1 | -1 }`)
pose ou remplace le pouce de l'utilisateur, `DELETE` le retire ; tout membre, les deux retournent
les compteurs, les votants et `my_reaction`. Passer par `src/lib/server/posts.ts`.

Le **fil d'actualité** (`GET /api/feed?before=<curseur>&group_id=&vue=`) rend la page suivante du fil
du groupe actif : `{ items, next }`, `next` valant `null` en fin de fil. Le curseur est celui que
la page précédente a rendu, et rien d'autre (`400` sinon) ; `vue` (`nouveautes`, `commentaires`,
absent pour tout) doit être celle de la page — `400` si inconnue. Les commentaires y sont des
cartes `kind: 'comments'`, regroupés par cible et par jour, la cible relue en base pour vérifier
le groupe ; `group_id` suit la règle des
notifications (`409` si le groupe actif a changé). Passer par `src/lib/server/feed.ts`.
C'est la seule liste paginée de l'application — par curseur, pas par `offset` : le fil bouge
pendant qu'on le lit.

Les **liens d'écoute publics** (`api/share-links/`) ouvrent la piste audio d'une prise du
groupe actif ou d'un enregistrement perso à qui détient le lien, sans compte. Droit :
`canSharePublicly` — tout membre pour une prise, le propriétaire seul pour un enregistrement
perso ; une cible hors de portée répond `404`. `GET /api/share-links?recording_id=` (ou
`?personal_recording_id=`) liste les liens valides avec leur `token`, pour les recopier (`null` pour un lien antérieur
à la migration 042) ;
`POST /api/share-links` (`{ recording_id | personal_recording_id, expires_in_days? }`, durée
parmi 7, 30, 180 — défaut 180 ; `allow_download` booléen, faux par défaut : sans lui,
`/ecoute/[token]/audio?download` répond `403`) répond `201` avec le lien et son `token`. En base, le jeton
n'est jamais en clair : empreinte SHA-256 pour le retrouver, chiffré (clé dérivée
d'`AUTH_SECRET`) pour le recopier. `400` sur un enregistrement sans piste audio.
`DELETE /api/share-links/[id]` révoque, même droit que la création. La page publique et son
fichier (`/ecoute/[token]`, hors `api/`) passent par `src/lib/server/share-links.ts`.
