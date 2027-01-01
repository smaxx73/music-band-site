# Comportements attendus par feature

## Vocabulaire

Trois objets portent du son, ou s'y rapportent, et se confondent vite. Un écran n'emploie
un mot que dans le sens de cette table ; le code, lui, a gardé ses noms anglais, qui ne
recoupent **pas** les mots de l'écran.

| À l'écran | Ce que c'est | En base / URL |
|---|---|---|
| **Morceau** | l'œuvre, au référentiel du groupe ; pas un son | `songs`, `/songs/[id]` |
| **Prise** | un son d'une session, joué sur un morceau, numéroté (« Sunny — Prise 3 ») | `recordings`, `/recording/[id]` |
| **Enregistrement** (perso) | un son à soi, titré, sans session ni morceau | `personal_recordings`, `/perso/[id]` |
| **Espace perso** | l'ensemble de ses enregistrements — jamais « Mon espace » seul, ni « privé » | `/perso` |
| **Publication** | un renvoi vers un enregistrement (ou une vidéo, une suggestion) dans un groupe | `posts`, `/posts/[id]` |
| **Feuille** | ce qu'on joue : paroles et accords d'un morceau, une seule par morceau | `score_documents` |
| **Grille** | un affichage de la feuille : ses accords sans les paroles, quatre mesures par ligne | — |
| **Analyse de la prise** | ce que BandStash a entendu dans une prise, corrigé par le groupe | `recording_grids`, `recording_chords` |
| **Accords décidés** | ce que le groupe a choisi de jouer, prises à l'appui | `song_grids` |
| **Segment** / **passage** | portion détectée par la découpe ; devient une prise ou un enregistrement | `audio_imports` (le fichier) |

- `recordings` veut dire **prise**, jamais « enregistrement » : un `RecordingRow` est une
  ligne de prise, un `personal_recording` un enregistrement
- Un enregistrement **publié** reste un enregistrement, pas une prise ; **classé**, il en
  devient une et cesse d'être un enregistrement
- **Enregistrer** désigne la captation au micro (`/record`, onglet « Enregistrer »). Là où
  un enregistrement ou une prise est à l'écran — page d'une prise, d'un enregistrement,
  d'une publication, édition d'un commentaire —, sauvegarder se dit **Valider**
  (« Sauvegarde… » pendant l'envoi), pour qu'un bouton ne se lise pas « capter »
- À l'écran, **grille** ne désigne que cet affichage de la feuille. Le code et le reste de cette documentation disent encore « grille
  d'une prise » pour son analyse et « grille de référence » pour les accords décidés ; **référence** reste, à l'écran, la prise ★
- La découpe de groupe propose « Découper et reconnaître les morceaux ». Dans l’espace
  perso, elle reste « À découper sur les blancs ».
- **Reprise** désigne un morceau d'un autre artiste (`songs.original_artist`) ; une découpe
  se **reprend**

## Upload d'une prise

**L'écran** (`/upload`, « Envoyer un fichier ») suit celui de `/record` : un fil d'étapes (Fichier ·
Classer · Découper s'il est choisi · Réécouter), puis deux cartes. D'abord la **source** — fichier
audio ou vidéo YouTube —, avec une **zone de dépôt** : un clic ouvre le choix des fichiers, un fichier
glissé dessus la remplit, et une fois choisi elle dit son nom, son poids et sa date. Le contenu
(« Un seul morceau » ou « Découper et reconnaître les morceaux ») s'y choisit aussi. Ensuite
**Classer** : la session proposée se résume en une ligne avec son feuillet (« Modifier » rouvre le
sélecteur), le morceau porte sa pochette, et la barre d'envoi, collée en bas, dit ce qui manque.
La source vient d'abord parce que c'est elle qui propose la session et le morceau.

1. Sélection de la **session** (existante, activité planifiée ou création à la volée) et du **morceau**
   (liste depuis `songs` où `status != 'abandonne'`). Choisir un fichier propose la session
   tenue le jour de sa date (`lastModified`, celle de l'enregistrement sur un téléphone),
   sans jamais défaire une session choisie à la main ou passée par `?session_id=` ou `?event_id=`.
   Son **nom** propose de même le morceau qui s'y lit à peu près (`songFromFileName`,
   `src/lib/song-match.ts`) : « 2025-03-12 Sunny v2.m4a », « WeWillRockYou-live.mp3 ».
   Mots entiers seulement (« sunnyday » ne désigne pas « Sunny »), sans casse ni accents,
   article de tête facultatif (« wall » → « The Wall »), une faute tolérée dès 5 lettres
   et deux dès 9. Le titre le plus long l'emporte (« Sunny Afternoon » plutôt que
   « Sunny ») ; deux morceaux aussi plausibles, ou un titre de moins de 3 lettres, et rien
   n'est proposé. Les morceaux « À nommer » ne se devinent pas. Une ligne sous le
   sélecteur dit que le choix vient du nom du fichier
2. En groupe, chaque fichier sélectionné hors découpe est envoyé temporairement à
   `/api/upload/recognize`. Le serveur compare l’empreinte de toute la prise aux morceaux
   du groupe, sans segmentation. Une correspondance solide remplace une proposition
   automatique, jamais un choix manuel. Le lecteur utilise le fichier du navigateur.
   La validation sur `/api/upload` reprend le fichier avec un jeton à usage unique lié à
   l’utilisateur et au groupe, avec `session_id` et `song_id`. Après 30 minutes ou si
   le dépôt échoue, l’envoi multipart classique reste disponible. La limite des fichiers
   temporaires en attente est de 1 Gio par membre.
   Tant que dure la reconnaissance, l'écran dit où elle en est, sous le morceau et sur la
   carte du fichier : envoi (en pourcentage), attente d'une autre analyse (une seule à la
   fois sur le serveur), puis comparaison, avec le temps écoulé. Le morceau se choisit sans
   attendre. **Une page quittée l'abandonne** : naviguer ailleurs, fermer l'onglet ou
   retirer le fichier efface le fichier temporaire et arrête l'analyse en cours, qui libère
   la file pour les autres. La fermeture prévient le serveur au mieux (`keepalive`) ; s'il
   ne l'apprend pas (onglet planté, réseau coupé), une analyse que personne n'a suivie
   depuis 3 minutes est abandonnée de même (`src/lib/server/pending-takes.ts`). Une
   reconnaissance déjà terminée garde son fichier jusqu'aux 30 minutes, pour l'envoi.
3. Validation : MIME audio autorisé via `audio_formats`, taille < 200 Mo, session et morceau dans le groupe actif
   (réception multipart commune à l'upload et aux imports : `src/lib/server/upload-stream.ts`)
4. Streaming du fichier brut vers un fichier temporaire et calcul SHA-256 sans charger l'audio en mémoire
5. Détection de doublon dans le groupe actif via `recordings.file_hash` ; retour `409` avec les informations de la prise existante si doublon
6. Conversion ffmpeg → mp3 192 kbps en conservant la durée des prises audio, et recopie d’un canal
   muet sur l'autre — voir « Son d'un seul côté »
7. Extraction durée via ffprobe
8. Calcul du `take` dans une transaction :
   `SELECT COALESCE(MAX(take), 0) + 1 FROM recordings WHERE song_id=$1`
9. Insertion en base avec `file_hash` et `source_file_name` (le nom du fichier tel que
   déposé, conservé pour l'affichage seul — le fichier sur disque, lui, est toujours
   nommé depuis l'id de la prise), sauvegarde `/data/audio/{id}.mp3`, retour du
   `recording` créé
10. L'écran enchaîne directement sur `/recording/{id}` — lecteur et commentaires — plutôt
    que de rester sur le formulaire : c'est juste après l'ajout qu'on commente la prise.
    Idem pour une prise vidéo YouTube. Une découpe, elle, mène à `/decoupe/[id]`

### Envoi par lots

Une répétition enregistrée morceau par morceau au téléphone donne dix fichiers : les
verser un par un, formulaire compris, décourage de les verser tous.

- Le champ fichier de `/upload` en accepte **plusieurs d'un coup**. Chacun devient une
  prise de la même session ; le formulaire liste alors les fichiers
  (`UploadBatch.svelte`), chacun avec **son morceau**, proposé par empreinte ou par nom comme pour
  un fichier seul, et « + Nouveau morceau… » sur place
- **Rangés par date d'enregistrement** (`lastModified`), et envoyés dans cet ordre : deux
  fichiers du même morceau se numérotent dans l'ordre où ils ont été joués. La session
  proposée est celle du jour du premier fichier
- Un fichier sans morceau bloque l'envoi ; « Nommer plus tard » donne à chacun le sien
  (« À nommer — … » à l'heure du fichier), comme dans la découpe. Un par fichier, pas un
  pour tous
- **Un fichier après l'autre**, chacun par `POST /api/upload` comme un envoi seul :
  conversion, doublon, notification — que chaque prise prolonge, pour qu'une série n'en
  fasse qu'une (voir « Prises déposées d'affilée »). La conversion est la
  partie coûteuse : le serveur ne gagnerait rien à en mener plusieurs de front
- Un échec n'arrête pas la série : le fichier le dit, et « Réessayer » ne renvoie que ceux
  qui ont échoué, dans la même session — une session créée à la volée n'est créée qu'une
  fois. Un doublon est signalé avec la prise existante, et n'est pas renvoyé. Tant que des
  prises de la série sont créées, la session ne se change plus
- Tout est passé : l'écran mène à la **session**, où les prises se lisent rangées par
  morceau. Sinon il reste, avec le bilan (« 4 prises ajoutées · 1 déjà présente ») et le
  lien vers la session
- Fermer l'onglet pendant l'envoi demande confirmation ; naviguer dans l'application, non :
  les fichiers restants partent quand même
- Ramené à un seul fichier avant l'envoi, on retrouve le formulaire simple. Pas de lot en
  mode « À découper sur les blancs » (un fichier, un écran de découpe) ni en vidéo YouTube
- Le même envoi sert aux **prises en série** de `/record` (`sendBatchItems`,
  `nameBatchItemsLater`, `src/lib/upload-client.ts`) — voir « Prises en série »

## Son d'un seul côté (canal muet)

Un micro branché sur l'entrée 1 d'une carte son, l'entrée 2 restée vide : le fichier est
stéréo, mais le canal droit est plat. On l'entend alors dans une seule oreille.

- **Détecté et corrigé à la conversion**, sans rien demander : upload d'une prise, dépôt
  dans l'espace perso, enregistrement en direct, extraits d'une découpe
  (`detectSingleChannel`, `src/lib/server/ffmpeg.ts`). Le canal qui porte le son est
  recopié sur l'autre : le son revient au centre
- Critère : un canal sous **−60 dB RMS** et au moins **30 dB** sous l'autre, mesurés sur
  le fichier entier. Une entrée vide reste vers −90 dB, un micro branché dépasse largement
  −60 : un enregistrement simplement calme, ou un vrai stéréo très latéralisé, n'est pas
  visé. Dans le doute — mono, plus de deux canaux, fichier illisible —, rien n'est touché
- Une découpe mesure l'**original entier** une fois, puis applique la même correction à
  chaque extrait : un canal débranché l'est pour toute la captation
- **Fichiers déjà stockés** : `scripts/fix-single-channel.mjs` parcourt `AUDIO_DIR` et
  `AUDIO_DIR/perso`, liste les fichiers concernés, et ne les corrige qu'avec `--apply`
  (`--backup=<dossier>` garde les originaux). Le mp3 est réencodé à 128 kbps, le débit de ces anciens fichiers — une
  génération de compression de plus — et la forme d'onde en cache est effacée pour se
  refaire. `file_hash` est l'empreinte du fichier déposé, pas du mp3 : la détection de
  doublon n'en est pas affectée
- Pas de bouton à l'écran ni de colonne en base : un fichier corrigé ne se distingue plus
  d'un autre, et il n'y a rien à décider au cas par cas

## Amélioration du son d'une prise

Un téléphone ou un micro posé dans la salle donne une prise trop faible, ou saturée et
plus forte que les autres, étouffée par le grave de la pièce, avec du grondement et des
écarts de volume qu'on rattrape au bouton en écoutant. L'amélioration remet le son à un niveau d'écoute commun, sans le dénaturer.

- **Proposée, jamais imposée.** Sur `/recording/[id]`, là où l'on arrive juste après un
  envoi ou un enregistrement, la mesure se charge après la page (quelques secondes la
  première fois, gardée ensuite dans `recordings.audio_analysis`). Si elle relève un
  défaut que la chaîne corrige, le bandeau du lecteur le dit, teinté (« Son faible : il faut
  monter le volume pour l'entendre ») avec « Améliorer le son ». Sinon, un simple lien
  discret, pour qui veut quand même essayer. Une prise déjà améliorée ne se mesure pas à
  l'ouverture : « Son amélioré » vient du chargement de la page, et la mesure attend
  qu'on ouvre « Comparer ». Une même mesure demandée deux fois à la fois (deux membres,
  deux onglets) ne décode le fichier qu'une fois. **Mesure d'avance** : une minute après
  son démarrage, le serveur mesure une à une, en priorité basse (`nice` 19) et les plus
  récentes d'abord, les prises non
  améliorées qui n'ont pas de mesure à jour — le calcul est le même, il change de moment,
  et personne ne l'attend à l'ouverture. Une fois à jour, il ne coûte qu'une requête
- **La mesure** (EBU R128, `ebur128`) : loudness intégrée, écarts de volume (LRA), crête
  vraie, et l'**équilibre spectral** — énergie du grave (40–150 Hz), de la présence
  (2–6 kHz) et des aigus (au-dessus de 6 kHz), chacune moins celle du bas-médium
  (150–500 Hz). Défauts : son faible (sous −20 LUFS), très fort (au-dessus de −10),
  grands écarts (LRA > 14 LU), **son étouffé** (présence sous −11 dB **et** aigus sous
  −21 dB : le grave de la salle domine — c'est la pièce qui l'imprime, téléphone comme
  micro à condensateur), **grave trop présent** (au-dessus de −4,5 dB). La présence seule
  ne suffit pas à dire « étouffé » : un mix de groupe aux cymbales brillantes a souvent la
  présence creuse sans l'être. Ces défauts de timbre sont proposés même à bon volume.
  Une crête au plafond est signalée sans en affirmer la cause (« saturation à
  l'enregistrement, ou son déjà masterisé ») : l'amélioration ne la répare pas, et elle
  ne suffit pas à la proposer. Sous −50 LUFS, rien à améliorer : le gain ferait un souffle
- **La chaîne**, dans l'ordre : gain d'entrée (amène le son à −20 LUFS, niveau de travail
  du compresseur), coupe-bas 35 Hz (le grondement, sans mordre sur le mi grave d'une basse),
  égalisation dosée par l'équilibre aigus / grave, compression douce (1,5:1 à 2,5:1 selon
  les écarts de volume mesurés), grave allégé s'il le faut, normalisation à **−14 LUFS** (le niveau de YouTube et
  Spotify ; −16 paraissait trop faible, −12 écrasait les attaques du piano), limiteur à −1,5 dBFS
  (`src/lib/audio-enhance.ts`)
- **L'égalisation** à plein dosage : −4 dB à 280 Hz (le carton), +3 dB à 3 kHz, +3 dB
  au-dessus de 7 kHz. Rien au-dessus de −10 dB d'équilibre ; dosage croissant jusqu'au
  plein à −13 dB, jamais au-delà. **Calibrée à l'oreille** sur deux prises de répétition
  piano acoustique et voix, dans un même local, l'une au téléphone, l'autre au micro à
  condensateur (−14,4 et −13,5 dB), écoutées au même volume : ce dosage sonnait juste sur
  les deux, le double devenait criard. Un morceau de groupe déjà masterisé (présence
  −12,4 dB, mais aigus −16,7 dB) sonnait mieux **sans** égalisation, avec la compression :
  c'est lui qui fixe la condition sur les aigus. Une seule salle et deux formations pour
  l'instant : les seuils sont à revoir sur d'autres prises
- **Le grave**, réglé à part de l'égalisation — c'est dans le bas que la différence
  s'entend : séparer le carton creusé de l'éclaircissement ne changeait presque rien à
  l'écoute, le renfort du grave si (« on entend mieux les basses du piano ») :
  - **Allégé** : −2,5 dB sous 100 Hz (plateau), **après** le compresseur — placée avant,
    la coupe le faisait moins travailler, et il rendait au grave une partie de ce qu'on lui
    retirait. Proposé au-dessus de −4,5 dB de grave. Calibré sur le morceau de groupe
    (grave −2,2 dB, contre −9,2 et −7,2 pour les prises piano–voix ; seuil au milieu) :
    entre −1,5 et −2,5 dB écoutés au même volume, −2,5 sonnait le mieux ; une coupe plus
    franche avant le compresseur l'avait trop atténué
  - **Renforcé** : +2 dB à 90 Hz, avant le compresseur — le corps de la main gauche du
    piano, de la basse. Il faisait partie de l'égalisation franche au calibrage : il est
    proposé avec elle (prise étouffée), sauf grave déjà trop présent. Faute de prise au
    grave maigre mais non étouffée, pas de seuil propre
  - **Tel quel** sinon
- Un son **trop brillant** n'est pas corrigé — aucune prise pour le calibrer
- **Deux passes** : la première mesure la loudness en sortie de compresseur, la seconde
  applique le gain fixe qui l'amène à la cible. Pas de `loudnorm` dynamique, qui pomperait
  sur un live
- **Rien ne décale le temps** — filtres IIR, compresseur sans anticipation, limiteur au
  retard compensé (`latency`), vérifié sur des impulsions : un commentaire ancré à 1:23
  reste sur la même note, et la durée ne change pas
- **Réglages par prise** : le module propose les siens, l'oreille a le dernier mot. Dans la
  fenêtre, **Égalisation** (Aucune / Douce / Franche — douce = moitié de franche),
  **Grave** (Allégé / Tel quel / Renforcé) et **Compression** (Oui / Non), le choix du module marqué
  « proposé ». Les seuils ne
  décident que de la proposition : une prise qui les déjoue se corrige là, sans toucher
  aux autres — pas de seuils réglables à l'échelle du groupe. Un aperçu est lié à ses
  réglages (dans son nom de fichier) : des réglages encore jamais essayés demandent d'en
  préparer un avant de comparer ou de garder. Les réglages gardés restent sur la prise (`recordings.enhancement`) ; pour en
  essayer d'autres, on revient d'abord à l'original
- **D'une prise à l'autre de la session** : même salle, même micro, souvent mêmes
  réglages. Sur une prise pas encore améliorée, la fenêtre reprend ceux de la **dernière
  prise améliorée de la session** plutôt que la proposition du module, le dit (« Repris de
  « Sunny », prise 3 »), et offre de revenir à la proposition. Une prise améliorée propose
  en plus **« Appliquer à ces N prises »** : ses réglages, sur les autres prises de la
  session pas encore améliorées — jamais celles qu'on a déjà réglées. Une requête par
  prise, l'une après l'autre, la progression à l'écran (fenêtre gardée ouverte), les
  échecs nommés. Seuls l'égalisation, le grave et la compression se reprennent : gain et taux de
  compression suivent la mesure de chaque prise. Chacune se rétablit ensuite à part
- **Écouter avant de décider** : « Préparer la version améliorée » rend un aperçu (quelques
  secondes pour un morceau) **hors d'`AUDIO_DIR`**, dans le répertoire temporaire —
  personne ne l'a encore gardé. Puis une écoute comparée **Original / Amélioré** sur un
  seul `<audio>` : basculer reprend au même endroit. L'écran rappelle que la version la
  plus forte paraît souvent la meilleure
- **Un aperçu par réglage essayé**, pour ne jamais rendre deux fois la même chose : revenir
  à des réglages déjà écoutés les fait réentendre aussitôt, au même endroit du morceau, et
  « Garder » reprend l'aperçu écouté sans nouveau rendu. Ils restent après la fermeture de
  la fenêtre (« Annuler » ne garde rien pour le groupe, il n'efface pas ce qui a été rendu).
  Chacun pèse le poids de la prise : **6 au plus par prise**, le plus ancien part le
  premier, et tout aperçu est balayé au bout d'un jour. Deux demandes du même
  aperçu à la fois (double clic, deux membres) n'en rendent qu'un
- **« Garder la version améliorée »** : elle prend la place de `{id}.mp3` — c'est elle que
  jouent la barre du bas, les playlists, les liens d'écoute — et l'original passe à côté,
  `{id}.original.mp3`. Renommages atomiques dans la transaction ; la forme d'onde en cache
  est refaite. Dans le bandeau du lecteur : « Son amélioré · Comparer avec l'original »
- **Réversible** : « Revenir à l'original » le remet en place, et la version améliorée
  redevient un aperçu : on revient souvent à l'original pour comparer encore ou essayer
  autre chose, et la regarder de nouveau ne coûte rien. Seulement si elle a été gardée
  depuis le dernier démarrage du serveur : plus ancienne, elle a pu sortir d'une chaîne
  qui a changé depuis, et elle est effacée. Pas de confirmation : rien ne se perd
- **Tout membre** du groupe, comme la note d'une prise : un geste de travail sur le son
  commun, et il se défait. L'écran dit qui l'a fait et quand. Pas de notification
- La source est le **mp3 stocké** : le fichier déposé n'est pas conservé. Une génération
  de compression de plus à 192 kbps, inaudible face à ce que la chaîne corrige
- L'original compte dans le **volume du groupe** ; il part avec la prise, la session ou le
  groupe (`removeRecordingFiles`). `file_hash` reste l'empreinte du fichier déposé : la
  détection de doublon n'est pas affectée
- Pas sur une prise vidéo seule, ni sur un enregistrement perso (pour l'instant)

### Mode expert

Les paliers conviennent à la plupart des prises ; quelques-unes les déjouent — un souffle
qui monte avec le gain, un son trop brillant, un compresseur qu'on voudrait plus ferme.
Le mode expert rend chaque valeur de la chaîne réglable, graphiques à l'appui.

- **Une case « Mode expert »** dans la fenêtre d'amélioration, gardée dans le navigateur.
  Elle ne change pas le parcours — on prépare, on compare, on garde — ni les droits : tout
  membre. La fenêtre s'élargit pour ses graphiques
- **Un curseur par valeur**, rangés par étage (`EXPERT_PARAMS`, `src/lib/audio-enhance.ts`) :
  - *Débruitage* : réduction du bruit (0 à 24 dB, 0 = aucun), seuil du bruit, et
    « Réévaluer le bruit au fil du morceau »
  - *Timbre* : coupe-bas (aucun, ou jusqu'à 150 Hz), grave (−6 à +6 dB : négatif, il
    s'allège sous 100 Hz après le compresseur ; positif, il se renforce à 90 Hz avant,
    comme les paliers), et les trois bandes de l'égalisation — carton (280 Hz), présence
    (3 kHz), air (dès 7 kHz) — chacune à part, en plus comme en moins : c'est par là qu'un
    son trop brillant se corrige
  - *Compression* : taux, seuil, attaque, relâchement
  - *Volume* : volume visé (−20 à −10 LUFS), plafond des crêtes
- **Les paliers restent le point de départ** : chaque curseur part de la valeur que les
  trois choix et la mesure lui donnent, et « rétablir » l'y ramène. Choisir un palier remet
  à sa valeur ce qu'il règle ; un palier dont un curseur s'écarte est marqué « ajusté ».
  Seuls les **écarts** sont gardés (`EnhanceSettings.expert`) : repris sur une autre prise
  de la session, des réglages continuent de suivre sa mesure là où l'on n'a rien touché
- **Rien n'est proposé ni calibré** en mode expert : le module ne propose que des paliers,
  et quitter le mode expert retire les réglages fins — ce qu'on voit est ce qui sera rendu.
  Des réglages qui en portent (aperçu, prise gardée, prise voisine de la session) ouvrent
  le mode expert d'office
- **Le profil de la prise** (`AudioProfile`) se mesure à la première ouverture du mode
  expert, en une lecture de plus du fichier, puis reste avec la mesure
  (`recordings.audio_analysis.profile`) : spectre par tiers d'octave de 20 Hz à 20 kHz,
  niveau de chaque bande dans ses **moments les plus calmes** (10ᵉ centile, par blocs de
  0,74 s), niveau d'ensemble des passages calmes et forts, et temps passé à chaque niveau.
  Calculé au fil de l'eau (`src/lib/server/audio-profile.ts`), sans dépendance : ffmpeg
  décode, une transformée de Fourier par fenêtre, et seuls des cumuls restent en mémoire
- **Deux graphiques**, qui suivent les curseurs sans rien rendre
  (`src/lib/audio-enhance-curves.ts`) :
  - *Timbre* : le spectre de la prise, le niveau de ses passages les plus calmes, le seuil
    du débruitage s'il est en service, et dessous la **correction appliquée** sur sa propre
    échelle — 3 dB ne se lisent pas sur les 80 dB d'un spectre
  - *Compression* : la courbe du compresseur (sortie selon l'entrée, tracé carré), et
    dessous le temps que la prise passe à chaque niveau une fois le gain d'entrée appliqué,
    avec la part au-dessus du seuil en toutes lettres
  - Les courbes sont celles des filtres ffmpeg, vérifiées contre eux sur des sinus (moins
    de 0,01 dB pour les égaliseurs et le coupe-bas). Au survol ou au doigt, les valeurs
- **Le son s'écoute après « Préparer »**, comme hors du mode expert : un aperçu par
  réglage essayé, 6 au plus par prise. Pas d'écoute en direct
- **Le débruitage** (`afftdn`, modèle de bruit blanc) vient en tête de chaîne, sur le son
  tel qu'il est stocké : ce qui passe sous le seuil est atténué de la réduction choisie.
  C'est le souffle qu'il vise, celui que le gain d'entrée fait monter sur une prise faible
  - **Seuil proposé** (`autoDenoiseFloor`) : 5 dB au-dessus du niveau des passages calmes —
    en deçà, la réduction demandée n'est pas atteinte (10 dB obtenus pour 12 demandés sur
    un bruit blanc) —, et jamais à moins de 30 dB sous les passages forts
  - **Le bruit ne se mesure que s'il y a des blancs** (passages calmes au moins 25 dB sous
    les forts, `noiseMeasurable`) : un téléphone avec des respirations, oui ; un groupe qui
    joue sans pause, non — ses passages calmes sont de la musique. L'écran le dit, et le
    seuil reste alors prudent
  - **Il retarde le son de 25 ms** (1102 échantillons à 44,1 kHz, mesuré sur des
    impulsions) : ces échantillons sont retirés en tête et rendus en silence à la fin.
    Rien ne se décale, la durée ne change pas — vérifié à l'échantillon près à travers un
    mp3
  - Écouté sur quatre extraits (téléphone, live, répétition, master) en variantes 6 dB,
    12 dB et 12 dB réévalué, seuil à −50 dB : la différence s'entend sur l'enregistrement
    au téléphone. Aucune variante n'a encore été retenue : d'où un réglage à la main, non
    proposé. Trop fort, il ternit les cymbales et laisse un son métallique sur les fins de
    notes
- **Sans réglage expert, la chaîne est inchangée** : le même fichier, à l'octet près,
  qu'avant le mode expert

## Morceau absent du référentiel, et morceaux « À nommer »

Ce qu'on vient d'enregistrer ne correspond pas toujours à un morceau déjà créé — une
reprise essayée pour voir, une idée sans titre. Partir dans `/songs` au milieu d'un envoi
fait perdre le fil, surtout au téléphone en répétition.

- Tout sélecteur de morceau où l'on classe une prise (`/upload`, `/record`, chaque segment
  de la découpe, « Changer de morceau » sur la prise) propose **« + Nouveau morceau… »**
  (`src/lib/components/SongSelect.svelte`). Un champ titre s'ouvre sur place ; le morceau
  est créé au statut `en_apprentissage` par `POST /api/songs` et aussitôt sélectionné.
  Les autres champs (compositeur, tonalité, durée…) se complètent plus tard dans `/songs`
- Le titre arrive **prérempli et sélectionné** : « À nommer — 22 sept. 14:05 ». Pressé,
  on valide tel quel ; sinon on tape par-dessus. L'heure est celle de l'enregistrement
  (début de la captation sur `/record`, date du fichier sur `/upload`, dépôt de
  l'import en découpe) : c'est ce qui aide à le reconnaître ensuite. Suffixé « #2 »,
  « #3 »… si le titre est pris — les titres sont uniques dans un groupe
- Un titre **déjà au référentiel** (casse ignorée) n'est pas une erreur : le morceau
  existant est sélectionné. S'il est `abandonne`, l'écran le dit plutôt que de le réactiver
- Le préfixe « À nommer — » est le **seul marqueur** (`src/lib/songs.ts`) : pas de colonne
  en base. Renommer le morceau suffit à le faire sortir de cet état
- **Découpe** : « Nommer plus tard » donne à chaque segment retenu sans morceau le sien
  (« #1, #2… »), pour valider une répétition entière d'un geste. Un morceau par segment,
  pas un pour tous : regrouper à tort serait plus pénible à défaire que renommer

### Corriger depuis la prise

- Sur `/recording/[id]`, un morceau « À nommer » s'annonce sous le lecteur avec un champ
  **Renommer** (`PATCH /api/songs/[id]`). Si le titre saisi est celui d'un autre morceau,
  l'écran propose d'y rattacher la prise plutôt que d'échouer
- Toute prise porte **« Changer de morceau »** (menu ⋮ de son en-tête) : même sélecteur,
  création comprise.
  `PATCH /api/recordings/[id]` avec `{ song_id }`. La prise prend le numéro suivant du
  morceau visé, calculé dans la transaction comme à l'upload ; l'ancien morceau garde un
  trou, comme à la suppression d'une prise — on ne renumérote pas
- Un morceau « À nommer » vidé de sa dernière prise **disparaît** avec le déplacement :
  il n'existait que pour la porter. Pas s'il est programmé dans une setlist ou à une date, ni un morceau
  nommé — quelqu'un l'a choisi —, ni s'il porte ce qu'on y a mis : notes
  de jeu, pochette, feuille de répétition, partition PDF, grille de référence, ou la suggestion dont il est issu
- `/songs` marque ces morceaux d'une étiquette « à nommer » et propose un filtre dédié,
  pour qu'ils ne s'accumulent pas sans qu'on le voie

## Enregistrement en direct (`/record`)

Pour capter une répétition sans passer par un enregistreur à part : le téléphone posé
au milieu de la salle, ou l'interface audio branchée au PC.

- **Enregistrer d'abord, classer ensuite.** En répétition, on lance le micro sans remplir
  de formulaire : `/record` ne montre que l'enregistreur. La **destination** — le groupe ou
  l'espace perso —, la session et le morceau ne se demandent qu'une fois l'enregistrement
  terminé, préremplis au plus probable :
  - la **session du jour de l'enregistrement** si elle existe (son début, à l'heure de
    l'appareil — pas le jour où on le classe : une copie de secours reprise le lendemain
    va encore à la session de la veille), sinon une nouvelle session datée de ce jour,
    créée à l'envoi
  - **« Découper et reconnaître les morceaux »** dès 10 min d'enregistrement, « D'un seul tenant »
    en deçà, avec le choix du morceau — ou sa création sur place, voir « Morceau absent
    du référentiel »
- **Destination : le groupe, ou son espace perso.** Le groupe par défaut — c'est la
  répétition qu'on capte le plus souvent. « Dans mon espace perso » ne demande ni session ni
  morceau, juste un titre prérempli à la date du jour : une idée jouée seule n'a pas à
  entrer dans le groupe tant qu'on ne l'a pas décidé, et elle se classera en prise plus
  tard (voir « Classer un enregistrement perso dans une session »). Elle passe par
  `POST /api/personal`, comme un dépôt fait depuis `/perso` — **rien de neuf côté serveur**.
  « À découper sur les blancs » y vaut aussi : l'enregistrement part en découpe vers l'espace
  perso (voir « Découpe vers l'espace perso ») : le titre saisi devient le titre commun
  des passages, et la note, sans équivalent, disparaît du formulaire
  Sans groupe actif, l'espace perso est la seule destination proposée. Le groupe choisi mais
  aucune session qui convienne : « Publier dans le groupe », sous la session — voir
  « Publications »
- Tout se passe dans le navigateur (`getUserMedia` + `MediaRecorder`, sans dépendance) :
  `src/lib/components/AudioRecorder.svelte`. Le résultat est un `File` ordinaire, envoyé
  exactement comme un fichier choisi (`src/lib/upload-client.ts`, partagé avec `/upload`) —
  `POST /api/upload` pour une prise, `POST /api/imports` pour découper une répétition
  entière. **Rien de neuf côté serveur**
- `/upload` renvoie vers `/record` (« Pas encore de fichier ? Enregistrer maintenant ») ;
  il ne porte pas l'enregistreur lui-même, qui imposerait de remplir le formulaire d'abord
- Toute entrée que le système expose : micro intégré, casque, interface USB. Le sélecteur
  d'entrée n'apparaît qu'une fois l'accès accordé — le navigateur ne nomme pas les entrées
  avant. Stéréo au mieux : pas de multipiste
- **Annulation d'écho, réduction de bruit et gain automatique sont coupés** : pensés pour
  la visio, ils écrasent la dynamique et mangent les notes tenues
- Format : Ogg/Opus (Firefox), WebM/Opus (Chrome, Android) ou MP4/AAC (Safari, iOS), à 192 kbit/s,
  le débit de stockage : capter moins bien qu'on ne stocke ferait perdre ce que le mp3 garde.
  Le type est envoyé **sans** ses paramètres (`audio/webm`, pas `audio/webm;codecs=opus`) :
  le serveur le compare tel quel à `audio_formats`, où OGG, WebM et AAC / M4A doivent donc
  rester acceptés (`/admin/settings`)
- Un WebM de `MediaRecorder` n'annonce pas sa durée : celle d'un import se lit donc sur le
  proxy, qui partage l'échelle de temps de l'original
- Vumètre de crête (−60 à 0 dBFS) dès l'ouverture du micro, avant même d'enregistrer, pour
  placer le téléphone ; « Saturation » s'affiche 1,5 s après chaque crête écrêtée
- Pause / reprise ; arrêt automatique avant 200 Mo (≈ 2 h 20 à 192 kbit/s), prévenu à 170 Mo
- **Pas d'« Annuler » pendant la prise** : « Terminer » puis « Jeter et recommencer » disent
  la même chose, et un troisième bouton à côté de Pause et Terminer, qu'on touche en direct,
  ne ferait qu'ajouter un risque de clic de travers. « Jeter et recommencer » jette un
  enregistrement terminé, la copie de secours effacée, et le micro reste ouvert pour
  repartir — jeter n'est pas quitter l'écran. Au-delà de 5 s, une confirmation `warning`
  nomme la durée perdue. Le bouton vient en dernier sur l'écran de fin, à l'écart : c'est le
  seul geste qui perd la prise. Le formulaire de classement n'a pas d'« Annuler », qui se
  serait lu comme « fermer » ; « Retour » rouvre l'écran de fin.
  L'écran dit que la prise est jetée (« Enregistrement jeté. Le micro reste ouvert »)
- **Recadrer l'audio** avant l'envoi : « Recadrer », sous le résumé « Enregistrement prêt »,
  déplie une frise avec deux poignées (souris, doigt ou flèches du clavier) qui garde le
  passage qui compte et écarte le début et la fin. **Un enregistrement part entier par
  défaut**, et l'outil ne coupe rien sans qu'on le veuille : la frise est repliée d'office,
  seules les poignées se saisissent (toucher la forme d'onde ne fait rien), un geste
  vertical fait défiler la page, et un tremblement de moins de 6 px ne déplace pas la
  poignée. Tant qu'un recadrage est actif, un avertissement dit la durée gardée sur la durée
  totale, dans la frise **et au-dessus du bouton d'envoi** ; sur une ligne de série, c'est
  la ligne qui le dit. La frise ne se referme pas sur un recadrage : « Tout garder » rétablit
  et referme. La préécoute ne fait jamais entendre ce qui sort de la sélection : son coupé
  tant que la position n'est pas atteinte, et, dans un fichier où le navigateur ne sait pas se
  déplacer, avance accélérée jusqu'au début de la sélection. L'envoi reste réversible — voir « Rétablir un enregistrement recadré » ; vers
  une découpe, ce qui est écarté se reprend sur son écran. Les bornes partent avec le fichier
  (`trim_start`, `trim_end`) et le serveur taille dedans, après les avoir validées (au moins
  0,25 s, dans la durée du fichier, `400` sinon ; `src/lib/server/audio-trim.ts`). Le
  `file_hash` d'une coupe tient compte des bornes : deux coupes du même enregistrement sont
  deux prises, pas un doublon. Vaut pour l'envoi d'une prise, le dépôt perso et l'import à
  découper
- **Écran gardé allumé** (Wake Lock) pendant l'enregistrement, repris au retour sur
  l'onglet : un téléphone qui se verrouille coupe le micro. L'écran dit quand le navigateur
  ne le permet pas
- **Copie de secours** dans IndexedDB, un bloc toutes les 5 s (`src/lib/recording-store.ts`) :
  un onglet qui plante ou un envoi qui échoue ne perd pas l'heure enregistrée.
  L'enregistreur propose alors de récupérer l'enregistrement non envoyé, et le tableau de
  bord le signale (« À toi »). Chaque copie n'est effacée qu'une fois **son** fichier
  accepté par le serveur, ou jeté : les autres prises d'une série attendent encore le leur.
  Indisponible en navigation privée, et l'écran le dit
- Quitter la page pendant l'enregistrement demande confirmation, onglet fermé comme
  navigation dans l'application (`beforeNavigate`) : confirmée, la prise s'arrête et se
  récupère ensuite par la copie de secours. Au téléphone, la barre d'onglets disparaît le
  temps de la captation
- **Un état, un écran** : prêt, en cours et en pause s'écrivent en toutes lettres au-dessus du
  chrono, sur un plateau teinté (`--color-record` en capture). Le rouge est réservé à la
  capture, le noir à l'action qui conclut l'écran. Le bouton principal reste au même endroit
  d'un état à l'autre. L'accès au micro déjà accordé, `/record` l'ouvre à l'arrivée (rien
  n'est enregistré avant « Enregistrer ») ; ailleurs, ou quand il reste à l'autoriser,
  « Activer le micro » le demande
- **Écran de fin** : réécouter et recadrer, puis deux décisions de même taille, « Prise
  suivante » et « Classer et envoyer », celle-ci en action principale. Elle replie
  l'enregistreur sur une ligne (« Retour » le rouvre, recadrage intact) et ouvre le formulaire
  de classement : session proposée résumée (« Modifier » pour la changer), envoi collé en bas.
  Chaque champ porte le visuel de ce qu'il désigne, le même que partout ailleurs : le feuillet
  d'éphéméride pour la session, la pochette pour le morceau, y compris sur les lignes d'une série
  Un second toucher dans les 400 ms suivant « Terminer » ne décide rien
- Un **fil d'étapes** en tête (Enregistrer · Classer · Réécouter, avec Découper quand on l'a
  choisi) dit où l'on en est. Le bouton d'envoi grisé dit ce qui manque (session, morceau)
- « Enregistrer » est la première entrée du menu **+ Ajouter** (voir « Navigation ») :
  c'est au téléphone, en répétition, qu'on lance un enregistrement — et sur ordinateur,
  interface audio branchée

### Rétablir un enregistrement recadré

Un recadrage se fait en un geste et se remarque parfois bien plus tard, à la réécoute.

- **Le passage écarté est gardé à part, sans rien dupliquer.** Tout le fichier est converti
  (sans rognage des silences), puis coupé en trois sur ses octets, aux frontières de trames
  (`src/lib/server/mp3-cut.ts`) : `{id}.mp3` ne porte que le passage écouté, `{id}.head` et
  `{id}.tail` ce qui l'entourait (`perso/{id}.…` pour un enregistrement perso), et les bornes
  sont en base (`trim_start_s`, `trim_end_s`, migration 053). Tout le reste de l'application
  ne voit que `{id}.mp3`, et rien n'y change. Le fichier déposé lui-même n'est pas gardé,
  comme pour toute prise. Sans limite de durée : les morceaux partent avec la prise ou
  l'enregistrement, et comptent dans le volume du groupe ou de l'espace perso. Jamais servis
- **La coupe tombe sur une trame** (26 ms), et deux trames avant la borne : le début d'un mp3
  coupé sort muet ou abîmé sur une cinquantaine de millisecondes (réservoir de bits), qu'il
  vaut mieux prendre sur ce qui précède que sur ce qu'on a choisi d'entendre. Les bornes
  enregistrées sont les bornes réelles
- **« Rétablir l'enregistrement entier »**, dans le bandeau du lecteur de `/recording/[id]`
  et sous celui de `/perso/[id]`, avec une confirmation `warning`. Réservé au **déposant et aux admins du
  groupe** (`canRestoreTrimmedAudio`) pour une prise, au propriétaire pour un enregistrement
  perso : on a pu écarter exprès une conversation, et seul celui-là décide de la rendre au
  groupe. Les autres membres ne voient pas la ligne. Le passage écarté ne s'écoute pas avant
  de rétablir : c'est le rétablissement qui le fait entendre
- **Recoller ne perd rien** : le fichier rétabli est celui d'avant la coupe, octet pour octet,
  sans conversion, ni donc d'attente
- **Les repères suivent** : un commentaire ancré est décalé du début écarté, et reste sur la
  même note, comme la lecture en cours. Ceux des publications d'un enregistrement perso
  aussi. Un lien déjà partagé avec `?t=`, lui, garde son ancienne position, et quelqu'un qui
  écoute à ce moment-là peut entendre un saut, jusqu'à recharger sa page
- La mesure du son repart de zéro et les aperçus d'amélioration sont écartés : ce n'est plus
  le même son. `file_hash` redevient l'empreinte du fichier déposé
- **Sur une prise au son amélioré**, il faut d'abord revenir à l'original : seul lui se recolle
  aux deux autres morceaux. L'original étant intact, le recollage reste exact
- Un enregistrement perso **classé en prise** reste réversible : les morceaux déménagent
  avec lui
- Sens unique : une fois rétabli, l'enregistrement ne se recadre plus. Pas de notification
- **Recadrage suivi d'« À découper sur les blancs »** : rien n'est coupé à l'envoi. L'import
  garde tout son fichier et ses bornes (`audio_imports.trim_start_s`, `trim_end_s`), et l'écran
  de découpe montre le fichier entier : ce qui sort du passage gardé arrive **déjà écarté**,
  marqué « Écarté au recadrage », et « Rétablir » le reprend. Une borne coupe le segment qui
  la chevauche (`splitAtTrim`). Même un bout trop court pour faire une prise y figure ; seul un
  vrai silence n'est pas listé. Le temps de l'écran est celui du fichier entier. Rouvert par
  « Refaire la découpe », l'écran repropose la même chose
- **Limites** : un enregistrement recadré **avant la migration 053** n'a rien gardé, rien ne
  le rétablit. Dans une découpe, le passage écarté suit la règle de tout import : **7 jours**
  au plus, découpe validée ou non, et moins si le conteneur est recréé, le répertoire temporaire
  partant avec lui. Passé ce délai, ce qui n'est pas devenu une prise est perdu

### Prises en série

En répétition, on enregistre souvent plusieurs prises d'affilée en s'arrêtant entre deux :
on discute, on s'accorde, on refait le pont. Sortir de `/record` après chaque prise,
rouvrir le micro, rechoisir l'entrée et attendre la conversion cassait le rythme.

- Une prise terminée propose **« Prise suivante »**, à côté de « Classer et envoyer » : elle rejoint la
  série et le micro reste ouvert, **prêt** : l'enregistrement de la suivante ne démarre qu'au
  toucher de « Enregistrer », le temps de se placer et de s'accorder. Dans le groupe seulement (`onkeep` d'`AudioRecorder.svelte`, passé seulement
  avec un groupe actif **et** la destination « groupe ») : choisir l'espace perso masque
  « Prise suivante » — une idée jouée seul va dans l'espace perso
  une à une, ou se découpe
- **Le micro reste ouvert** entre les prises, avec l'entrée choisie — sans série, il se
  ferme à la fin d'un enregistrement, comme avant. S'il tombe entre-temps (écran verrouillé,
  interface débranchée), « Prise suivante » le rouvre
- La série s'affiche sous l'enregistreur, **y compris pendant l'enregistrement de la
  suivante** : on nomme les prises entre deux morceaux. Même liste que l'envoi par lots
  (`UploadBatch.svelte`) : une ligne par prise (« Enregistrée à 14:05 », durée retenue,
  réécoute), son morceau, « + Nouveau morceau… », « Nommer plus tard »
- **La prise suivante propose le morceau de la précédente** (« Même morceau que la prise
  précédente ») : on rejoue souvent le même. La première garde celui choisi dans le
  formulaire simple, s'il l'était
- La dernière prise terminée fait partie de la série dès qu'elle s'affiche : on l'envoie
  avec les autres sans en enregistrer une de plus. Son recadrage suit la série ; celui
  des précédentes est figé quand on passe à la suivante
- Par défaut, rien ne part avant « Envoyer ». Activer la reconnaissance autorise le dépôt
  temporaire des prises à analyser. Le bouton de validation reste absent tant qu'une prise s'enregistre, ou que l'écran de fin n'a pas été conclu par « Classer et envoyer ». Tout va
  dans la même session, une prise après l'autre par `POST /api/upload`, comme un envoi par
  lots — échecs à réessayer, doublons signalés, session verrouillée dès qu'une prise y est,
  puis direction la session. Envoyer au fil de l'eau a été
  écarté : au téléphone, l'envoi disputerait réseau et batterie à la captation
- Retirer une prise de la série demande confirmation (`warning`) : elle n'existe encore
  que dans ce navigateur. Celle qu'affiche l'enregistreur passe par son « Jeter et recommencer »
- **Une série interrompue** (onglet fermé, plantage) se récupère d'un bloc : chaque prise
  reprend sa place, dans l'ordre où elle a été jouée, et la session du jour est proposée.
  Ailleurs (`/perso`, publication), l'enregistreur renvoie vers « Enregistrer » plutôt que
  de n'en récupérer qu'une
- Laisser tourner l'enregistreur une heure puis découper sur les blancs reste la réponse
  quand on ne veut pas toucher au téléphone ; la série, quand on veut garder seulement ce
  qu'on a décidé d'enregistrer

## Découpe automatique d'un enregistrement (`/decoupe/[id]`)

Premier des outils d'amélioration audio branchés à la suite de l'upload.

- Sur `/upload` et dans l’enregistrement de groupe, « Découper et reconnaître les morceaux »
  lance l’analyse musicale à l’ouverture de l’éditeur. La découpe perso garde la détection des blancs.
- `POST /api/imports/[id]/music` vérifie à chaque appel le déposant, le groupe actif et
  l’état de l’import. La réponse 202 invite à redemander le résultat. Un seul calcul à la fois
  par processus Node (séparations des pistes à part), dans l'ordre des demandes ; l'écran dit s'il attend derrière une autre analyse.
  **Quitter la page n'arrête rien** : on retrouve le résultat en revenant, il reste en mémoire 24 h. Seuls
  « Arrêter et garder le découpage actuel » (`DELETE` de la même adresse) et l'abandon de l'import
  l'arrêtent, en file comme en cours. Une analyse arrêtée ne repart pas d'elle-même en rouvrant la page,
  mais par « Détecter la musique et reconnaître les titres »
- **On retrouve l'analyse de partout** : un bandeau sous la barre du haut (`MusicJobBanner.svelte`) dit
  sur toutes les pages « En attente d'une autre analyse », « Analyse en cours », « Découpe prête » ou
  « Analyse interrompue », avec le nom du fichier et le lien vers la découpe. Une analyse à la fois,
  celle qui est prête d'abord, « + 1 autre » sinon. Fermé pendant le calcul, il revient quand la
  découpe est prête. Il s'efface une fois le résultat ouvert, et ne paraît pas sur la page de cette
  découpe. Même état sur les lignes « Fichiers à découper encore disponibles » de `/upload`. Le déposant
  seul le voit, dans le groupe de l'import. Suivi toutes les 5 s tant qu'une analyse est en route et
  l'onglet visible. Pas de notification dans la cloche. L'état est en mémoire : un redémarrage du
  serveur l'efface, et rouvrir la découpe relance l'analyse
- YAMNet distingue musique et parole sur le proxy. Les passages d’au moins 10 secondes
  sont proposés, ceux de moins de 45 secondes sont écartés mais rétablissables. Un recadrage
  sépare les parties avant comparaison. Les prises audio des morceaux non abandonnés du
  groupe servent de références. Une empreinte harmonique mise en cache par prise permet
  un alignement local malgré des écarts de tempo. Le meilleur score par titre est comparé
  au suivant. Une correspondance solide présélectionne le morceau, une correspondance
  incertaine propose un bouton. Les scores ne sont pas des probabilités.
- **Morceaux enchaînés** : YAMNet lisse sur plusieurs secondes et enjambe une pause courte. Un
  passage musical se coupe donc aussi sur les blancs de 2 s ou plus, à 26 dB sous le niveau de jeu
  (`musicBlanks`, `imports.ts` ; `split_blanks`, `analyze.py`). Seuil relatif et non −40 dB fixe :
  une vraie pause garde le bruit de la salle, et un enregistrement faible serait coupé partout.
  Un blanc ne sépare que deux passages d'au moins 45 s, sans quoi une intro calme ou un accord
  final serait détaché de son morceau et écarté. **Limite** : un faux départ juste avant une prise
  y reste attaché
- **Pause au milieu d'un morceau** : une coupure faite sur un blanc court se défait d'elle-même quand
  le même titre est reconnu des deux côtés et que la suite reprend, sur une même prise de référence,
  là où la première partie s'arrête (de 4 s plus tôt à 6 s plus loin ; `rejoin`, `analyze.py`). Repartir
  du début, ou du pont, reste une autre prise. Le segment le dit (« Recollé : pause à 1:04 »), l'heure
  fait écouter la pause et « Séparer » défait le recollage, le morceau restant sur les deux moitiés.
  Une séparation due à une discussion ou à un recadrage n'est jamais défaite. Calibré sur 20 prises
  réelles avec une pause de 3 s ajoutée : 18 recollées, contre aucune des reprises 8 ou 16 s plus tôt.
  **Limites** : rien à comparer pour un morceau sans autre prise, la coupure reste (« Fusionner avec
  le suivant ») ; un morceau qui tourne en boucle peut être recollé à tort
- L’écoute, la correction des bornes et le sélecteur restent disponibles avant validation.
  Le découpage par volume reste accessible en cas d’erreur ou sur demande.
- Le fichier part en **zone de transit** (`audio_imports`) et y attend d'être découpé.
  **Rien n'entre dans `recordings`** avant validation
- **L'original est conservé intact** : c'est dans lui que les prises seront taillées, et il
  n'est transcodé qu'une seule fois, à la découpe. Tout le travail — détection des blancs,
  forme d'onde, préécoute — se fait sur un **proxy** léger (mono 22 kHz, 48 kbps, ~30×
  plus petit), qu'il serait absurde de payer au tarif de l'original à chaque relance
  d'analyse ou pour une écoute de cinq secondes
- Proxy et original partagent la **même échelle de temps** : le proxy n'est jamais rogné
  (contrairement à `convertToMp3`), et le délai d'encodage mp3 est décrit par l'en-tête
  LAME puis retiré au décodage. Une borne trouvée sur le proxy vaut telle quelle dans
  l'original — vérifié à 20 µs près
- Les octets ne sont **jamais** dans `AUDIO_DIR` : ce dossier est celui des prises validées,
  exposé sous `/audio/`, où chaque fichier s'autorise par l'id de la prise qui le porte. Un
  fichier que personne n'a validé n'a pas cet id et n'a rien à y faire — il vit dans le
  répertoire temporaire du conteneur
- Un import est **personnel** : seul son déposant le voit — dans le groupe où il l'a
  déposé, ou quel que soit le groupe actif s'il est destiné à l'espace perso (voir
  « Découpe vers l'espace perso »). Rien n'est encore publié, personne d'autre n'a à le voir
- Détection des blancs par `silencedetect` (`src/lib/server/ffmpeg.ts`). Le complémentaire
  des silences, ce sont les prises. Chaque segment retrouve 0,25 s de part et d'autre :
  le seuil mange sinon l'attaque d'une note et la fin d'une résonance
- Réglages par défaut : silence ≥ 2 s sous −40 dB, prise ≥ 10 s, marge 0,25 s. Quatre
  curseurs permettent de **relancer l'analyse** sans renvoyer le fichier — il est déjà sur
  le serveur. Relancer remet à zéro les morceaux choisis et les retouches, l'écran le dit
- **Discussion entre les morceaux** : une conversation à deux mètres du téléphone est bien
  au-dessus de −40 dB, `silencedetect` la prend pour du jeu et elle soude deux prises. Un
  cinquième réglage, « Discussion entre morceaux » (`talk_drop_db`, 18 dB par défaut,
  0 = désactivé), traite aussi comme un blanc tout passage d'au moins « Blanc minimum »
  nettement **sous le niveau de jeu**. Ce niveau est déduit du fichier — 75ᵉ percentile
  des fenêtres de 0,5 s au-dessus du seuil de silence, médiane glissante sur 2,5 s pour
  qu'un éclat de rire ne coupe pas la détection (`quietSilences`, `imports.ts` ;
  `measureLevels`, `ffmpeg.ts`) — car il dépend de la place du micro. Les deux listes de
  blancs sont réunies (`mergeSilences`). **Limite connue** : un passage joué très
  doucement (intro) sur plus de « Blanc minimum » est coupé comme une discussion ; le
  curseur à 0 le rend. Écart par défaut non calibré sur de vrais fichiers
- Un enregistrement **recadré avant l'envoi** arrive entier, ce qui sort du passage gardé
  déjà écarté — voir « Rétablir un enregistrement recadré »
- La **marge conservée** est bornée à la moitié du blanc de chaque côté : deux segments
  voisins ne peuvent donc jamais se recouvrir. Au-delà de cette limite, la marge revient
  exactement à couper au centre du blanc
- L'écran affiche la forme d'onde du fichier entier avec les segments en surimpression,
  et pré-écoute chaque segment depuis un seul élément `<audio>` (déplacement, pas découpe)
- Chaque segment retenu reçoit **son propre morceau** ; les autres sont écartés (bavardage,
  fausse note, bruit de salle). Un segment retenu sans morceau bloque la validation —
  « Nommer plus tard » les pourvoit tous d'un morceau « À nommer »
- **Guidage** : un fil d'étapes (`JourneySteps.svelte` : Enregistrer · Classer · Découper ·
  Réécouter) situe l'écran, comme sur `/record`. « Créer » dit **pourquoi** il est grisé, à côté
  de lui — analyse en cours, aucun segment retenu, session manquante, segments sans morceau
  (« 5 sur 8 nommés », avec un lien vers le premier) —, et sa barre reste collée en bas. Un
  segment sans morceau est marqué d'un liseré. Sous un segment sans morceau, « Même morceau que
  le segment N » le reprend d'un clic : **proposé, jamais posé d'office**, une découpe sépare
  le plus souvent des morceaux différents
- **Préécoute ciblée** : cliquer une borne joue 5 s avant et 5 s après, ce qui valide une
  coupure sans réécouter le morceau. Un seul élément `<audio>` sur le proxy — on s'y
  déplace, on ne demande pas d'extrait au serveur
- **Retouche à la main** (bouton « Ajuster ») : déplacer une borne de ±0,5 s ou ±5 s,
  **couper un segment en deux** à la position de lecture, **fusionner avec le suivant**.
  Une borne ne peut pas mordre sur le segment voisin ni descendre sous 1 s de longueur ;
  tout l'espace du blanc, lui, est disponible. Après une coupe manuelle, la moitié droite
  repart sans morceau : c'est le choix que l'utilisateur vient de dire vouloir faire
- Pas de waveform zoomable ni de marqueurs déplaçables à la souris : la retouche numérique
  couvre le même besoin sans dépendre de la résolution de la forme d'onde, et fonctionne
  au doigt sur téléphone
- Toutes les prises issues d'une découpe portent le **nom du fichier importé** : elles
  viennent réellement du même enregistrement, et c'est cela qu'on cherche à retrouver plus
  tard — le numéro du segment, lui, est déjà le `take`
- À la validation : un extrait par segment, taillé **dans l'original** et encodé aux
  réglages de stockage de l'application (mp3 192 kbps) — un seul encodage sur tout le
  chemin d'une prise. Puis création dans **une seule transaction** : les segments d'un
  même morceau se numérotent à la suite, sans trou ni collision
- Les fichiers sont taillés **avant** l'écriture en base, et posés dans `AUDIO_DIR` ensuite :
  un fichier orphelin se rattrape, une ligne pointant vers un fichier absent non.
  Si quoi que ce soit échoue, les prises déjà insérées repartent et l'import redevient découpable
- L'import est **réclamé** (`consumed_at`) avant tout travail : un double envoi ne crée pas
  deux séries de prises. Un import déjà découpé répond `409`
- Une seule notification pour toutes les prises créées (« Marc a ajouté 12 prises ») — voir
  « Prises déposées d'affilée » dans « Notifications d'activité »

### Découpe vers l'espace perso

Une séance de travail seul, plusieurs idées jouées d'affilée : le même outil, mais chaque
passage devient un **enregistrement perso**, pas une prise.

- « À découper sur les blancs » sur `/perso` (fichier ou enregistrement) et sur `/record` quand la
  destination est l'espace perso. Même seuil qu'au groupe : proposé d'office dès 10 min
  d'enregistrement en direct
- `POST /api/imports` avec `destination=perso` : ni groupe actif, ni session. L'import a
  `group_id` NULL (migration 035) ; il reste **personnel** (`user_id`) et se voit quel que
  soit le groupe actif, comme l'espace lui-même. Doublon cherché dans l'espace du seul
  déposant, comme à un dépôt direct
- Même écran de découpe (`/decoupe/[id]`), mêmes réglages, même préécoute, même
  rendu depuis l'original. Seule la destination change : un **titre commun** — celui saisi
  avant l'envoi s'il y en a un (passé en `?titre=`), sinon la date pour un enregistrement
  fait dans le navigateur, le nom du fichier pour un fichier déposé —, que chaque passage
  reprend numéroté (« … — 1, — 2 ») sauf s'il reçoit le sien. Un passage n'est donc jamais
  « sans morceau », et « Nommer plus tard » n'a pas lieu d'être
- Les enregistrements créés portent le nom du fichier découpé, sans note ; rien n'est
  notifié ni publié — ils attendent dans l'espace, à publier ou à classer un par un
- `/perso` liste ses fichiers encore reprenables, avec « Reprendre » et « Refaire la
  découpe », sous les mêmes règles de rétention

### Reprise d'une découpe

- **Une découpe validée ne détruit pas l'original** : il reste **7 jours**. S'apercevoir à
  la répétition suivante qu'un segment en contenait deux ne doit pas obliger à renvoyer un
  fichier de 200 Mo
- `/upload` liste les fichiers encore disponibles : « Reprendre » pour une découpe en
  attente, « Refaire la découpe » pour une déjà validée (`POST /api/imports/[id]/redo`,
  qui remet `consumed_at` à NULL)
- La liste ne montre que les imports dont l'original existe **vraiment** sur disque : une
  ligne peut survivre à ses octets, la zone de transit vivant dans le répertoire temporaire
  que la recréation du conteneur emporte. Proposer de reprendre un fichier absent n'offrirait
  qu'un bouton qui échoue
- Les prises déjà créées **ne sont pas supprimées** : une partie est en général bonne, et
  on ne défait rien dans le dos de l'utilisateur. À lui d'écarter celles qu'il ne garde pas
- Abandon explicite depuis l'écran de découpe : ligne et octets partent tout de suite.
  Sinon les imports de plus de 7 jours sont balayés au dépôt suivant — une seule règle,
  découpe validée ou non, et pas de tâche planifiée pour un volume aussi faible

## Prises vidéo YouTube (`/upload`, source « Vidéo YouTube »)

Pour les lives déjà en ligne. **Une vidéo = un morceau = une prise.** Une prise a une piste
audio, une vidéo YouTube, ou les deux (contrainte `recordings_source`, migrations 025 et 026) :
- « a une piste audio » = `file_path IS NOT NULL` : waveform, barre du bas, playlists
- « a une vidéo » = `youtube_video_id IS NOT NULL` : lecteur YouTube sur la page de la prise

- **Rien n'est téléchargé depuis YouTube** : la prise stocke l'identifiant de la vidéo
  (`youtube_video_id`, jamais l'URL saisie) et son titre (`youtube_title`, via oEmbed)
- Ajout depuis `/upload` : session et morceau comme pour un fichier, puis la source
  « Vidéo YouTube ». Le lien est reconnu sous toutes ses formes (`watch?v=`, `youtu.be/`,
  `live/`, `shorts/`, `embed/`) et un aperçu s'affiche pour vérifier la vidéo
- **Piste audio facultative** : le son de la même prestation, déposé en fichier. Avec elle, la
  prise suit exactement le chemin d'un upload (`POST /api/upload` + champ `youtube_url` :
  conversion, doublon par hash, durée ffprobe) et devient jouable dans le lecteur audio et les
  playlists. Sans elle, `POST /api/youtube` ; la durée vient alors du lecteur d'aperçu, YouTube
  ne la donnant pas au serveur sans clé d'API
- La vidéo est vérifiée **avant** la conversion : oEmbed répond « privée ou intégration
  désactivée » → `400` ; YouTube injoignable depuis le serveur ne bloque pas l'ajout
- Doublon : la même vidéo déjà présente dans le groupe actif → `409`
- La découpe (« à découper sur les blancs ») ne s'applique pas à une vidéo
- La vidéo doit être **publique ou non répertoriée** : l'authentification de l'application ne
  la protège pas, et une vidéo privée ne s'intègre pas
- `/recording/[id]` : avec les deux, onglets **Audio** (par défaut : c'est la piste que jouent
  la barre du bas et les playlists) et **Vidéo**. Vidéo seule : le lecteur YouTube directement
  (`youtube-nocookie.com`), avec une barre de progression qui porte
  les marqueurs de commentaires. Lancer l'un des lecteurs met l'autre en pause
- **YouTube ne se charge qu'au clic**, ici comme pour une publication ou l'aperçu de `/upload` :
  avant, une image et un ▶, avec la mention des cookies que YouTube peut déposer. Son script en
  pose dès son chargement, d'où l'absence de bandeau cookies ailleurs. Se déplacer ou ouvrir
  `?t=` avant ce clic retient la position, sans rien charger. Dans `/upload`, la durée n'est
  connue qu'une fois l'aperçu lancé
- Avec les deux, la page pilote seule sa prise : la barre du bas reste masquée sur les deux
  onglets (elle y rejouerait la même prise en double, et l'ancrage des commentaires suit le
  lecteur affiché), et passer à l'onglet Vidéo met l'audio en pause. Une vidéo seule laisse
  la barre du bas telle quelle, avec la prise écoutée ailleurs
- Les commentaires horodatés sont communs aux deux lecteurs. La conversion retire le blanc
  initial de la piste audio : un repère peut donc différer de quelques secondes entre l'audio
  et la vidéo
- Vues session et morceau : 🎬 devant le nom signale une vidéo. Sans piste audio, « 🎬 Voir »
  ouvre la page de la prise ; avec, l'écoute dépliable fonctionne comme pour toute prise
- Playlists : seules les prises avec piste audio y entrent (`400` sinon, bouton masqué)
- Si la vidéo est recoupée dans YouTube Studio, les repères se décalent côté vidéo sans qu'on
  puisse le détecter ; si elle est supprimée ou rendue privée, le lecteur l'affiche
- Suppression d'une prise, d'une session ou d'un groupe : seul le fichier audio éventuel est
  effacé, la vidéo reste sur YouTube. Le volume audio et le manifeste d'archive ne comptent
  que les prises avec piste audio

## Lieux et adresses

Le lieu d'une session ou d'un événement d'agenda est un **texte** (`location`) : c'est ce
qui s'affiche partout. À la saisie, il se choisit de deux façons, dans un seul champ
(`LocationInput.svelte`) :

- **Un lieu du groupe** : une étiquette (« Chez Élise », « Studio du Hangar ») et, si on la
  connaît, son adresse. La session porte l'étiquette ; l'adresse se relit dans
  `group_places` par l'étiquette (sans casse ni espaces de bord), donc la corriger une fois
  la corrige pour toutes les sessions
- **Une adresse réelle autre**, ponctuelle, proposée par la **Base Adresse Nationale**
  (service public de l'IGN, sans clé) dès 3 caractères. La session porte l'adresse en
  toutes lettres et ses coordonnées (`location_lat`, `location_lon`, migration 039) pour le
  lien vers la carte. Elle n'entre **pas** dans les lieux du groupe

La liste propose d'abord « Lieux du groupe » (les plus employés d'abord, recherche sans
casse ni accents, sur l'étiquette comme sur l'adresse), puis « Adresses ». Une ligne sous
le champ dit ce qui est retenu : lieu du groupe (avec son adresse), adresse reconnue, ou
— ni l'un ni l'autre — un texte gardé tel quel, sans adresse. Retaper le lieu défait
l'adresse choisie. Même champ partout : édition et création de session, agenda, création
rapide d'une session dans `/upload`, `/record` et au classement d'un enregistrement perso.

### Gestion des lieux (`/group`)

- Section **« Lieux »** de `/group` (`GroupPlaces.svelte`) : la liste, avec adresse, lien
  vers la carte et nombre de sessions et d'événements qui portent chaque lieu. Visible de
  tout membre
- **Gérée par l'admin du groupe** (`canManageGroup`), comme le nom, le logo et les liens :
  ajouter, modifier, retirer. L'adresse se cherche dans la Base Adresse Nationale
  (`AddressField.svelte`) ou se saisit à la main — hors de France, par exemple —, sans carte
  alors. Une étiquette est unique dans le groupe, casse ignorée (`409`)
- **Renommer** un lieu renomme aussi les sessions et événements qui le portent : sans cela,
  ils perdraient son adresse, et le lieu ses sessions
- **Retirer** un lieu (confirmation `warning`) ne touche pas aux sessions : elles gardent le
  nom, et perdent l'adresse
- À la migration, tout lieu déjà employé **au moins deux fois** dans un groupe en devient
  un lieu, sans adresse ; un lieu employé une seule fois reste un simple texte. La liste se
  trie ensuite depuis `/group`

### Affichage

- Dans l'en-tête d'une session, **l'étiquette seule** : « Chez Élise » dit assez où l'on
  joue au groupe qui l'a nommée, et l'adresse complète alourdissait l'en-tête. L'adresse
  reste au survol. Dans le panneau du jour de l'agenda, elle suit le lieu
- S'il y a des coordonnées — adresse du lieu du groupe ou adresse ponctuelle —, le lieu
  ouvre la carte OpenStreetMap dans un nouvel onglet
- Une **indisponibilité** peut porter une adresse ponctuelle, jamais l'adresse d'un lieu
  du groupe : son lieu est personnel
- La recherche passe par notre serveur (`src/lib/server/addresses.ts`) : seul le texte tapé
  part chez l'IGN. Déclaré dans la politique de confidentialité
- Les lieux partent avec le groupe (`ON DELETE CASCADE`). Ils n'entrent pas dans l'archive
  JSON d'un groupe

## Agenda : liste et calendrier

Une répétition prévue et la session qui en garde les prises sont la même activité : elles ont
une seule section, « Agenda », et deux vues. Leur en-tête est le même
(`AgendaHeader.svelte`), sur une ligne : « Agenda », la bascule Liste / Calendrier, « Nouvelle
date ». Rien n'y change de place d'une vue à l'autre ; au téléphone, « Nouvelle date » se réduit
à son icône.

- **Liste** (`/sessions`, la vue d'arrivée) sert à retrouver et réécouter ; **Calendrier**
  (`/agenda`), à planifier : jours libres, indisponibilités, qui est pris. Deux adresses plutôt
  qu'une page à bascule : liens et notifications déjà envoyés restent valables
- **Une session ouverte depuis le calendrier y ramène** : son adresse porte la vue d'origine
  (`?depuis=mois`, `semaine` ou `jour`, `sessionUrl`), que gardent précédent / suivant, et son fil
  d'Ariane mène au calendrier, au jour de la session. Quand on en vient tout juste, il passe par
  l'historique. Sans ce paramètre, il mène à la liste
- **« Calendrier » rouvre la dernière période regardée**, dans sa vue, mais pas le jour choisi
  (`src/lib/calendar-memory.ts`). Gardé dans l'onglet et pour la journée : le lendemain, on repart
  d'aujourd'hui

### Nouvelle date

- **Un seul formulaire** (`NewDateForm.svelte`) : en fenêtre par « Nouvelle date », au
  même endroit dans les deux vues, et par « + Ajouter » (`/sessions?nouvelle`, ou `/agenda?nouvelle`
  depuis le calendrier, qui l'ouvre sur place sans rien recharger) ; dans le panneau
  du jour du calendrier par « Ajouter à ce jour ». Depuis le calendrier, la fenêtre part du jour
  choisi, sinon d'aujourd'hui. Type (indisponibilité
  comprise), date, horaires, titre, lieu, programme de travail, notes. Seul le type de départ
  change : répétition dans la fenêtre, indisponibilité dans le panneau du jour. Ses champs
  (`DateFields.svelte`) sont aussi ceux de « Modifier » dans le calendrier
- Le programme ne se propose que pour une date du jour ou à venir ; les **présences réelles**, pour
  une date du jour ou passée
- **Une date à venir se prépare, une date passée se constate** (`POST /api/agenda`) :

  | Date ajoutée | Session | « Tu viens ? » |
  |---|---|---|
  | à venir, ou aujourd'hui | à la première prise | demandé |
  | aujourd'hui, avec des présences déjà saisies | tout de suite | non |
  | passée | tout de suite | non |

- **« Utiliser l'activité prévue »** paraît quand une date sans session existe déjà ce jour-là :
  crée sa session et l'ouvre, au lieu d'un doublon. C'est aussi le moyen d'avoir la fiche d'une
  date à venir avant sa première prise, pour y poser une photo de bandeau
- Une session créée pendant un envoi ou un enregistrement (`POST /api/sessions`) garde sa règle :
  session tout de suite, présences demandées à partir du lendemain seulement. Les deux routes
  écrivent par `createActivity` (`src/lib/server/create-activity.ts`)

## Liste des sessions (`/sessions`)

- Deux sections. **À venir** (date du jour comprise, à l'heure de l'appareil) : **toutes les
  activités du groupe, avec ou sans session**, la plus proche d'abord, chacune disant le
  temps qui reste (« Demain », « Dans 5 jours ») plutôt que « 0 prise ». Sans session, elle
  mène à son jour dans le calendrier. **Passées** : la plus récente d'abord, **une ligne par
  session, regroupées par mois**. Une date passée restée sans session n'y est pas — il n'y a
  rien à y réécouter —, elle se voit dans le calendrier
- **La prochaine date se montre en carte** (`SessionCard.svelte`) : le bandeau d'une fiche session en
  réduction — type, temps qui reste, titre ou date, horaire, lieu —, pour reconnaître ce qu'on va
  ouvrir. Quand les présences sont
  demandées, qui vient : la pile d'avatars (`AvatarStack.svelte`, la même qu'au tableau de bord et
  sur la fiche), le contour disant la réponse, et le décompte en toutes lettres. En fond, la photo
  de la session, sinon celle du groupe, comme au tableau de bord
- **Les suivantes, sous « Ensuite », tiennent en lignes** (`UpcomingRow.svelte`) : feuillet, titre,
  temps qui reste, horaire et lieu, qui vient, et sa propre photo en vignette. En bandeaux, elles repoussaient les sessions passées
  hors de l'écran. Dès 1200 px de fenêtre, « Ensuite » est une colonne à droite des passées, à la
  largeur de celle du calendrier ; en dessous, elle vient avant elles
- **Une session passée tient sur une ligne** (`SessionListRow.svelte`), pas en bandeau : un
  groupe qui répète deux fois par semaine en fait une centaine par an, et à 150 px le
  bandeau rendait la liste interminable. Un petit feuillet à la couleur du type (jour de la
  semaine, quantième), le titre — le type s'il n'y en a pas — et le lieu, puis les
  **morceaux joués** sur la seconde ligne, et à droite le nombre de prises et la durée. Les
  morceaux remplacent les présents : c'est ce qui distingue une répétition d'une autre. La
  photo de bandeau, s'il y en a une, s'y voit en vignette, avant les chiffres ; elle n'agrandit pas
  la ligne
- **Morceaux qui dépassent la ligne** : à la souris, ils défilent au survol (et au focus
  clavier), aller-retour, une pause à chaque bout, à vitesse de lecture ; au repos, une
  ellipse. Au doigt, la ligne se fait glisser de côté, un fondu au bord droit disant qu'il
  y a une suite. Jamais en continu : vingt lignes qui bougent à la fois ne se lisent plus.
  Avec `prefers-reduced-motion`, le survol déplie la liste sur plusieurs lignes
- Chaque mois a son intitulé (« Novembre 2026 ») avec son nombre de sessions et sa durée
- **Barre des mois**, collée sous la barre du haut pendant le défilement : l'année, puis les
  mois de cette année, qui mènent à leur section. Le mois qu'on lit s'y allume, et l'année
  suit. Une pastille ne porte que le nom du mois : « nov. 7 » se lisait « 7 novembre » ; le
  nombre de sessions est dans l'intitulé du mois et au survol. Plusieurs années : l'année
  est un menu qui mène à la plus récente session de chacune. Les mois défilent de côté
  plutôt que sur deux rangées, et celui qu'on lit reste en vue. Pas de barre pour un seul
  mois
- **Retrouver une session passée** : « Rechercher », à droite de l'intitulé « Passées »,
  déplie la barre de recherche et les filtres par type — repliés par défaut, on parcourt
  la liste plus souvent qu'on n'y cherche. « Fermer » (ou Échap sur un champ vide) la
  replie **et efface la recherche** : un filtre actif derrière une barre repliée cacherait
  des sessions sans le dire. Le champ cherche, sans casse ni accents, dans
  les **morceaux joués**, le lieu, les présents, le titre, les notes, le type et la date
  en toutes lettres (« mars », « 2025 », « samedi »). Chaque mot doit se trouver quelque
  part : « sunny elise » = Sunny joué chez Élise. Les morceaux désignés par la recherche
  passent en tête de leur ligne, en gras — c'est le plus souvent eux qu'on cherche. Les
  mois et la barre suivent les résultats. Les filtres par
  type s'y ajoutent. Tout se fait côté client, la liste étant chargée en entier, et la
  recherche est rétablie au retour d'une session (`snapshot` SvelteKit)
- « Nouvelle date » ouvre le formulaire commun — voir « Nouvelle date »
- La liste des **présences réelles** est vide par défaut. Dès le jour de l’activité, chaque
  membre peut être marqué présent, absent ou non renseigné. Les invités sont saisis librement.
  Les homonymes sont distingués par leur pseudo. Les réponses positives ou le bouton de groupe
  complètent les cases inconnues sans remplacer un absent ou retirer un invité.
- La migration 061 rapproche les noms historiques uniquement lorsqu’un seul compte du groupe
  correspond. Les autres noms restent libres. Les listes futures sont à confirmer.

## Vue session (`/sessions/[id]`)

- Prises groupées par morceau, triées par `take` ASC
- Chaque morceau : toutes ses prises + qualité + nombre de commentaires
- **Un morceau tient sur une ligne**, repliée à l'ouverture (`TrackGroupRow.svelte`) :
  pochette (`SongCover.svelte`), titre, forme d'onde, nombre de prises (la durée cumulée au
  survol), et un ▶ cerclé. Toucher la ligne déplie les prises dessous, précédées de « Voir
  le morceau » et de l'interprète — le **groupe**, suivi de « reprise de … » pour une
  reprise (`songAlbumArtist`, `src/lib/songs.ts`) —, et de « Écouter les N prises ». Une session
  de vingt prises se lit ainsi d'un écran, et l'on déplie le morceau qu'on veut comparer.
  Sans image déposée, la pochette est un disque
  dont l'étiquette prend une teinte tirée de l'id du morceau — la même d'une page à
  l'autre, et inchangée quand on renomme un morceau « À nommer » (qui porte « ? » en
  initiale). Voir « Pochette d'un morceau »
- « Tout écouter » enchaîne les prises avec piste audio dans le mini-lecteur, dans
  l'ordre affiché ; ⏭ passe à la suivante. Un bouton passe à « Pause » dès qu'une de ses
  prises joue, d'où qu'on l'ait lancée : le bandeau de la session et la ligne du morceau en
  cours le disent ensemble, et le bandeau nomme le morceau qu'on entend. Une prise lancée seule remplace la file au lieu de s'y ajouter, et
  l'enchaînement s'arrête sur la page d'une prise, dont la waveform montrerait sinon une
  autre prise que celle qu'on entend (`src/lib/player.svelte.ts`)
- **Tous les morceaux sont repliés** à l'ouverture. Déplier un morceau, ou « Tout
  déplier », ne vaut que jusqu'à ce qu'on quitte la session. Un lien vers un morceau de la
  session (`#song-<id>`, depuis le tableau de bord) le déplie
- **Une ligne repliée se représente par UNE prise** : sa référence, sinon sa dernière. Sa
  forme d'onde (`SongWave.svelte`) est celle-là, et son ▶ fait écouter celle-là, rien
  d'autre. Le ▶ enchaînait toutes les prises en partant de la première, et l'onde changeait
  au lancement : on n'entendait pas ce qu'elle montrait. Enchaîner les prises du groupe se
  demande une fois la ligne dépliée (« Écouter les 8 prises ») ; le bandeau enchaîne toute
  la page. Une autre prise du groupe lancée depuis la liste dépliée : l'onde la suit, et le
  ▶ de la ligne la met en pause (`follow` de `PlayAllButton.svelte`). Un aperçu sans déplacement, orangé quand le morceau joue, avec l'avancement. Elle
  ne se charge qu'à l'écran, et pas sur une ligne étroite (téléphone), où le titre passe
  avant. Les ondes se rapportent chacune à leur propre crête : une prise captée de loin ne
  tient pas en pointillés
- **Sous une prise dépliée, la forme d'onde ne paraît que pour la prise chargée dans le
  lecteur**, en pause comprise (`TakeWave.svelte`), pour s'y déplacer. Une par prise
  doublait la hauteur de la liste
- Modification possible : date, type, titre, lieu, notes, membres de la session
  (mêmes vignettes qu'à la création — `src/lib/components/MembersInput.svelte`)
- Modification possible par prise : la **qualité libre**, et elle seule. Elle se règle
  uniquement dans cette vue ; l'historique d'un morceau est en lecture seule. La note d'une
  prise, elle, s'écrit dans le lecteur — voir « Note d'une prise »
- **Bandeau « Pochette »** (`SessionSleeve.svelte`, sur `SleeveBanner.svelte`) : type et groupe en
  surtitre, titre ou date en grand, date, horaire et lieu ; en fond, la photo de la session ou un **décor
  selon son type** (`SessionScene.svelte`) : des amplis pour une répétition, une enseigne pour un
  concert, une console pour le studio. Seule la couleur distinguait les types. Sans photo, son
  feuillet se pose dessus
- **Une session se reconnaît partout à son feuillet d'éphéméride** (`SessionCover.svelte`) : papier
  clair, bandeau à la couleur du type, mois, jour, jour de la semaine, et l'année hors de l'année
  en cours. Plus petit, il retire le jour de la semaine et l'année, puis le mois. Il annonce la date
  en entier aux lecteurs d'écran (`role="img"`)
- Le bandeau d'une session ne porte plus de chiffres : le nombre de prises est dans
  l'onglet « Prises · 18 », celui des participants dans « Participants · 6 ». Son ▶
  (« Tout écouter », « Pause ») enchaîne toute la session, morceau après morceau, dans le
  mini-lecteur. Modifier et Photo y sont des icônes, à droite
- La carte des présents dit « 4 sur 6 présents » (sur la liste de la session ; avant la
  date, « prévus » sur les membres du groupe), et « 1 à vérifier » s'il reste des cases
  inconnues
- **Pas de paroles ni de notes de jeu** sous les morceaux : on vient ici réécouter et
  comparer des prises, et des paroles dépliées sous chaque morceau poussaient les prises
  hors de l'écran. Elles se lisent sur la page du morceau, sur la prise et en playlist
- **Photo de bandeau** : voir « Photo de bandeau d'une session » plus bas
- Ajout d'une prise oubliée à une session passée : autorisé. « + Ajouter une prise » ouvre
  `/upload?session_id=` avec la session déjà sélectionnée (ignoré si hors du groupe actif).
  C'est la **dernière ligne de la liste**, une piste vide en pointillés alignée sur les
  pochettes : la prochaine piste de la session. Il était au-dessus de la liste tant que les
  prises étaient dépliées, une session de vingt prises le repoussant loin ; repliée, la
  liste est courte. « + Ajouter » de la navigation vise aussi la session ouverte (voir
  « Navigation »)
- **Affichage de la liste** : une ligne fine en tête, le récapitulatif à gauche
  (« 5 morceaux · 48 min », ou le nombre de prises en ordre de dépôt), et à droite un menu
  « Par morceau ▾ » : Par morceau, Ordre de dépôt, et Tout déplier / Tout replier. Il se
  règle rarement : trois commandes de même poids entre les onglets et les morceaux prenaient
  deux rangées au téléphone
- Une prise est une **piste de tracklist**, pas une ligne de tableau (`RecordingRow.svelte`,
  partagé avec la vue morceau) : sans cadre, un fond au survol. Colonne de tête pour le
  numéro, puis « Prise n » — lien vers le lecteur complet — avec la provenance en gris
  dessous (date de dépôt, fichier, déposant), les pastilles (qualité, note, commentaires), les commandes, et la **durée calée à droite** en
  chiffres alignés. Elle ne redevient une carte que dépliée, pour que le tiroir des
  commentaires ait des bords à rejoindre. La grille se replie sur la largeur de la ligne
  (requête de conteneur) : ligne étroite, les pastilles passent sous le titre — jamais de
  défilement horizontal. Voir « Commandes d'une prise » plus bas et « Tableaux et mobile »
  dans docs/conventions.md
- **La prise en cours se voit** : un égaliseur orange remplace son numéro (figé en pause,
  immobile avec `prefers-reduced-motion`), son titre passe en orange et la ligne prend un
  fond orangé pâle. Le ▶ d'une prise qui joue devient ⏸
- Chaque prise affiche le **nom du fichier déposé** (`recordings.source_file_name`), tronqué
  et donné en entier au survol : `file_path` vaut toujours `{id}.mp3`, unique mais muet sur
  la provenance. Les prises antérieures à la migration 023 n'ont pas de nom d'origine — il
  n'a jamais été écrit — et retombent sur `{id}.mp3`, en italique grisé
- La **qualité** est une pastille : elle ne devient un sélecteur qu'au clic. Une valeur qui
  change rarement n'a pas à occuper la largeur d'un menu déroulant sur chaque ligne
- **Une prise neuve n'a pas de qualité** (`status` NULL, migration 048) : pas de pastille,
  rien n'est à lire. Elle naissait « À revoir », ce qui ne disait rien puisque personne ne
  l'avait choisi, et ôtait son sens à un vrai « À revoir ». À la place, un « + Qualité » en
  pointillés, comme « + 📝 » (au survol à la souris, dans le menu ⋮ sous 640 px). Le
  sélecteur propose « Sans qualité » pour la retirer (`PATCH` avec `{ status: null }`)
- Le compteur de commentaires d'une prise est cliquable : il déplie la liste des commentaires
  sous la ligne, chargée à la demande via `GET /api/comments?recording_id=`, sans ouvrir le lecteur
- Cette liste dépliée s'arrête aux **5 derniers** commentaires, avec « Voir les N précédents
  dans le lecteur → » : une ligne dépliée ne doit pas pousser les prises suivantes hors de
  l'écran, et une vraie discussion se lit là où on peut la réécouter
- Le tiroir déplié est un **fond creusé** (`--color-bg-subtle`) qui rejoint les bords de la
  carte. Empilés sous la ligne sur le même fond que la prise, les commentaires se donnaient
  l'air d'autres prises : ce qui les en distingue est le plateau qui les accueille, jamais
  une seconde façon de dessiner la carte
- **Une liste de commentaires se lit pareil partout** : plateau `--color-bg-subtle`, cartes
  en `--color-bg` bordées de `--color-border-light`. Vrai du tiroir d'une prise comme du
  lecteur (`.list-wrapper` de `CommentsPanel`), où le plateau sépare en plus la liste de la
  zone de saisie qui la suit. Seule la densité change (`compact`, dans le tiroir)
- Commenter une prise mène au lecteur (`/recording/[id]#commenter`) : « + 💬 » à la place du
  compteur quand la prise n'a aucun commentaire — entrée du menu ⋮ sous 640 px —, et bouton
  « 💬 Commenter dans le lecteur » en bas de la liste dépliée sinon. Ce qui clôt un tiroir
  est une action, pas une note de bas de page : sous une liste de commentaires, commenter
  est la suite naturelle et se voit comme telle. Le formulaire y est
  centré à l'écran et prend le focus — on commente mieux en réécoutant, et l'ancrage au
  timestamp n'existe que là

### Photo de bandeau d'une session

Sans photo, le bandeau montre le décor du type de la session et son feuillet. Tout membre du groupe peut y poser
une photo — la salle, la scène, le groupe en répétition —, comme il modifie le titre ou le lieu.

- **Tant qu'il n'y a pas de photo**, « Photo » dans les actions de l'en-tête
  (`BannerPhotoAdd.svelte`) ouvre directement le choix du fichier, qui part aussitôt
- **Une photo posée ne se change qu'en mode édition** (« Modifier ») : le bouton de l'en-tête
  disparaît, pour qu'un clic égaré ne remplace pas le bandeau. Le formulaire porte
  « Photo du bandeau » (`BannerPhotoField.svelte`) : remplacer, retirer, régler le voile
- En édition, le **bandeau s'affiche en aperçu** au-dessus du formulaire, tel qu'il sera
  enregistré : titre, type, lieu, présents, photo choisie et voile y changent en direct
- Rien n'est appliqué avant « Enregistrer » — photo choisie, retrait, voile —, et « Annuler »
  abandonne tout comme le reste du formulaire. C'est pourquoi retirer ne demande pas de
  confirmation : la teinte revient, et la photo se redépose
- **Voile sombre réglable** par session, de 20 à 95 % d'opacité au bord gauche (75 % par
  défaut, `SESSION_PHOTO_VEIL`, `src/lib/session-photo.ts`) : une photo déjà sombre s'en
  passe presque, une photo claire en demande davantage. Le plancher garde le titre lisible.
  Régler le voile ne change pas la version de l'image, qui reste en cache
- PNG, JPEG, WebP ou GIF, **8 Mo** au plus ; format lu dans les octets, SVG refusé
- **Adaptée au format sans intervention** : ffmpeg la recadre au centre en 1600 × 600 et la
  réencode en JPEG, en appliquant l'orientation d'une photo de téléphone. L'original n'est
  pas gardé, ni ses métadonnées (EXIF, position GPS). L'écran recadre encore au centre
  (`background-size: cover`) : le bandeau est plus allongé sur ordinateur (≈ 6:1) qu'au
  téléphone (≈ 3,5:1), et 8:3 garde de quoi remplir les deux sans couper les têtes au téléphone
- Le **voile sombre**, plus dense à gauche où se lit le titre, passe le texte en clair :
  une photo n'a pas de ton garanti, le contraste ne doit pas en dépendre (`SleeveBackdrop.svelte`)
- En base (`session_photos`, migrations 037 et 038), comme une pochette : elle suit la session dans
  `pg_dump` et part avec elle. Elle n'entre pas dans l'archive JSON d'un groupe
- Servie par `GET /api/sessions/[id]/photo` aux **seuls membres du groupe**, `?v=<version>`
  pour un cache long. Rien n'est public
- Pas de notification : une photo n'annonce pas de nouveau contenu

### Commandes d'une prise, et menu ⋮ sous 640 px

**Au-dessus de 640 px, toutes les commandes sont sur la ligne** : « + 📝 » en pointillés
s'il n'y a pas de note (une note se lit sur sa propre ligne, voir « Note d'une prise »),
💬 (ou « + 💬 »), écouter ▶, ouvrir le lecteur
complet, ajouter à une playlist, partager (🔗, voir « Partager une prise »). La place ne
manque pas, rien n'a à être caché.

**À la souris** (`@media (hover: hover) and (pointer: fine)`, pas une largeur), la ligne se
lit comme une piste de streaming : le numéro devient ▶ au survol et remplace le bouton ▶ de
droite, et ce qui s'écrit ou s'ouvre ailleurs (« + 📝 », « + 💬 », playlist, partage) ne
paraît qu'au survol ou au focus clavier. Le **lecteur complet** fait exception : c'est
l'accès principal à la prise, pas une commande secondaire. Son bouton (icône forme
d'onde, pas la flèche « externe », qui promettait un autre site) reste visible, en
dernier contre la durée, et « Prise n » y mène aussi, comme le titre du mini-lecteur. **Au doigt**, rien de tout cela : un
`:hover` collant demanderait deux touchers pour lancer la lecture. Le numéro reste un
numéro et le ▶ un vrai bouton, à toutes les largeurs — tablette en paysage comprise.

**Sous 640 px**, les mêmes commandes demandent 242 px de cibles tactiles là où la carte en
offre 274 au plus : la ligne ne garde alors que ce qu'il y a **à lire** — la note sur sa
ligne, 💬 s'il y a des commentaires — plus l'écoute, et un menu ⋮ recueille le reste.

- **Les pastilles gardent leur taille dessinée** (≈ 26 px) : leur cible tactile est une
  zone invisible qui déborde (`::after`, ≈ 38 px), jusqu'aux lignes voisines sans les
  chevaucher. Dessinée à 44 px, une pastille imposait sa hauteur à toute la rangée, à
  côté d'un badge de qualité de 20 px

- **Composition stable** du menu, indépendante de ce que la prise contient déjà : ouvrir le
  lecteur complet, ajouter à une playlist, donner ou changer la qualité (vue session
  seulement), ajouter ou modifier la note, ajouter un
  commentaire, copier le lien pour le groupe, lien d'écoute public (si la prise a de
  l'audio et qu'on peut partager). Un menu qui ne grouperait que les ajouts fondrait à une seule entrée sur une
  prise déjà annotée et commentée, et vaudrait alors moins que le bouton qu'il remplace
- Une prise **sans piste audio** n'a ni playlist ni lecteur complet dans son menu :
  « 🎬 Voir » mène déjà à sa page, et une vidéo seule n'entre pas dans une playlist
- Les deux jeux de commandes **coexistent dans le DOM**, l'un des deux en `display: none`
  selon la largeur — ce qui les retire aussi de l'arbre d'accessibilité, donc rien n'est
  annoncé deux fois. Le bouton playlist, lui, est **une seule instance** : c'est lui qui
  porte la modale, et l'entrée de menu l'ouvre par un `bind:`
- Le ⋮ ne porte **pas de cadre** : un menu de débordement n'est pas une commande de plus,
  c'est l'accès au reste. Il s'assoit au bord droit de la carte, et ne prend un fond qu'au
  survol et tant que son panneau est ouvert
- Ferme au clic extérieur et à Échap, qui rend le focus au bouton. Les écouteurs ne sont
  posés que pendant l'ouverture — une session affiche des dizaines de prises
- Le groupe de commandes **ne se scinde jamais** : il rejoint le rang de l'identité quand il
  y tient, et bascule d'un bloc au rang suivant sinon. Flexbox coupe les lignes avant de
  rétrécir, donc l'identité n'est jamais écrasée pour garder les boutons à côté
- **Un seul mode édition**, ouvert par « Modifier » dans l'en-tête : la fiche de la session
  (date, type, titre, lieu, présents, notes, photo) s'ouvre sous le bandeau, et les prises
  prennent en même temps leur bouton de suppression. Deux boutons « Modifier » sur la même
  page — l'un pour la session, l'autre pour ses prises — laissaient deviner lequel faisait
  quoi. « Enregistrer » ou « Annuler » en sort
- Supprimer une prise, en mode édition, demande toujours une **confirmation `danger`**,
  qui nomme ce qui part avec elle. Une fois confirmée, la suppression ne passe pas par
  « Enregistrer », qui ne vaut que pour la fiche : « Annuler » ne rend pas une prise supprimée.
  Le numéro reste global au morceau et n'est pas renuméroté
- « Supprimer la session » est au bout des boutons du formulaire d'édition, à l'écart
  d'« Annuler », comme « Supprimer le morceau » sur la page d'un morceau : hors édition,
  rien de destructeur sur la page
- Suppression d'une prise : réservée à celui qui l'a uploadée et aux admins du groupe.
  Le bouton n'apparaît pas aux autres membres, et l'API répond `403`. À sa place, en mode
  édition, ils ont « Demander la suppression » — voir « Demande de suppression d'une prise »
- Suppression d'une session : réservée à son créateur et aux admins du groupe.
  Supprime la session, ses prises en cascade et les fichiers audio associés
- Une prise ou une session dont l'auteur n'a pas pu être relié à un compte (contenu antérieur
  à la migration 018) n'est supprimable que par un admin du groupe

## Vue morceau (`/songs/[id]`)

- Toutes les prises de ce morceau, toutes sessions confondues, des plus récentes aux plus
  anciennes : on y suit l'évolution du morceau. **Même grammaire que la vue session**, d'une
  page à l'autre : bandeau, carte sous le bandeau, onglets, lignes repliables
- **Bandeau** (`SongSleeve.svelte`, `.sleeve-banner` comme celui d'une session) : en
  surtitre l'interprète et l'origine (« Brume · Composition », « Brume · Reprise de Beth
  Gibbons »), le titre en grand, puis statut, tempo et tonalité. En fond, le **disque du
  morceau**, à la teinte et à l'initiale qu'il a dans les listes (`SleeveDisc.svelte`). Une pochette déposée prend sa
  place : floutée en fond, nette à droite comme un album, le texte s'arrêtant avant elle
  (en haut à droite au téléphone). Ses commandes : « Tout écouter » (« Pause »,
  « Reprendre »), **« Jouer la feuille »** (« Créer la feuille » s'il n'y en a pas), la prise en cours nommée à côté sauf au
  téléphone, puis en icônes « Ajouter à une setlist » et « Modifier ». Le ▶ enchaîne toutes les prises dans l'ordre
  de la page
- **La prise mise en avant**, en carte sous le bandeau : la prise de référence (★), sinon
  la dernière, avec sa session (type, date), sa forme d'onde, sa durée et son ▶. C'est
  celle qu'on réécoute d'abord ; son titre mène au lecteur complet
- **Trois onglets** : Prises · n, **Feuille**, Infos. « Infos » relit la fiche (interprète, origine, statut, année,
  tonalité, tempo, durée de référence) et propose de la modifier. L'onglet reste dans l'adresse (`#feuille`), pour qu'on y
  revienne d'une page ouverte depuis lui. Avant, Grille, Paroles et Partitions en faisaient trois de plus, qui disaient souvent
  la même chose ; leurs ancres (`#grille`, `#paroles`, `#partitions`) mènent à « Feuille »
- **« Feuille » rassemble ce qui s'écrit du morceau**, dans cet ordre :
  - la **feuille de répétition**, à lire (voir « Feuille de répétition »), avec « Corriger », « Modifier le texte » et « Décider d'après les prises », qui
    mène au bloc du même nom. **Le bandeau sert à jouer, l'onglet à lire et à corriger**
  - les **notes de jeu** de la fiche, s'il y en a
  - **« Décider d'après les prises »**, repliée : les accords décidés (la grille de référence) et « Ce qu'on joue ». On y décide
    ensemble de la grille du morceau, prises à l'appui. Elle sert ensuite à écrire la feuille, voir « Commencer une feuille »
  - les **partitions PDF**
- **Les prises, par session et repliées** : une ligne par session (`TrackGroupRow.svelte`,
  la même que les morceaux d'une session) — feuillet de la session, son titre ou sa date,
  « Répétition · lieu », forme d'onde, nombre de prises et ▶. Comme en vue session, la
  ligne repliée se représente par **sa** prise de référence, sinon sa dernière : son onde,
  et son ▶, qui ne joue qu'elle. D'une session à l'autre, on parcourt ainsi la meilleure
  version de chaque répétition. Le ★ marque la session de la prise de référence. Dépliée,
  la session montre « Voir la session » (à la section du morceau), « Écouter les N prises »
  et ses prises, titrées « Prise n », qui mènent au lecteur
  ouvert depuis le morceau (`?depuis=morceau`, prop `fromSong`)
- **Ligne de tête de la liste**, comme en vue session : « 11 sessions · 58 min » et le menu
  « Par session ▾ » — Par session, Toutes les prises, Tout déplier / replier. **Toutes les
  prises** garde l'ancienne liste à plat : chaque prise se titre par sa session (date, en
  lien vers elle), avec « Prise n · lieu · déposant » dessous
- **« Ajouter une prise de ce morceau »** en dernière ligne de la liste, piste vide en
  pointillés, comme en vue session ; « + Ajouter » de la navigation présélectionne aussi le
  morceau (`/upload?song_id=`)
- **La fiche du morceau s'y modifie** : « Modifier » dans le bandeau (ou dans « Infos »)
  ouvre sous le bandeau le même formulaire que le tableau de `/songs` (`SongFields.svelte`,
  recherche Deezer comprise) — titre, compositeur, tonalité, statut, reprise, année,
  durée, tempo, notes de jeu. Les commandes du bandeau et les onglets s'effacent le temps
  de l'édition ; rien n'est appliqué avant « Enregistrer », « Annuler » rend la fiche telle
  qu'elle était. « Supprimer le morceau » s'y trouve aussi, aux mêmes conditions qu'en
  `/songs` : sans prise, après confirmation `danger`, puis retour au référentiel. Les deux
  écrans passent par les mêmes règles serveur (`parseSongForm`, `updateSong`,
  `src/lib/server/songs.ts`)
- Mêmes pistes que la vue session (`RecordingRow.svelte`), en lecture seule : la qualité
  s'y lit en badge (aucun sans qualité), sans sélecteur, et aucune action d'édition n'y
  figure. Même menu ⋮, même dépliage des commentaires (les 5 derniers)
- **Ajouter à une setlist** : une setlist programme des **morceaux**, pas des prises —
  l'action appartient donc à la page du morceau, là où les lignes de prises portent celle
  des playlists. Même sélecteur que pour une playlist (`AddToSetlistButton.svelte`) : les
  setlists qui programment déjà le morceau sont marquées, et on peut en créer une sans
  quitter la page. Un morceau `abandonne` n'affiche pas le bouton, comme il ne se propose
  pas au dépôt d'une prise

## Pochette d'un morceau

**Un objet, une forme**, à toutes les tailles ; la couleur ne sépare que deux objets de même nature
(ou le type d'une session). Le morceau est un disque, la session un feuillet, la playlist une pile de
pochettes, la setlist une affiche, l'enregistrement perso une cassette, le groupe l'objet choisi par son
admin (caisse, pass ou t-shirt), le morceau suggéré un mot scotché au mur. Une image déposée passe toujours
devant. Avant, un même vinyle désignait un morceau, une session et le groupe.

Sans pochette, un morceau est un **disque** : un vinyle, l'étiquette au centre dans sa
teinte (`tintClass`, l'une des dix de la palette) avec son initiale. Tout membre du groupe peut lui donner une vraie image,
comme il gère le reste du référentiel : elle devient une **pochette carrée d'où dépasse le
disque**, comme un album.

- **Pourquoi un disque** : la pochette et le feuillet d'une session étaient deux carrés
  arrondis en dégradé, côte à côte sur la page d'une prise, au classement d'un
  enregistrement, dans les cartes de suite. À 28 px, un morceau orange se confondait avec
  une répétition. Le rond (ou le disque qui dépasse) se distingue du carré quelle que soit
  la teinte, et une image déposée garde sa forme d'album
- **En tuile** (`SongTile.svelte` : grille de `/songs`, pochette d'une playlist), le même disque sur un
  carton à sa teinte
- **L'encombrement reste un carré** : la pochette y prend 82 %, le disque dépasse dans le
  reste. Aucune mise en page n'a changé de place

- « Pochette » dans le mode édition de `/songs/[id]` (« Modifier », au-dessus de la fiche ;
  `SongCoverEditor.svelte`), plus dans l'en-tête : choisir une image, la remplacer, la
  retirer. Elle s'enregistre d'elle-même, sans attendre « Enregistrer ». Retirer ne demande pas de confirmation : le dégradé
  revient, et l'image se redépose
- PNG, JPEG, WebP ou GIF, **8 Mo** au plus — une photo de téléphone dépasse vite les 2 Mo du
  logo. Le format est lu dans les octets ; SVG refusé
- L'image est **recadrée en carré au centre** et réencodée par ffmpeg en deux JPEG : 512 px
  pour les en-têtes, 160 px pour les listes et le mini-lecteur. L'original n'est pas gardé
- En base (`song_covers`, migration 036), comme le logo : elle suit le morceau dans
  `pg_dump` et part avec lui. Elle n'entre pas dans l'archive JSON d'un groupe
- Servie par `GET /api/songs/[id]/cover` aux **seuls membres du groupe** — contrairement au
  logo, rien n'est public. `?v=<version>` pour un cache long ; le mini-lecteur, qui ne
  connaît pas la version, demande l'URL sans elle et se contente d'un cache de 5 min
- `SongCover` pose l'image par-dessus un dégradé dans la teinte du morceau : tant qu'elle
  charge, il tient la place ; si elle manque, le morceau redevient un disque. Le mini-lecteur,
  qui ignore si une pochette existe, montre le disque et ne passe à la pochette que si elle
  arrive. Toutes les pochettes en profitent — listes, en-têtes, mini-lecteur

### Retrouver une reprise dans le catalogue Deezer

Pour une reprise, retaper l'artiste, l'année et la durée est fastidieux : le catalogue
public de Deezer (API sans clé) les connaît.

- **Formulaire d'un morceau** (ajout et tableau de `/songs`, édition sur la page du
  morceau), une fois « Reprise » choisi : « Rechercher une reprise sur Deezer »
  (`CatalogSearch.svelte`). Choisir un résultat remplit titre (sans mention de version,
  `title_short`), artiste d'origine, année et durée de référence ; les champs restent
  modifiables. Le compositeur n'est pas repris : Deezer ne connaît que les interprètes
- La pochette de l'album du titre choisi est **importée à l'enregistrement** (« Ne pas
  l'importer » pour s'en passer). Son échec ne défait pas l'enregistrement : l'écran le
  dit, et la pochette se redépose depuis la page du morceau
- **Fenêtre « Pochette »** de `/songs/[id]` : la recherche y part d'emblée sur le titre et
  l'artiste d'origine, et choisir un résultat importe sa pochette
- Les résultats montrent l'**album** : une compilation (« Number 1's », 2007) arrive souvent
  avant l'original (« Talking Book », 1972), et c'est lui qui donne la bonne année
- **Année** : la plus ancienne entre celle du titre et celle de l'album — la première est
  souvent celle de la réédition numérique. Elle ne vient que du détail d'un titre
  (`GET /api/catalog/tracks/[id]`) : la recherche ne la donne pas
- Tout passe par notre serveur (`src/lib/server/deezer.ts`) : seul le texte cherché part
  chez Deezer. La pochette est importée **par l'id du titre**, jamais par une URL venue du
  navigateur, et seulement depuis le CDN d'images de Deezer (`*.dzcdn.net`) : le serveur ne
  télécharge pas n'importe quoi. Les vignettes des résultats, elles, viennent directement
  de Deezer — déclaré dans la politique de confidentialité
- Pas dans la création rapide d'un morceau (« + Nouveau morceau… » pendant un envoi) :
  c'est un geste de répétition, pressé, pas un moment de catalogage

## Partitions PDF d'un morceau

Une partition reçue d'un professeur, une grille imprimée, une tablature : le groupe les
retrouve sur la page du morceau plutôt que dans une messagerie.

- Section **« Partitions »** de `/songs/[id]`, en bas de l'onglet « Feuille » (`SongAttachments.svelte`) :
  le nom du fichier, son poids, qui l'a déposé et quand. Le nom ouvre le PDF dans un nouvel
  onglet (lecteur du navigateur) ; le bouton à côté le télécharge sous son nom d'origine
- **Tout membre** en dépose, comme il gère le reste du référentiel. « Ajouter un PDF »
  accepte **plusieurs fichiers** d'un coup (10 au plus, 50 Mo par envoi), **20 Mo** chacun.
  Le type est lu dans les octets (`%PDF-`) ; un envoi passe entier ou pas du tout
- **Retirer** : celui qui l'a déposé et les admins du groupe (`canDeleteGroupContent`),
  confirmation `danger`. Pas de remplacement : on retire, on redépose
- En base (`song_attachments`, migration 058), comme une pochette : ils suivent le morceau
  dans `pg_dump` et partent avec lui. Ils n'entrent pas dans l'archive JSON d'un groupe
- Servis par `GET /api/songs/[id]/attachments/[attachmentId]` aux **seuls membres du
  groupe**, jamais en cache partagé. Rien n'est public
- Un morceau « À nommer » qui porte une partition n'est plus supprimé quand sa dernière
  prise le quitte
- Pas de notification, pas d'aperçu dans l'application : le lecteur PDF du navigateur suffit.
  MusicXML n'est pas accepté ici — il s'importe dans la feuille de répétition, en
  mini-partition

## Feuille de répétition (`/songs/[id]#feuille`)

Ce qu'on pose sur le pupitre : les paroles avec les accords placés au-dessus, les sections
dans l'ordre du morceau, et au besoin quelques mesures de partition. Une feuille par
morceau (`score_documents.song_id` unique), au groupe : tout membre la crée et la modifie.

- **Accès** : l'onglet « Feuille » du morceau. Dans la liste `/songs` et le programme d'une setlist, un morceau qui a une
  feuille porte un pictogramme qui y mène directement
- **Elle se lit d'abord**, mise en forme et rendue avec la page. On vient la suivre en répétition bien plus souvent que la corriger
- **L'atelier a son adresse** (`/songs/[id]/partition?modifier`) : blocs, source, aperçu. « Enregistrer » et « Annuler » ramènent
  à l'onglet ; rien n'est appliqué avant, et « Annuler » le demande (`warning`) s'il y a des changements. Sans `?modifier`,
  l'ancienne adresse de la feuille mène à l'onglet
- **« Jouer la feuille »**, dans le bandeau du morceau, l'ouvre en pleine fenêtre, avec une prise ou sans (voir « Jouer un morceau »),
  dans le ton choisi ici. En tête de l'onglet, « Corriger », qui ouvre « Jouer » en correction si la feuille est en mesures, « Modifier le texte », qui mène à l'atelier,
  « Décider d'après les prises » et l'impression ; dessous, les réglages de lecture (Afficher, Colonnes, Transposer, clic) et « Versions précédentes »
- **À l'impression, la feuille seule** : ni bandeau, ni onglets, ni ce qui la suit
- **Transposer** en lecture décale les accords **et** les mini-partitions (`visualTranspose`
  d'abcjs), pour l'écran comme pour l'impression, sans toucher la feuille enregistrée. Pour
  réécrire les accords d'un bloc, c'est « Appliquer au bloc » en édition
- **Dernière modification** au-dessus de la feuille : « Modifiée aujourd'hui à 14:05 par Julie »,
  « hier à 09:12 », « le 17 sept. à 12:35 » (`formatModifiedAt`, `src/lib/date.ts`), la
  date complète au survol ; en édition, l'aperçu dit « Enregistrée … ». Tout membre
  modifie la feuille : la date seule ne dit pas à qui demander ce qui a changé. Moment et
  auteur sont posés à chaque enregistrement (`updated_at`, `updated_by_user_id`, migration
  049), le nom relu dans `users` comme pour un commentaire. Une feuille antérieure à la
  migration, ou dont l'auteur de la modification a supprimé son compte, n'affiche que la
  date : l'auteur de la feuille n'est pas forcément le dernier à l'avoir modifiée. La
  ligne s'imprime aussi : une feuille papier dit de quelle version elle date
- **Afficher : Tout / Paroles / Accords / Grille**, en lecture comme sur l'écran « Jouer » : chacun lit sa part,
  le chanteur sans les accords, le guitariste sans les paroles. Un filtre d'affichage
  (`lyricLines`, `chordRows`, `src/lib/chordpro.ts`) : la feuille enregistrée ne change
  pas, la transposition s'applique, et l'impression suit — on imprime les paroles seules
  au chanteur. Le choix est gardé dans le navigateur, pour toutes les feuilles ; il ne se
  propose que sur une feuille qui a des accords entre crochets
  - **Paroles** : les accords retirés, les sections gardées. Une ligne qui ne portait que
    des accords disparaît, et les **mini-partitions** aussi — presque toujours des passages
    instrumentaux. Des accords écrits sans crochets (« Intro : D G A », fréquent dans les
    textes venus de l'ancienne fiche) ne se distinguent pas du texte et restent
  - **Accords** : une rangée d'accords par ligne de paroles, en colonnes de largeur fixe
    pour qu'ils s'alignent d'une rangée à l'autre. Les rangées identiques qui se suivent
    n'en font qu'une, suivie de « ×2 ». ChordPro ne dit pas où tombent les mesures : on
    garde l'ordre des accords, pas leur place dans la phrase. Les mini-partitions restent
  - **Grille**, sur une feuille en mesures seulement : la frise des sections, puis les mesures numérotées, quatre par ligne. C'est la
    feuille elle-même (`sheetGrid`, `src/lib/measured-sheet.ts`), dessinée comme la grille d'une prise (`RecordingGrid.svelte`, `whole`) :
    un accord corrigé l'est dans toutes les vues. Pour voir la forme du morceau et compter les mesures. Sans « Colonnes » ; à
    l'impression, sans la frise. Les blocs hors mesures suivent, comme en « Accords »
  - Un bloc à qui la vue ne laisse rien disparaît, titre compris
- **Colonnes** (1 à 4), à côté de « Afficher », en lecture comme sur l'écran « Jouer » : le texte coule
  d'une colonne à l'autre, équilibré, pour une tablette en paysage ou un écran au bout de la
  salle où une seule colonne laisse la moitié de l'écran vide. Un **maximum**, pas une
  promesse : chaque colonne a une largeur plancher, un téléphone en garde donc une ou deux
  quel que soit le choix (sur l'écran « Jouer », le nombre demandé tient toujours). Une section ne se coupe pas entre deux colonnes ; une
  mini-partition, trop large pour une colonne, prend toute la largeur. Sur papier le nombre
  demandé est tenu. Un filtre d'affichage comme « Afficher » : la feuille enregistrée ne
  change pas, le choix est gardé dans le navigateur, pour toutes les feuilles
- **Imprimer / PDF** imprime la vue de lecture, jamais les sources. La mise en page papier
  diffère de l'écran sur quelques points :
  - **Une section n'est pas coupée** entre deux pages quand elle tient sur une page, et son
    titre ne reste jamais seul en bas (`chartSections`, `src/lib/chordpro.ts`). Plus longue
    qu'une page, elle se coupe quand même
  - **Une ligne sans accord** ne garde pas la rangée d'accords vide qui l'aligne à l'écran :
    un couplet sans accords en prenait deux fois la hauteur
  - **Tailles en points** : paroles 12 pt, accords 10 pt — les accords à la taille de l'écran
    (9 pt) se lisaient mal à bout de bras
  - **La transposition et la vue** (« Transposée de +2 demi-tons · Paroles seules ») sont
    écrites sous le titre : rien d'autre ne dirait sur papier qu'une feuille n'est pas dans
    sa tonalité d'origine
  - **Ni date, ni URL, ni titre d'onglet** : la page n'a pas de marge (`@page { margin: 0 }`),
    donc pas de place pour l'en-tête et le pied de page du navigateur, qui ne s'impriment pas.
    La marge est portée par la feuille, et répétée sur chaque page
    (`box-decoration-break: clone`). Pas de numéro de page : il faudrait une marge de page,
    où le navigateur remettrait les siens
- **Clic** au tempo du morceau, quand sa fiche a un **tempo de référence** (à plusieurs tempi, celui du départ)
  (`songs.tempo_bpm`, migration 050, 20 à 300 BPM) : un bouton « Clic 96 BPM » en lecture
  et sur l'écran « Jouer », rien sans tempo (`Metronome.svelte`, moteur `src/lib/metronome.svelte.ts`).
  Un **témoin** dans le bouton s'allume à chaque battement, pour qui ne l'entend pas par-dessus
  le groupe ou joue au casque. Au repos, ce seul bouton ; en jouant seulement, − / + règlent
  le tempo d'un BPM et « ↺ 96 » ramène à celui de la fiche — le groupe joue rarement au
  tempo exact, et s'en écarter ne modifie pas la fiche
  - Les clics sont posés sur l'horloge de l'audio (Web Audio), pas sur une minuterie, qui
    dériverait à l'oreille ; le témoin suit la même horloge, latence de sortie comprise.
    Onglet en arrière-plan, ils sont posés plus loin d'avance pour ne pas bégayer
  - « Modifier » et « Jouer » l'arrêtent. Pas de temps fort : la fiche ne dit pas la mesure, et un
    accent sur le mauvais temps gênerait plus qu'un clic égal
- Une feuille est une suite de **blocs** : « Paroles et accords » en ChordPro (accords
  entre crochets dans le texte, sections par directives `{comment: …}`,
  `{start_of_chorus}`…), ou **mini-partition** en ABC — saisie note à note, source ABC,
  ou import MusicXML/MXL dont l'original est conservé (`score_originals`)
- **Écrite en mesures**, elle peut suivre une prise ou le tempo : voir « Jouer un morceau ». Ailleurs (lecture, impression), une
  ligne de paroles se montre sans ses barres, et une ligne d'accords seuls en rangée de mesures, `%` là où l'accord ne change pas
- **Raccourcis de saisie ChordPro**, au-dessus de la source d'un bloc « Paroles et
  accords » : Couplet, Refrain, Pont (`{start_of_verse}` … `{end_of_verse}`, etc.), Rappel
  du refrain (`{chorus}`), Titre de section (`{comment: …}`, « Intro » sélectionné pour
  être remplacé à la frappe) et `[Accord]`. Au téléphone surtout, accolades et crochets
  sont sous deux niveaux de clavier. Seules les directives que le rendu distingue ont le
  leur : tablature et grille s'afficheraient comme du texte
  - Avec une sélection, une section **entoure les lignes entières** touchées ; `[Accord]`
    entoure le texte sélectionné. Sans sélection, une directive se pose **sur sa propre
    ligne** — au début de la ligne si le curseur y est, après elle sinon : elle ne coupe
    jamais une ligne de paroles ni une autre directive. Une section vide s'ouvre curseur
    dedans
  - Ctrl/⌘+Z défait un raccourci comme une frappe (`insertText`), y compris un accord de
    la palette. Le bouton ne prend pas le focus : le clavier du téléphone reste ouvert
  - Pas de raccourci clavier : Ctrl+Alt est AltGr sur un clavier français Windows — celui
    qui tape `[` et `{` —, Option tape des caractères sur Mac, et les combinaisons
    restantes sont prises par le navigateur
- **Un seul texte par morceau** : les paroles et les accords s'écrivent dans la feuille, nulle part ailleurs. La page d'une prise et la
  playlist la relisent. La fiche garde des **notes de jeu** (`songs.music_notes`) : son du clavier, qui joue quoi. Elles
  s'écrivent avec la fiche et se lisent sous la feuille
  - Avant la migration 079, la fiche avait ses propres paroles, qui finissaient par dire autre chose. Sans feuille, elles en sont
    devenues une. Avec une feuille, elle est restée, et le texte de la fiche est la plus ancienne de ses versions précédentes
    (« Paroles et accords de l'ancienne fiche », version 0). Des notes ne sont parties que les lignes déjà mot pour mot dans la feuille
  - `songs.lyrics` n'est plus lue ni écrite ; elle reste en base le temps de vérifier la reprise
- **Une édition ratée se rattrape** : tout membre modifie la feuille, et les autres travaillent dessus
  - **Versions précédentes** (`score_document_revisions`, migration 078) : chaque enregistrement garde la feuille qu'il remplace, avec
    son auteur et sa date, sans limite (les 50 dernières se listent). Le lien paraît dès qu'il y en a une.
    Tout membre en **relit** une à la place de la feuille, puis la **rétablit** : elle redevient celle du groupe, et celle qu'elle
    remplace rejoint les précédentes. Un enregistrement sans changement n'en crée pas
  - **À deux en même temps** : chacun enregistre par-dessus la version qu'il a ouverte (`revision`), sinon `409`. Le second voit qui a
    enregistré, combien de lignes diffèrent, et garde la sienne ou prend l'autre. « Modifier » repart de la dernière version, même
    sur une page ouverte depuis des heures
  - **Contrôle avant d'enregistrer** (`practiceLoss`, `sheetLoss`) : une feuille que « Jouer » suivait ne l'est plus, a des fautes
    de plus, ou raconte au moins 10 points de moins de la prise ouverte d'office. Une question le chiffre ; on peut passer outre. Un
    accord corrigé ou des paroles posées ne demandent rien
  - **Quitter l'atelier** avec des changements demande confirmation, lien et « précédent » compris
  - Ni brouillon à publier, ni validation par un admin, ni notification : la feuille dit déjà qui l'a modifiée et quand
  - L'original MusicXML d'une partition retirée est gardé, pour qu'une version rétablie le retrouve. Un numéro de bloc ne sert donc
    qu'une fois (`last_block_id`)
- **Suppression** réservée à son auteur et aux admins du groupe (`canDeleteScoreDocument`),
  en édition, confirmation `danger`. Les notes de jeu de la fiche restent,
  les versions précédentes non
- La feuille reste au groupe quand le compte de son auteur disparaît (migration 043) ; elle
  part avec le morceau. Elle compte parmi ce qu'on a mis dans un morceau « À nommer » :
  il n'est plus supprimé quand sa dernière prise le quitte
- Un lien vers la feuille d'un autre de ses groupes bascule le groupe actif, comme toute
  page de contenu (voir « Partager un lien vers du contenu »)

## Jouer un morceau (`/songs/[id]/jouer`)

La feuille de répétition en pleine fenêtre, instrument en main. **Un seul écran**, chez soi avec une prise ou en répétition sans
(`SongPlay.svelte`) ; le choix est à côté du titre, et en changer garde l'endroit du morceau (`?prise=<id>`, `?prise=aucune`).

| | Feuille en mesures | Feuille sans mesures |
|---|---|---|
| **Avec une prise** | paroles et accords s'allument au temps où le groupe les a joués | non : l'écran propose de la mettre en mesures |
| **Sans prise** | la même feuille avance au tempo du morceau | elle défile sur la durée du morceau |

- **Un seul texte de référence, la feuille de répétition**, écrite en mesures. Rien d'autre en base : ni table, ni copie par prise.
  Une feuille sans mesures reste valable, elle ne peut simplement pas suivre une prise

### La feuille en mesures

Du ChordPro, avec des barres (`readMeasuredSheet`, `src/lib/measured-sheet.ts`, testé) :

| On écrit | Ce que ça dit |
|---|---|
| `\|[Bm]Le matin se \| \|[D]lève` | `\|` ouvre une mesure ; sans accord, elle garde celui d'avant |
| `\|[D] [G]` | deux accords se partagent la mesure |
| `\|[G][G][G][D]` | le même accord redit dure plus longtemps : trois temps, puis un |
| une ligne d'accords, puis une ligne de texte | des paroles sans place précise, sous leurs mesures |
| `{start_of_verse: Couplet 1}`, `{comment: Intro}` | une section |
| `{chorus}` | redit le dernier refrain écrit |
| `{time: 3/4}` | la mesure change à partir de là |
| `{define-guitar: Bm base-fret 2 frets x 1 3 3 2 1 fingers x 1 3 4 2 1}` | schéma de guitare, de la corde grave à l'aiguë ; sans lui, la position classique. S'écrit en touchant un manche, voir ci-dessous |
| `{define-keyboard: Bm keys 0 3 7}` | schéma de clavier, en demi-tons depuis la fondamentale ; les accords courants en ont un d'office (`src/lib/chord-shapes.ts`) |
| `# …` | une remarque, qui ne s'affiche pas |

- Elle s'écrit rarement à la main : voir « Commencer une feuille »
- L'atelier dit, sous la source, combien de mesures sont lues, ou la ligne à corriger. Une faute n'empêche pas d'enregistrer
- « Copier pour la feuille de répétition » d'une grille donne le même format (`gridToChordPro`)
- **Accords du morceau**, dans l'atelier d'une feuille en mesures : chacun avec sa position à la guitare, « classique » d'office ou
  « choisi » dans la feuille. En toucher un ouvre la fenêtre de correction (`ChordEditor.svelte`), la même que sur l'écran « Jouer », pour
  tous à la fois : autre nom, position classique, ou dessinée sur un manche (cases, cordes à vide ou non jouées, doigts, première case).
  La ligne `{define-guitar: …}` s'écrit seule, à la place de la précédente ; reprendre la classique la retire. Rien n'est au groupe avant
  « Enregistrer »
  - **Positions classiques** (`classicShapes`, `src/lib/guitar-positions.ts`) : accords ouverts, puis barrés, pour les qualités
    courantes et quelques basses (`D/F#`, `G/B`…). Un test en vérifie les notes. Un accord plus rare n'en a pas : on le dessine
  - **Écouter** joue la position affichée, choisie ou en cours de dessin, avant de l'écrire : ses notes MIDI (`midiNotes`), grattées de la
    grave à l'aiguë sur des cordes pincées calculées dans le navigateur (`src/lib/chord-sound.ts`). Ni fichier son, ni service tiers
  - Pas d'éditeur pour le clavier : son schéma s'écrit à la main

### Commencer une feuille

**Un seul départ** (`SheetStart.svelte`), à l'ouverture de l'atelier d'un morceau sans feuille, ou par « La mettre en mesures » sur
une feuille qui ne l'est pas (`/songs/[id]/partition?modifier&grille`) : des paroles à coller, et « Écrire la feuille ».

- **Mesures et accords** viennent de la grille de référence, à défaut de la grille commune aux prises. Si elles n'ont pas été
  analysées, elles le sont là, avec l'avancement. Moins de deux prises et pas de référence : les paroles seules, à compléter à la main
- **Les paroles** sont celles de la feuille actuelle, ou collées telles quelles : ChordPro, « Refrain : » en toutes lettres, ou
  strophes sans titre. Un titre par partie aide beaucoup. Nom du morceau, date et tablature deviennent des remarques (`# …`)
- **Leur place est une estimation** (`placeLyrics`, `src/lib/lyric-placement.ts`, testé) : rien n'entend les mots. Le calcul cherche des
  lignes de longueur voisine, des strophes qui commencent avec une section, les accords du texte s'il en a, et la même place d'un
  couplet à l'autre. L'écran demande de relire
  - Accords du texte retrouvés dans les mesures : ils restent sur leur syllabe. Sinon la ligne est écrite sous ses mesures
  - Les accords sont toujours ceux de la grille, et les titres ceux du texte
  - Trop de lignes pour les mesures : les paroles restent dans leur propre bloc
- **Relire à l'oreille** : « Enregistrer et relire en écoutant » ouvre « Jouer » en correction (`?corriger`), sur la prise que la feuille suit
  le mieux, et non la dernière. C'est là que les paroles se décalent, voir « Corriger »
- **Rien n'est enregistré** avant « Enregistrer ». Les mini-partitions restent, à la suite ; l'ancienne feuille rejoint les versions précédentes
- **Ce que ça vaut**, sur deux morceaux : « Shower of Seeds », dont la feuille est écrite, 24 lignes sur 35 à la bonne mesure et 33 à
  une près avec les titres, 18 et 26 sans eux ; sur « Restart », les couplets qui portent leurs accords tombent juste, le pont et le
  dernier refrain sont à reprendre

### Suivre la prise

- **Le temps vient de la grille de la prise** (`followTake`, `src/lib/practice.ts`) : celle qu'un membre a gardée, sinon la dernière
  analyse. La feuille y est recalée temps par temps, à chaque ouverture, en une trentaine de millisecondes. Une grille corrigée se
  voit donc aussitôt ici
- **Toute prise audio du morceau** se choisit en tête ; en changer garde l'endroit du morceau. Avec une prise, d'office : celle demandée (`?prise=`),
  sinon la prise de référence, sinon la plus récente dont la grille est connue, sinon aucune
- **Sans prise d'office**. Ensuite, l'écran retient le dernier choix de cet appareil (`alone`, `src/lib/sheet-prefs.ts`) pour tous les morceaux : la
  tablette de répétition reste au tempo, l'ordinateur de la maison s'ouvre avec une prise. Une adresse qui nomme une prise l'emporte, sans changer ce choix ;
  « Corriger » s'ouvre toujours avec une prise, et en changer là, pour comparer, ne le change pas non plus
- **Prise sans grille** : « Caler cette prise » lance son analyse. **Trop différente de la feuille** (sous 62 % de ressemblance) : l'écran
  le dit et ne suit pas. **Jouée dans un autre ton** : les accords s'écrivent dans le sien. Une section qu'elle ne joue pas est grisée, comme un passage
  où rien ne bat assez nettement pour la suivre (`loose`) : l'écran dit lequel des deux. Ces temps-là ne s'estiment pas, l'essai donnait souvent deux
  mesures d'erreur
- **Toucher une ligne** la joue, avec sa levée ; toucher une section, dans la frise du bas, y va. **Section en boucle**, vitesse de 100 à
  50 % (rendue à la normale en partant), ← → d'une ligne à l'autre. Faire défiler soi-même suspend le suivi,
  « Revenir à la lecture » le reprend
### Jouer sans prise

- **Feuille en mesures** : elle avance temps par temps, au tempo de la fiche ; sans tempo, à celui qui tient dans la durée de
  référence, sinon à 100. − / + le règlent en jouant, toucher le chiffre y revient. Lignes, sections et boucle comme avec une
  prise ; reprendre après une pause repart du début de la mesure
- **« Clic »** bat le tempo, plus haut sur le premier temps, et **compte une mesure** avant de partir. C'est lui qui mène la
  feuille, muet ou non (`Metronome`, `next`) : ce qu'on voit et ce qu'on entend ne se décalent pas
- **Feuille sans mesures** : elle défile (`SheetScroll`, `src/lib/sheet-scroll.svelte.ts`) sur la durée de référence (« Auto »), sinon à
  huit vitesses, qui suivent la taille du texte. Un doigt posé la retient ; au bout, elle s'arrête, et relancée repart du début.
  Le clic, si la fiche a un tempo, bat à part
- L'écran n'écoute pas le groupe : s'il ralentit, la feuille ne suit pas

### Lire de loin

- **« Affichage »** : tout, paroles, accords ou grille ; sept tailles de texte, de ×1 à ×3 (`-` / `+`) ; **schémas** de guitare ou de clavier,
  l'accord en cours et les suivants (position classique si la feuille n'en dessine pas) ; colonnes ; ton, par-dessus celui de la prise ;
  thème sombre, qui suit le système tant qu'on ne l'a pas choisi. Gardé dans le
  navigateur pour tous les morceaux (`src/lib/sheet-prefs.ts`), sauf le ton
- **L'en-tête tient à l'essentiel** : quitter, le titre et dessous (à côté, sur grand écran) la prise ou « Sans prise », « Corriger », plein écran. Le nombre
  d'accords à choisir se lit une fois en correction
- **« Plein écran »** est en haut à droite, toujours visible, ou touche `F`. Il n'y est pas si le navigateur ne le permet pas, comme
  sur iPhone ; et il ne s'ouvre pas d'office
- **En grille**, la mesure en cours est allumée, avec une prise ou au tempo ; toucher une mesure la joue. En correction, ce sont les
  accords qui se touchent ; tenu sur plusieurs mesures, un accord se corrige en entier, et la fenêtre dit lesquelles
- **En colonnes**, la feuille se lit de gauche à droite : chacune a la hauteur de l'écran, N tiennent exactement. La colonne où l'on joue
  vient à gauche ; une feuille sans mesures avance en continu
- **Tourner la page** : PageUp / PageDown, et ← → sans prise. C'est ce qu'envoient les pédales Bluetooth
- Espace lit et arrête, Échap quitte. L'écran reste **allumé** tant qu'on y est, et le dit si le navigateur ne le permet pas
- Mini-partitions, paroles et accords écrits hors des mesures se lisent à la suite de la feuille

### Corriger

- **Choisir, là où vous ne jouez pas toujours pareil** (`sheetChoices`, `src/lib/sheet-choices.ts`, testé ; `SheetChoicePanel.svelte`) : c'est ici
  que le groupe décide de ses accords, dans la feuille, prises à l'appui. En correction, la barre du bas dit combien d'endroits sont à choisir, et leurs accords portent un « ? », puis un « ✓ »
  - **Un endroit se demande** quand deux prises au moins, et une sur cinq, y jouent autre chose ; quand les prises s'accordent entre
    elles mais pas avec la feuille ; quand la feuille ne dit pas ce qui a été décidé. Seules comptent les prises déjà analysées et assez
    proches de la feuille : ouvrir l'écran n'en analyse aucune
  - **Toucher l'accord** ouvre les versions : combien de prises, à quelles dates, et leurs numéros, les plus récentes
    d'abord. Toucher un numéro joue cette prise à cet endroit, une mesure avant et une après. « Garder », « Choisir », ou « Un autre accord ». « Sa position, sa syllabe » mène à la correction ordinaire
  - **Une seule prise à l'écran** : celle qu'on écoute devient celle choisie en haut, que suivent la feuille et la barre de lecture. Son numéro
    est entouré dans la version qu'elle joue ; si elle saute le passage ou y joue autre chose, une ligne le dit
  - **Un seul geste** : le choix écrit la feuille et devient un accord décidé, à tous les passages semblables. Puis l'endroit suivant s'ouvre.
    La feuille d'avant reste dans ses versions précédentes. Rien à défaire à part : on choisit autrement
  - **Sans accords décidés**, le premier choix les crée à partir de la feuille. Ses autres mesures y sont marquées `open` : recopiées, pas
    décidées. Elles ne comptent ni comme un écart avec la feuille, ni comme un choix du groupe dans « Ce qu'on joue »
  - En affichage « Grille », la mesure dit l'autre version (« ou Gm »)
- **Corriger un accord** : « Corriger », en haut de l'écran, puis toucher l'accord, avec une prise ou sans. La prise s'y fait entendre à cet
  endroit seul. La correction va **dans la feuille**, donc pour tout le groupe et toutes les prises ; « Défaire » la reprend aussitôt, et
  la feuille d'avant reste dans ses versions précédentes
  - **Un autre nom**, tapé ou pris parmi les accords du morceau, **ou une autre position**, classique ou dessinée
  - **Dessiné note à note, l'accord dit son nom** (`chordNames`, `src/lib/chord-names.ts`) : « Ces notes ne donnent pas Bm, mais : Bm7,
    D/B ». Proposé, jamais changé d'office. Les mêmes notes ont plusieurs noms : la basse et l'accord le plus simple passent devant
  - **Seulement celui-ci** (d'office) **ou tous les mêmes du morceau** (`correctChord`, `src/lib/chord-correction.ts`, testé). Un refrain
    rappelé par `{chorus}` n'est écrit qu'une fois : ses passages changent ensemble, et la fenêtre le dit
  - **Une autre position pour un seul accord** s'écrit en variante (`Bm(2) … display Bm`), que la lecture et l'impression montrent « Bm »
  - **Ajouter un accord** (`Span`) : dans la même fenêtre, pendant l'accord touché, qui garde les autres temps. On choisit le temps où il
    commence et sa durée, d'office jusqu'à la fin de la mesure. **La syllabe où il tombe** se touche
    dans les paroles, même au milieu d'un mot (`main[D]tenant`) ; d'office, le mot le plus proche. Des paroles écrites sous une ligne
    d'accords, sans place précise, ne se partagent pas
  - **Déplacer un accord sur une autre syllabe** (`moveChord`) : entre les paroles de l'accord d'avant et la fin des siennes. Ses temps et
    sa mesure ne changent pas : la barre qui le précède le suit. Rien à déplacer sans paroles sur sa ligne
  - **Retirer un accord** (`removeChord`) : celui d'avant tient à sa place ; au début d'une partie, le suivant commence plus tôt. La
    fenêtre dit lequel. Les paroles restent. Le seul accord d'une partie ne se retire pas
  - Une feuille modifiée entre-temps par un autre membre n'est jamais écrasée : la page la recharge, et l'on recommence
  - Prise jouée dans un autre ton : la fenêtre est dans le ton de la feuille, et le dit
- **Décaler des paroles** (`shiftLine`, `src/lib/line-shift.ts`, testé) : la double flèche d'une ligne, puis « Plus tôt » / « Plus tard » (← →),
  une mesure à la fois, « Avec la suite de cette partie » d'office
  - **La musique ne bouge pas** : mêmes mesures, mêmes accords, aux mêmes temps. Les mots changent de mesure, et ceux posés sur une
    syllabe gardent leur découpe
  - **On écoute avant de valider** : la feuille affichée suit chaque appui, même pendant la lecture. Rien n'est au groupe avant « Valider
    pour le groupe » ; « Défaire » ensuite, comme pour un accord
  - Le titre d'une partie suit sa première ligne. Une ligne garde au moins une mesure ; un refrain rappelé par `{chorus}` se décale à
    tous ses passages, sans déborder sur la partie d'avant
  - Pas en affichage « Grille », qui ne montre pas les paroles
- Ni les mots, ni les mesures ne se changent là : c'est l'atelier
- **On y arrive** par « Jouer la feuille », dans le bandeau du morceau ; la prise se choisit à côté du titre. La page d'une prise n'a pas ce
  bouton : sa feuille y suit déjà la lecture. « Corriger », là comme dans l'onglet « Feuille », ouvre cet écran en correction ; depuis une prise, sur la même, au même endroit et sans couper la
  lecture (`?t=` si le lecteur partagé porte autre chose). Une feuille sans mesures défile sans prise, et l'écran propose « La mettre en mesures »
- Le son passe par le lecteur partagé : une écoute y compte comme ailleurs. Ouvert sans prise, l'écran met la lecture en cours en pause
- **Limite** : avec une prise, l'écran vaut ce que vaut la grille de la prise. Un premier temps mal placé s'y entend tout de suite ; c'est là qu'il se corrige

## Lecteur audio (`/recording/[id]`)

### Revenir à la session ou au morceau

On ouvre une prise depuis sa session ou depuis la page de son morceau : ce sont les deux
pages vers lesquelles on veut revenir, et celles qu'on parcourt de prise en prise.

- **Une barre de contexte** en tête de page (`RecordingContextBar.svelte`), sur une ligne,
  à la place du fil d'Ariane, qui ne menait qu'à la session. À gauche, le **retour** vers la
  page d'où l'on vient, avec son visuel : le feuillet de la session, ou la pochette du
  morceau. À côté, plus discrète, **l'autre page** (« Sunny · 9 prises », ou la session).
  À droite, **précédent / suivant** dans ce même contexte
- **L'origine est dans l'URL** : les lignes de prise de la page d'un morceau mènent à
  `/recording/[id]?depuis=morceau`, et précédent / suivant gardent le paramètre. Sans lui —
  session, notification, fil, playlist, lien partagé —, c'est la session
  (`src/lib/recording-origin.ts`). L'historique ne suffisait pas : il se perd au
  rechargement, et après « suivant » la page précédente est une autre prise.
  « Copier le lien pour le groupe » ne porte jamais le paramètre
- **Précédent / suivant** : depuis la session, dans l'ordre de sa page — morceaux par titre,
  puis prises —, et passer à un autre morceau se dit par son titre (« Superstition › ») ;
  depuis le morceau, par numéro de prise, avec la date de sa session (« Prise 5 · 19 mars »).
  Avant, ils parcouraient toujours le morceau, d'une session à l'autre, sans le dire
- **Le retour revient par l'historique** quand la page précédente est la page d'origine :
  une session de vingt prises retrouve sa position de défilement. Sinon, c'est un lien ; vers
  la session, il vise la section du morceau (`#song-<id>`)
- **Sous les commentaires**, là où l'écoute se termine : « Dans cette session » (ou « Dans
  ce morceau »), le retour et « Prise suivante » en cartes (`RecordingFollowUp.svelte`). Au
  téléphone, l'une sous l'autre, la suivante d'abord
- **Colonne étroite** (requête de conteneur) : sous 600 px de barre, l'autre page s'efface —
  le titre de l'en-tête mène au morceau, la date de la ligne de métadonnées à la session ;
  sous 440 px, précédent / suivant se réduisent à leur chevron, en cibles de 44 px
- L'onglet allumé suit l'origine : « Morceaux » depuis le morceau, « Agenda » sinon

- WaveSurfer.js initialisé dans `onMount`, importé dynamiquement
- URL audio : `/audio/{recording_id}.mp3`, servie par Node, qui vérifie la session et le
  groupe actif avant d'ouvrir le fichier (Caddy proxyfie ce chemin, il ne le sert pas)
- Commentaires avec `timestamp_s` → marqueurs sur la waveform
- Clic sur un marqueur → seek à ce timestamp + scroll vers le commentaire
- Contrôles : temps écoulé à gauche ; au centre ⏮ retour début | ▶/⏸ (le bouton rond
  orange des en-têtes) | ⏭ +10s ; durée et volume à droite. Mêmes commandes que le lecteur
  vidéo (`.player-controls`, `src/app.css`), pour que les deux ne divergent pas
- La partie lue de la forme d'onde est orange (`--color-accent`), le reste gris : les
  repères de commentaire y sont donc un trait sombre surmonté d'une pastille orange, qui porte
  l'**initiale de son auteur** : on retrouve les retours de quelqu'un sans survoler chacun
- Le lecteur se réduit à une barre collée en haut de la page quand on le quitte, et la liste peut
  suivre la lecture — voir « Naviguer dans une prise très commentée »
- Ajout de commentaire : global OU ancré à la position courante du lecteur. Le formulaire
  tient en deux lignes au repos — voir « Boîte d'ajout d'un commentaire »
- Mentions : taper `@` dans le commentaire propose les membres du groupe ; la mention insère
  leur pseudo unique (`@pseudo`) et est mise en évidence dans toutes les listes de commentaires.
  Le membre mentionné est notifié (voir « Notifications d'activité ») ; la règle de détection
  est partagée entre affichage et serveur dans `src/lib/mentions.ts`
- Un commentaire est **général par défaut** ; l'ancrer est un choix, et le repère se
  **fige à la première frappe** — voir « Boîte d'ajout d'un commentaire »
- Auteur pré-rempli depuis l'utilisateur connecté
- **Bandeau compact**, aux couleurs du morceau (sa pochette floutée, ou sa teinte),
  soudé à la carte du lecteur : pochette, titre, « Prise n », tonalité et **qualité** en
  pastilles, puis une seule ligne — date de la session (lien vers elle), lieu, déposant, nombre
  d'écoutes, nom du fichier déposé (tronqué, en entier au survol) —, la note dessous. Plus court
  que les autres bandeaux « Pochette », exprès : tout ce qui passe avant le lecteur repousse les
  commentaires. Il ne prend pas `.sleeve-banner`, qui couperait ses menus. Colonne
  étroite (requête de conteneur, ≤ 600 px) : le lieu et le fichier s'effacent, « Partager »
  se réduit à son icône et la playlist passe dans le menu ⋮
- **Menu ⋮** de l'en-tête : ajouter à une playlist (colonne étroite), ajouter ou modifier
  la note, modifier la complétude, tempo de la prise, changer de morceau, voir sur YouTube. Ce qui se fait
  rarement n'occupe pas l'en-tête. Un morceau « À nommer », lui, garde son champ « Renommer » sous le lecteur :
  c'est le geste attendu
- **Bandeau du lecteur**, en bas de sa carte : à gauche ce qui touche au son (« Son
  amélioré · Comparer », proposition d'amélioration, recadrage à rétablir), à droite
  **Feuille**, **Pistes** et **Analyse de la prise**, qui se déplient sous la carte, dans cet ordre — hors de la partie
  collée, qui ne doit pas grandir en défilant. Repliés par défaut. « Analyse de la prise » montre la
  grille de la prise, à défaut les accords entendus — voir « Accords d'une prise » et « Grille d'une prise ». « Pistes » sépare les instruments — voir « Pistes séparées
  d'une prise ». « Feuille » donne à lire la feuille de répétition, accords au-dessus des paroles, et les notes de jeu dessous ;
  sans feuille, le bouton dit « Notes de jeu ». Ses réglages et ses mini-partitions restent sur le morceau
- **La feuille suit la lecture** (`TakeSheet.svelte`), si elle est écrite en mesures : la ligne et l'accord en cours s'allument, comme dans
  « Jouer », dont elle reprend le calcul et le dessin (`PlayedSheet.svelte`). Chaque section garde son titre
  - Toucher une ligne y va, sans lancer la lecture : la même règle que la forme d'onde et la grille à côté
  - Seul son cadre défile, jamais la page. Le faire défiler soi-même suspend le suivi, « Revenir à la lecture » le reprend
  - **Feuille pas en mesures** : elle se lit telle quelle, une ligne dit pourquoi elle ne suit pas, et « La mettre en mesures » ouvre l'atelier
    au départ des prises (accords décidés, ou deux prises au moins ; voir « Commencer une feuille »)
  - Prise dont les mesures ne sont pas repérées : la feuille se lit telle quelle, et « Caler cette prise » les fait repérer sur place. Prise
    trop différente de la feuille : l'écran le dit. Grille corrigée à côté : la feuille se recale aussitôt validée
  - Pas sur l'onglet Vidéo, dont le temps n'est pas celui de la piste audio. Pour boucler ou ralentir : « Jouer la feuille », dans le bandeau du morceau
  - **« Corriger »**, en tête du panneau, ouvre « Jouer » en correction, au même endroit : rien ne se corrige sur la page de la prise

## Mini-lecteur

La barre du bas (`MiniPlayer.svelte`), qui survit à la navigation : pochette, morceau, « prise n ·
date » (la cassette d'un enregistrement perso), progression, ▶ / ⏸ et ⏭. Masquée quand la page pilote déjà la même prise.

- **File d'attente** : un bouton, avec le nombre de pistes à suivre, ouvre un volet au-dessus de la
  barre (`PlayerPanel.svelte`). Toucher une piste y saute (`player.jumpTo`) : celles d'avant sont
  passées, la suite reste. Elle se remplit par « Tout écouter », une playlist ou un groupe de prises
- **Au téléphone**, la barre garde ▶, ⏭ et un chevron qui l'ouvre en **plein écran** : grande
  pochette, forme d'onde où l'on se déplace, commandes, « Ouvrir la prise », « Arrêter », et la file.
  Échap, le chevron ou une navigation le referment
- La version de la pochette voyage avec la piste (`RecordingTrack.coverVersion`) quand la liste
  d'où elle part la connaît ; sinon la barre la devine, comme avant (`SongCover.svelte`)

## Navigation

Trois mises en page, toutes dans `src/routes/+layout.svelte` :

| Largeur | Navigation |
|---|---|
| ≥ 1024 px (ordinateur) | barre latérale complète, en sections « Groupe » et « Moi » |
| 641–1023 px (tablette) | **rail** d'icônes à court libellé (76 px) ; compte, admin et pages légales sous « Plus » |
| ≤ 640 px (téléphone) | **barre d'onglets** en bas : Accueil · Agenda · **+** · Morceaux · Plus |

- **Groupe actif** (`GroupSwitcher.svelte`) : en tête de la barre latérale (pastille seule
  dans le rail), à gauche de la barre du haut au téléphone. Logo et nom ; un menu pour
  changer de groupe, choisir **« Mon espace perso »** et ouvrir « Infos du groupe » (`/group`).
  Le menu existe dès qu'il y a un groupe, même seul — l'espace perso en est l'autre entrée —,
  d'où l'absence d'entrée « Mon groupe » dans la navigation
- **« Gérer le groupe »**, pour qui le peut seulement (`canManageGroup`) : dernière entrée de la section
  « Groupe » (barre latérale, rail) et de celle de « Plus ». Elle ouvre l'onglet « Gestion » (`/group?gerer`),
  que rien n'annonçait hors de la page du groupe. Le profil porte « Gérer » à côté de chaque groupe
  concerné, et bascule d'abord sur ce groupe si ce n'est pas l'actif
- **Nom court** (`groups.short_name`, migration 066) : facultatif, 16 caractères au plus. Le
  déclencheur du sélecteur l'affiche à la place du nom, en barre latérale comme au téléphone, où
  un nom long se coupe ; le menu, les bandeaux et tout le reste gardent le nom entier. Saisi avec le
  nom, dans « Gestion » de `/group` ou sur `/admin/groups/[id]` ; vide ou identique au nom, il est retiré
- **L'espace perso s'y choisit comme un groupe, mais n'en est pas un** : l'entrée mène à
  `/perso` sans toucher au groupe actif (le cookie `band_group` ne bouge pas, rien n'est
  rechargé). Sur `/perso`, le déclencheur affiche la photo du compte et « Mon espace perso »
  (« Hors groupe »), et le menu porte **deux coches** : l'espace perso, où l'on est, et le
  groupe actif, qui reste celui des notifications, de « + Ajouter » et de « Infos du groupe ».
  Choisir ce groupe ramène au tableau de bord. Sans aucun groupe, le déclencheur est un simple lien vers
  `/perso`. Une donnée perso reste filtrée par `user_id`, jamais par groupe : l'entrée du
  menu n'est qu'une navigation
- **Changer de groupe garde la section** (`pathAfterSwitch`, `src/lib/group-switch.ts`) : une
  liste se recharge pour le nouveau groupe, une page de détail — qui appartient à l'ancien —
  ramène à la liste de sa section (`/songs/7` → `/songs`), une page hors groupe (espace perso,
  profil, admin) reste telle quelle. Avant, on revenait toujours au tableau de bord
- **+ Ajouter** (`AddMenu.svelte`) rassemble les créations : Enregistrer (`/record`), Envoyer
  un fichier (`/upload`), Nouvelle date (`/sessions?nouvelle`, modale ouverte), Publier
  dans le groupe (`/fil?publier`). Bouton plein sous le groupe sur ordinateur, « + » dans le
  rail, rond central de la barre d'onglets au téléphone, où le panneau monte du bas. Sans
  groupe actif, ne restent qu'Enregistrer et le dépôt dans l'espace perso. **Sur la page
  d'une session**, Envoyer un fichier la présélectionne (`/upload?session_id=`), et
  Enregistrer aussi le jour même — pas une session passée, comme sur la page. Sur la page
  d'un morceau, Envoyer un fichier présélectionne le morceau (`/upload?song_id=`)
- **Plus** (`/plus`) : ce que la barre d'onglets et le rail ne portent pas. D'abord une
  section au nom du groupe actif — Fil (en tête : il n'a pas d'onglet), Playlists,
  Setlists, « Membres, lieux et réseaux » (`/group`), puis « Gérer le groupe » pour ses admins —, ensuite « Changer de groupe »
  avec les **autres** groupes seulement, enfin espace perso, profil, admin, déconnexion,
  pages légales et version. Ni le groupe actif, ni l'agenda, ni le tableau de bord n'y sont
  répétés : la barre du haut porte le premier, les onglets « Agenda » et « Accueil » les deux autres. Avec un seul
  groupe, la section « Changer de groupe » disparaît. L'onglet s'allume aussi sur chacune
  de ces pages
- Un onglet s'allume sur les pages qu'il contient : une prise est sous « Agenda », ou sous
  « Morceaux » ouverte depuis son morceau (voir « Revenir à la session ou au morceau »). Le lien
  actif porte `aria-current` (`page` sur la page même, `true` dans sa section)
- La cloche des notifications reste dans la barre du haut à toutes les largeurs ; le
  logo BandStash mène à la présentation (`/accueil`), le tableau de bord ayant déjà son entrée de
  menu et son onglet. Au téléphone, il se réduit à son vinyle dans le bac
  (`bandstash-icone-inverse.svg`), tout à droite
- **La marque** est BandStash : `static/brand/bandstash.svg` (fond clair), `bandstash-inverse.svg`
  (barre du haut), `bandstash-icone.svg` (onglet du navigateur). L'autre option, RE·CORD, est
  gardée en réserve sans être affichée : `static/brand/record*`, `vinyle.svg` et `AnimatedLogo.svelte`
- Sur l'accueil public et `/accueil`, le logo s'anime une fois à l'arrivée (`BandstashLogo.svelte`) :
  le bac se pose, le vinyle y tombe, l'onde se dresse, le nom sort de part et d'autre. Moins de
  deux secondes, fixe si la réduction des animations est activée, ainsi que sur `/login`
- **« Agenda »** est une seule entrée pour la liste et le calendrier (voir « Agenda : liste et
  calendrier ») ; elle s'allume sur les deux. Au téléphone c'est un onglet, sans raccourci dans la
  barre du haut, qui ne porte que du contexte
- **Fil d'Ariane** : un seul chemin par page. La page d'une prise n'en a pas : elle a deux
  pages d'origine, que dit sa barre de contexte (voir « Revenir à la session ou au
  morceau »). Au téléphone, il se réduit à
  la page parente, « ‹ Agenda » (`.breadcrumb`, `src/app.css`) : tronqué, le chemin
  complet ne disait plus rien
- Les pages de passage (`/upload`, `/record`) nomment la page d'où l'on vient
  (« Session », « Morceaux »…, `src/lib/back-link.ts`) et y reviennent par l'historique,
  position de défilement comprise. Ouvertes directement : la session demandée, sinon le
  tableau de bord

### Transitions

Un petit nombre de mouvements, les mêmes partout, qui disent où l'on va sans faire attendre.

| Mouvement | Quand | Durée |
|---|---|---|
| **Fondu** | d'une section à l'autre, de prise en prise, rubriques, grille / liste, vues, périodes | 120 ms |
| **Entrer / revenir** | vers un objet plus profond, ou retour : fondu et glissement (24 px au téléphone, 8 px au-delà), en sens inverse au retour | 200 ms |
| **Visuel partagé** | la pile d'une playlist, la pochette d'un morceau, la cassette d'un enregistrement perso glissent de la liste à la page, et retour | 250 ms |
| **Surface** | fenêtre, volet du lecteur, mini-lecteur, menu : arrive de son bord, repart plus vite | 120 à 250 ms |
| **Dépli** | prises d'un morceau, commentaires, formulaire de création : fondu et 4 px ; se referme net | 120 ms |

- **Les barres ne bougent pas** d'une page à l'autre : seul le contenu change. L'entrée touchée s'allume
  tout de suite, sans attendre sa page
- **Rien ne s'ajoute à l'attente du réseau** : le mouvement part une fois la page chargée. La lecture
  continue, et un clic pendant le mouvement n'est pas perdu
- Le sens vient de la profondeur de l'adresse (`src/lib/page-motion.ts`, testé) : une section, un objet,
  une prise. « Précédent » et « suivant » du navigateur l'emportent
- **Visuel partagé** : le même `data-visual` dans la liste et sur le bandeau. Hors de l'écran, ou absent
  d'un côté (un morceau sans pochette), la page bouge seule. Ni les sessions ni les setlists, dont le
  visuel n'est pas le même des deux côtés
- **Aucun mouvement** quand l'utilisateur a demandé moins d'animations (une fenêtre garde son seul fondu), si le navigateur n'a pas l'API
  View Transitions (les surfaces et les déplis, eux, s'animent sans elle), si une fenêtre est ouverte au
  moment de partir, ou après un balayage de retour que le téléphone a déjà animé
- Écartés : glissement plein écran, hauteurs animées (une session de vingt prises se recalculerait à
  chaque image), listes en cascade

### Nouvelle version en ligne

Un onglet reste ouvert des jours — le téléphone d'une répétition à l'autre. Après un
déploiement, l'application qu'il a chargée n'est plus celle du serveur, et une navigation
peut viser des fichiers qui n'existent plus.

- L'onglet interroge `/_app/version.json` toutes les 5 min (`kit.version.pollInterval`,
  `svelte.config.js`) et au retour dans l'onglet, où les minuteries ont pu être suspendues.
  La version est l'horodatage du build : tout redéploiement compte, même sans changement
  du numéro affiché
- Une version différente fait paraître un **bandeau discret** en tête du contenu, dans le
  style de celui de la bascule de groupe : « Une nouvelle version de BandStash est en
  ligne. Actualiser la page »
- Les bandeaux (mise à jour, bascule de groupe) sont **collés sous la barre du haut** : un
  bandeau qui défile avec la page se manque dès qu'on a quitté le haut. Leur hauteur est
  publiée dans `--banners-h` pour que la barre réduite du lecteur d'une prise se cale dessous
- **Jamais de rechargement imposé** : il couperait la lecture en cours, un enregistrement
  ou un formulaire entamé. Le bandeau se ferme, et ne revient pas dans cet onglet. SvelteKit
  recharge de lui-même une navigation qui échouerait faute des anciens fichiers
- Rien en développement : la vérification n'existe qu'en build

## Partager un lien vers du contenu

Toutes les pages de contenu sont des permaliens (`/recording/12`, `/sessions/4`, `/songs/7`,
`/playlists/3`, `/setlists/5`, `/posts/8`). Trois choses les rendaient inutilisables dès qu'on les envoyait à quelqu'un.

- **La destination survit à la connexion.** Un lien reçu s'ouvre presque toujours sur une
  session expirée : la page visée est mise de côté dans `?redirectTo=` avant la redirection
  vers `/login`, et rejouée une fois connecté. Sans cela, tout lien partagé atterrissait sur
  le tableau de bord et il fallait redire de vive voix ce qu'on partageait. La valeur vient de
  l'URL, donc de n'importe qui : seul un chemin interne est accepté (`src/lib/redirect.ts`),
  un `//exemple.com` ferait du formulaire de connexion une redirection ouverte
- **Un lien vers un autre de ses groupes bascule le groupe actif.** Tout le contenu est filtré
  par `current_group_id`, gardé en cookie : un membre de deux groupes qui ouvrait un lien vers
  le groupe où il n'était pas en train de travailler recevait « introuvable », le même message
  que pour un id qui n'existe pas. La bascule a lieu dans le `load`
  (`src/lib/server/group-scope.ts`), l'URL est rejouée avec le nouveau cookie, et un bandeau
  l'annonce — le cookie étant commun aux onglets, la taire serait plus déroutant que le dire.
  Le bandeau peut être fermé avec sa croix ; il réapparaît lors d'une nouvelle bascule par lien
- **Seule une vraie navigation bascule** (`isDataRequest` est faux) : coller le lien reçu,
  l'ouvrir depuis un message, revenir de la connexion. SvelteKit précharge les liens **au
  survol** (`data-sveltekit-preload-data` dans `src/app.html`) ; sans cette distinction,
  promener la souris sur un lien changerait le groupe actif de tous les onglets, sans clic.
  Une requête spéculative n'écrit rien
- Sur une requête de données — navigation interne à la SPA, préchargement — la page répond
  donc `409` avec un écran qui nomme le groupe et propose de basculer **au clic**
  (`src/routes/+error.svelte`, via `App.Error.switch_group`). Le contenu d'un groupe dont on
  n'est pas membre, lui, ne produit jamais cet écran : il reste un `404` muet
- Cette bascule ne vaut que pour **ses propres** groupes. Le contenu d'un groupe dont on n'est
  pas membre reste un `404` et jamais un `403` : « accès refusé » confirmerait l'existence de
  la prise à qui ne doit rien en savoir
- Cela vaut aussi pour les liens internes : les notifications stockent des chemins relatifs,
  et la cloche pouvait donc mener à un « introuvable » à l'intérieur de l'application

### Repère et commentaire dans l'URL

Ce qu'on partage d'une prise, c'est presque toujours un passage ou un commentaire précis.

- `?t=` ouvre le lecteur au repère : `?t=83`, `?t=1:23` et `?t=1:02:03` sont acceptés
  (`parseTimecode`, `src/lib/youtube.ts`, partagé avec la saisie d'un repère à l'édition d'un
  commentaire). Le lecteur n'a pas besoin d'être prêt : la demande est rejouée dès qu'il l'est,
  pour l'audio comme pour la vidéo YouTube
- `#comment-<id>` amène le commentaire à l'écran et le met en évidence, en dépliant d'abord les
  plus anciens s'il en fait partie — la même mécanique que les marqueurs de la waveform
- **« Copier le lien pour le groupe »** reprend la position courante du lecteur : partager
  depuis 1:23 partage 1:23 — sur la page de la prise, et sur une ligne de prise si c'est
  elle que joue la barre du bas. Chaque commentaire a le sien, qui porte son repère **et**
  son ancre (`?t=83#comment-5000`) : le destinataire arrive au bon endroit du morceau, pas
  seulement sur la page. Aller chercher l'URL dans la barre d'adresse est la manœuvre qui
  décourage de partager, sur téléphone surtout
- Le presse-papiers demande un contexte sécurisé : s'il est refusé, le lien s'affiche dans un
  champ, sélectionné au focus, pour être copié à la main

### Partager une prise : un seul bouton

Une prise se partage de deux façons — avec le groupe, ou au dehors —, et ce sont deux gestes
de poids très différent : le premier copie un lien, le second crée un accès sans compte. Deux
boutons à long libellé côte à côte prenaient la place de toutes les autres commandes, en
pleine largeur sur téléphone, et la ligne d'une prise ouvrait une modale pour copier un lien.

- **Un bouton 🔗 « Partager »** (`ShareMenu.svelte`) ouvre un petit menu : « Copier le lien
  pour le groupe » (copié d'un geste, le menu confirme puis se referme) et « Lien d'écoute
  public… », qui ouvre sa gestion (`ShareLinkDialog.svelte`). Ce second choix n'apparaît qu'à
  qui peut partager (`canSharePublicly`) une prise qui a de l'audio
- Sur la page de la prise, le bouton garde son libellé à toutes les largeurs, sans s'étirer ;
  le nombre de liens publics actifs y figure en pastille 🌐
- Sur une ligne de prise, c'est une commande comme les autres : au survol à la souris, dans
  le menu ⋮ sous 640 px

Rien de tout cela ne sort du groupe : `/audio/` vérifie la session et le groupe actif comme
le reste. Partager, ici, veut dire partager avec les membres du groupe. Pour faire écouter
une prise à quelqu'un qui n'a pas de compte, c'est un autre lien — voir « Lien d'écoute
public ».

## Lien d'écoute public (`/ecoute/[token]`)

Faire écouter une prise à qui n'a pas de compte : un programmateur, un ami, un ancien
membre. C'est la **seule** porte de l'application qui s'ouvre sans connexion.

- **Un fichier audio, rien d'autre.** La page montre le lecteur (waveform), le titre, la
  date, et pour une prise le nom du groupe et le numéro de prise. Ni commentaires, ni note,
  ni participants, ni lien vers le reste de l'application, sauf l'accueil public et les pages
  légales. Un rappel de droits y figure toujours :
  écoute en ligne uniquement, contenu protégé par le droit d'auteur et les droits voisins,
  écoute personnelle depuis le site, tout autre usage interdit sans autorisation écrite
- **Bandeau « Pochette »** compact, soudé au lecteur : « Brume · écoute privée » en surtitre,
  le titre, le contexte, sur le vinyle du groupe, son **logo** au centre, déjà
  public, ou une cassette pour un enregistrement perso. Jamais la pochette d'un morceau,
  réservée aux membres
- **Écoute seule par défaut, téléchargement en option** : la case « Autoriser aussi le
  téléchargement du fichier » se coche **à la création** du lien (`share_links.allow_download`,
  migration 051) et ne change plus ensuite — pour l'ouvrir ou le fermer, on recrée un lien.
  Sans elle, la page n'a pas de bouton et `/ecoute/[token]/audio?download` répond `403` :
  le refus est côté serveur, pas seulement à l'écran. La liste des liens dit lequel
  autorise quoi. Un lien qui l'autorise sert le fichier nommé d'après le titre
  (« Sunny - prise 3.mp3 ») plutôt que `{id}.mp3`. Ce n'est **pas** une protection
  technique : le navigateur reçoit le flux audio pour le lire, et qui veut l'enregistrer
  y arrivera ; c'est un choix de ce qu'on propose, adossé au rappel de droits. Les liens
  créés avant la migration 051 sont passés en écoute seule
- **Qui partage** (`canSharePublicly`, `src/lib/types.ts`) : une prise est au groupe
  entier, **tout membre** peut créer ou révoquer ses liens, quel qu'en soit l'auteur. Un
  enregistrement perso, **son propriétaire seul**. Les admins n'ont rien de plus
- On y arrive par le menu « Partager » d'une prise (voir « Partager une prise : un seul
  bouton »), et par le bouton « Lien public » de `/perso/[id]` — un enregistrement perso n'a
  pas de lien pour le groupe. Tous deux ouvrent la gestion des liens (`ShareLinkDialog.svelte`)
- Dès qu'un lien est actif, son nombre se voit, **de tous les membres** : une prise écoutable
  au dehors ne doit pas l'être à l'insu des autres. Pastille 🌐 n sur le bouton de la page, et
  sur la ligne de la prise parmi les pastilles à lire, à toutes les largeurs — elle n'y paraît
  que s'il y a un lien, et ouvre leur gestion à qui peut partager
- **Un jeton, pas un drapeau.** Les ids se suivent et se devinent ; le jeton fait 192 bits
  aléatoires. Une table (`share_links`, migration 033) plutôt qu'un id signé : un lien se
  révoque seul, sans toucher au secret des sessions
- **Un lien se recopie**, il ne se recrée pas à chaque partage : chaque lien actif porte
  « Copier », pour tout membre qui peut partager. Le lien est copié d'office à sa création,
  et s'affiche dans un champ si le presse-papiers est refusé. La liste montre aussi la date
  de création, l'auteur, l'expiration et la dernière ouverture de chaque lien
- **Jamais en clair en base** : le jeton vaut un mot de passe, et une sauvegarde
  téléchargée ne doit pas publier d'enregistrements. Il est retrouvé par son empreinte
  (SHA-256), et gardé **chiffré** (AES-256-GCM, clé dérivée d'`AUTH_SECRET`, migration 042)
  pour être recopié : sans le `.env` du serveur, la colonne est illisible. Changer
  `AUTH_SECRET` laisse les liens fonctionner mais les rend impossibles à recopier, comme
  ceux créés avant la migration 042 : ceux-là se recréent puis se révoquent
- **Domaine dédié** : les liens copiés portent `PUBLIC_SHARE_ORIGIN` (domaine réservé au
  public, qui ne sert que `/ecoute/*` et ses ressources — voir `deploy.md`), d'où que le
  membre les copie. Les anciens liens restent valables sur le domaine des membres
- **Expiration toujours** : 1 semaine, 1 mois ou **6 mois** (défaut). Un lien expiré
  n'ouvre plus rien et disparaît de la liste. **Révoquer** supprime la ligne, après une
  confirmation `warning` : c'est sans retour — un lien recréé a une autre adresse, et
  celui déjà envoyé reste mort. Retirer un membre du groupe propose de révoquer ceux qu'il a créés — voir
  « Groupe actif »
- Le jeton est **revérifié à chaque requête**, page comme fichier : un lien révoqué coupe
  aussitôt, lecture en cours comprise. Lien expiré, révoqué ou inventé : même `404`, aucun
  ne doit se reconnaître
- `Referrer-Policy: strict-origin` (le jeton ne fuit pas par un lien sortant ; pas `no-referrer`, qui
  ferait refuser les formulaires de l'application ouverte ensuite dans le même onglet),
  `X-Robots-Tag: noindex`, `Cache-Control: no-store`. Aucun cookie posé
- **Vidéo seule** : pas de lien d'écoute (`400`) — le lien YouTube se partage déjà tel quel
- Le lien tombe avec ce qu'il ouvre (`ON DELETE CASCADE`) : prise, session, groupe,
  enregistrement perso, compte. Un enregistrement perso **classé en prise** garde ses
  liens : ils suivent le son, et se gèrent ensuite comme ceux de toute prise
- Pas de notification au groupe, pas de compteur d'écoutes : la dernière ouverture suffit
  à savoir si un lien sert encore. Les robots qui fabriquent l'aperçu d'un lien collé dans
  une messagerie (WhatsApp, Messenger, Slack, Discord…) ne la comptent pas
- **Aperçu du lien** dans une messagerie : balises Open Graph avec le titre, le contexte
  (groupe, prise, date) et pour image la **miniature du logo du groupe**, ou à défaut
  celle de BandStash (`static/brand/bandstash-apercu.jpg`, 1200 × 630 px). Rien de plus que
  ce que la page montre déjà. L'URL de l'image est absolue, construite depuis le domaine de la requête (`url.origin`)

## Naviguer dans une prise très commentée

Tout est chargé d'un coup (`commentsWithReactions`) : le nombre de commentaires d'une prise
est borné par la taille du groupe. Ce qui manquait n'était pas la pagination, mais de quoi
s'orienter dans la liste.

- **Le lecteur reste à portée, réduit** (`RecordingMiniBar.svelte`) : la forme d'onde et ses
  repères sont l'index de la discussion, ils n'ont pas à disparaître au premier défilement.
  Mais la carte entière, collée, prenait jusqu'à 45 % de la fenêtre — et une vidéo ne se
  collait pas du tout. Quand moins de 40 % de la carte reste à l'écran, une **barre de
  56 px** se colle sous la barre du haut et les bandeaux : ▶ / ⏸, le titre (« Sunny · Prise
  4 », qui ramène au lecteur complet), une forme d'onde réduite où l'on se déplace au clic
  ou aux flèches (±5 s, ±30 s avec Maj), les repères des commentaires — cliquer l'un d'eux
  y amène la lecture et met le commentaire en évidence, comme sur la grande forme d'onde —
  et les temps. Vidéo comprise, avec une simple barre de progression à la place de la
  forme d'onde. La barre ne prend aucune place dans la page : rien ne saute à son
  apparition. Les commentaires portent la marge de défilement correspondante
  (`--comment-scroll-margin`), pour qu'un commentaire visé ne finisse pas dessous
- **Collée en haut, elle peut cacher ce qu'on lit dessous** : deux boutons discrets à son bout
  la **placent en bas** (au-dessus de la barre d'onglets et de la barre du bas) ou la
  **replient** en pastille calée à droite — ▶ / ⏸, la position, et de quoi la déplier. En bas,
  elle prend sa place en fin de page, pour ne pas cacher la fin. Le choix est gardé dans le
  navigateur (`src/lib/recording-minibar.ts`), pour toutes les prises. Pas de glisser-déposer
  libre : deux places suffisent, et une barre lâchée n'importe où cacherait autre chose
- **Commentaire courant** : le dernier commentaire ancré que la lecture a dépassé est marqué
  d'un liseré. Avec « Suivre la lecture », la liste défile toute seule d'un commentaire au
  suivant — on relit les retours au rythme où ils ont été posés. Le défilement n'a lieu qu'au
  changement de commentaire, jamais à chaque quart de seconde
- **Deux ordres** : « Chronologique » (celui de l'écriture, par défaut) et « Dans le morceau »
  (par `timestamp_s` croissant, les commentaires généraux regroupés en fin de liste sous leur
  propre libellé). Sur une prise longuement commentée, c'est le second qu'on suit en réécoutant.
  Les deux boutons n'apparaissent qu'à partir de deux commentaires ancrés
- **Les plus anciens sont repliés** au-delà de 20, derrière « ↑ Afficher les N commentaires
  précédents » : une discussion se lit par la fin, et le formulaire doit rester à portée. Le
  repli ne vaut qu'en ordre chronologique — ailleurs, « les plus anciens » ne sont pas ceux du
  haut. Viser un commentaire replié (marqueur de la waveform, suivi de lecture) déplie d'abord
- Ce repli n'est **pas** de la pagination : rien n'est rechargé, tout est déjà là

## Boîte d'ajout d'un commentaire

Neuf commentaires sur dix tiennent en une phrase : le formulaire ne doit pas occuper un
tiers de l'écran en l'attendant.

- C'est une **zone de saisie de discussion**, pas un panneau de formulaire : le cadre est le
  champ lui-même (pas de `.form-section`), et les actions tiennent sur sa droite
- **Pas de titre ni de libellé visible** : la section s'annonce déjà « Commentaires (n) », et
  le placeholder « Écrire un commentaire… (@ pour mentionner) » porte l'intitulé comme la
  règle du `@`, à l'endroit où l'on va taper. Le libellé reste dans le DOM pour les lecteurs
  d'écran (`hideLabel`)
- Le **bouton d'envoi est dans le cadre**, en rond à droite. Il est **voisin** de la saisie, jamais posés par-dessus : le texte ne passe pas dessous et
  ils restent en bas quand la zone grandit. Cible de 34 px, portée à 40 px sous 640 px — au
  doigt, une cible de 34 px se rate
- Le bouton est **désactivé tant que le champ est vide**, et le raccourci clavier l'est avec
  lui : à vide, rien ne promet un envoi et aucune infobulle du navigateur ne se déclenche.
  L'icône ➤ porte son intitulé en `aria-label` et le raccourci en `title`
- **Deux lignes au repos**, la hauteur du texte dès qu'on écrit (`autogrow`), plafonnée à
  ~8 lignes avant défilement. Le plancher est la hauteur des `rows` demandées, mesurée avant
  toute hauteur imposée
- **Ctrl/⌘+Entrée envoie**, comme la note d'une prise et l'édition d'un commentaire. Le
  raccourci passe avant la liste de mentions : avec un modificateur, l'intention est explicite
- **Où se pose le commentaire** se choisit sous le cadre, entre deux boutons nommés :
  **« ⏱ À 1:23 »** et **« Général »**. Une pastille seule, allumée ou non, ne se
  comprenait pas : on ne savait ni ce qu'elle faisait, ni dans quel état elle était. Le
  choix disparaît quand le lecteur n'a pas de position (rien à ancrer) et sur une cible
  qui ne se lit pas (setlist, suggestion)
- **Le repère se fige à la première frappe.** Avant, il suit la lecture ; dès qu'on écrit,
  il ne bouge plus. On commente ce qu'on vient d'entendre : un repère pris à l'envoi
  tombait 20 ou 30 s plus loin quand on écrivait en écoutant. Si la lecture s'en éloigne
  ensuite (de 2 s ou plus), un commentaire ancré propose « Épingler à 1:58 » pour l'y
  recaler. Vider le champ — ou envoyer — remet tout à zéro
- **Général par défaut** : ancrer est un choix conscient, que l'écran ne fait jamais à la
  place de l'utilisateur — ni selon la pause ou la lecture, ni selon la position. Une fois
  fait, il n'est défait par rien d'autre qu'un clic sur « Général »
- Pendant l'écriture d'un commentaire ancré, un **repère en pointillé** (pastille cerclée)
  apparaît sur la forme d'onde ou la barre de la vidéo, là où il se posera
  (`onDraftAnchorChange`) : il se voit avant d'exister

## Demande de suppression d'une prise

Supprimer une prise est réservé à son déposant et aux admins du groupe. Les autres membres
tombent pourtant sur le doublon, l'essai raté, la conversation enregistrée par mégarde :
ils peuvent **demander** qu'on la supprime.

- **Où** : en bas de `/recording/[id]`, sous les commentaires, « Demander la suppression » ;
  et en mode édition de la session, à la place du bouton « Supprimer » de chaque prise
  qu'on ne peut pas supprimer. Ceux qui en ont le droit trouvent au même endroit de la page
  de la prise **« Supprimer la prise »** (confirmation `danger`, puis retour à la session) :
  la demande y mène, il fallait que la suppression y soit
- **Une simple notification** (`deletion_request`, migration 056), rien d'autre en base :
  « Julie demande la suppression de Sunny — prise 3 », avec le **motif** facultatif
  (200 caractères) en extrait. Elle mène à `/recording/[id]#supprimer`, où les demandes
  reçues s'affichent au-dessus de « Supprimer la prise », motif compris
- **Destinataires** : ceux qui peuvent supprimer la prise et sont membres actifs du groupe —
  son déposant et les admins du groupe. Pas un admin global à ce titre : hors du mode admin, il
  n'est qu'un membre. La fenêtre les nomme avant l'envoi. S'il n'y en a aucun (déposant
  parti, groupe sans admin), elle le dit et n'envoie rien (`409`)
- **Non désactivable**, comme une mention : elle attend une décision de qui la reçoit
- **Redemander remplace** la demande précédente du même membre sur la même prise : motif du
  jour, de nouveau non lue, pas d'empilement dans la cloche. La page dit à qui l'a fait
  qu'il l'a déjà demandé, et quand
- **Pas de suivi** : le demandeur n'est pas prévenu d'un refus — garder la prise, c'est ne
  rien faire. Supprimée, la prise emporte ses demandes (`ON DELETE CASCADE`)
- Qui peut supprimer n'a rien à demander : l'API répond `400`. Passer par
  `src/lib/server/deletion-requests.ts`

## Note d'une prise

`recordings.notes` : une phrase sur la prise elle-même (« reprendre l'intro, trop rapide »),
distincte des commentaires, qui sont datés et signés.

- **Elle s'écrit dans le lecteur**, comme un commentaire : on écrit sur une prise là où on
  l'écoute. Les vues session et morceau l'affichent mais ne la modifient pas
- Sous la ligne de métadonnées de `/recording/[id]` : cliquer la note l'ouvre en saisie,
  Ctrl/⌘+Entrée enregistre, Échap annule. Sans note, « ✎ Ajouter une note », discret, la
  propose, et le menu ⋮ de l'en-tête aussi
- `#notes` ouvre directement la saisie, focus dans la zone de texte — comme `#commenter`.
  C'est la cible du bouton « 📝 Modifier dans le lecteur » sous la note dépliée, du
  « + 📝 » des listes et de l'entrée « Ajouter une note » de leur menu ⋮
- `PATCH /api/recordings/[id]` avec `{ notes }` ; une note vide vaut `NULL`
- Modifiable par tout membre du groupe : c'est une annotation de travail sur la prise,
  pas une parole attribuée à quelqu'un
- Dans les listes, la note tient sur une ligne tronquée sous la prise et se déplie au clic
  sur elle-même. Trois mots de contexte ne valent pas un clic ; une
  note longue, elle, ne doit pas déformer la ligne. **Ni pastille ni icône** : un filet à
  gauche la distingue de la provenance (orange une fois dépliée), un chevron en bout de
  ligne dit qu'elle se déplie. La pastille 📝 qui la doublait coûtait au téléphone une
  rangée de 44 px de haut pour un geste que la ligne faisait déjà Sans note, « + 📝 » prend sa place, et
  sous 640 px c'est l'entrée du menu ⋮ qui la propose
- Pas de notification : une note n'annonce pas de nouveau contenu au groupe

## Écoutes d'une prise

Savoir si les autres ont entendu la prise qu'on a déposée, et plus tard repérer celles
que personne n'écoute plus — c'est le préalable à tout rangement pour gagner de la place.

- **Compté par le navigateur, pas par le serveur audio.** `/audio/[id]` reçoit des requêtes
  par plages, du préchargement, des sauts : une écoute y ressemble à dix, et un survol à une
  écoute. Le lecteur partagé (`player.svelte.ts`) mesure le temps **réellement lu**
  (`ListenMeter`, `src/lib/listen-meter.ts`) : un déplacement dans le morceau (⏭ +10 s, clic
  sur la forme d'onde) et l'écart d'une pause ne comptent pas. Toutes les prises jouées
  passent par ce lecteur, y compris depuis leur page
- **Une écoute = 30 s lues**, ou la moitié d'une prise plus courte. Envoyée une fois par
  lecture (`POST /api/recordings/[id]/listens`) ; finir la prise, ou la reprendre
  depuis son début, et l'écouter de nouveau en refait une. Revenir sur un passage reste la même lecture
- **Une ligne par membre, par prise et par jour** (`recording_listens`, migration 054) :
  elle porte le **nombre de lectures** de ce jour-là (`plays`, migration 067). Ni l'heure ni la
  durée écoutée ne sont gardées. Ce nombre sert à repérer les prises peu
  écoutées, dans `/group/listens`. Le 🎧 reste un nombre de **membres**
- **Le déposant compte comme les autres** : une écoute est une écoute, quel que soit celui
  qui a déposé la prise
- **Où ça se lit** : le groupe ne voit qu'un **nombre** — sur `/recording/[id]`, 🎧 4 dans
  la ligne de métadonnées (« Écoutée par 4 membres » au survol) ; dans les vues session et morceau, dans la
  provenance, à côté du déposant. Rien tant que personne ne l'a écoutée. Nommer les
  auditeurs désignerait par déduction ceux qui n'ont pas écouté
- **Le détail est dans `/group/listens`**, réservé aux admins du groupe (`canManageGroup`,
  admins globaux compris), liée depuis `/group` (carte en tête de « Gestion ») et `/admin` : **toutes** les prises
  avec piste audio du groupe actif, chaque auditeur avec le jour de sa dernière écoute.
  Un tableau : la prise (pochette, morceau, numéro), sa session (feuillet, date), les
  auditeurs — photos en pile, noms regroupés par jour (« Julie, Marc (aujourd'hui) ·
  Thomas (hier) ») —, leur nombre et celui des **lectures**, toutes personnes confondues : le
  détail par membre n'est pas montré. Une prise sans écoute y figure aussi, « Jamais écoutée ».
  La page rappelle que les noms ne se lisent qu'ici ; « Ce qui est compté » déplie le reste (depuis
  quand les écoutes sont enregistrées). Lignes serrées : au téléphone, une prise tient en deux rangées,
  sans photos ni nombre de membres, les noms étant écrits
- **Trois ordres** (`?tri=`) : Écoutées récemment (par défaut), **Moins écoutées** — à lectures
  égales, la session la plus ancienne d'abord : une prise d'hier sans écoute n'est pas délaissée —,
  Plus écoutées
- **Une prise s'y supprime** (corbeille en bout de ligne), par la même route que sur sa page. La
  confirmation `danger` dit ce qu'elle porte : commentaires, playlists, liens d'écoute publics, et si
  c'est une prise de référence, que la ligne signale aussi. Le tri est gardé. Une à la fois : peu
  écoutée ne veut pas dire sans valeur, et son titre mène au lecteur pour la réentendre avant
- **Pas compté** : les enregistrements perso (ils ne sont qu'à leur propriétaire), les liens
  d'écoute publics (voir « Lien d'écoute public » : la dernière ouverture suffit), la vidéo
  YouTube d'une prise, et l'écoute comparée de l'amélioration du son
- Les écoutes partent avec la prise et avec le compte (`ON DELETE CASCADE`). Un membre qui
  quitte le groupe reste parmi les auditeurs : il a écouté
- **Rien avant la migration** : une prise ancienne n'est « jamais écoutée » que depuis le
  déploiement. Un critère « pas écoutée depuis… » ne vaudra qu'après quelques mois. De même, les
  jours d'écoute antérieurs à la migration 067 valent une lecture chacun : c'est un minimum
- Pas de notification, pas de classement montré au groupe : le tri n'existe que pour ses admins

## Édition des commentaires

- Lien « Modifier » sous un commentaire, depuis le lecteur comme depuis les listes dépliées
  des vues session et morceau. Zone de texte sur place ; Ctrl/⌘+Entrée enregistre, Échap annule
- **Réservé à l'auteur** (`canEditComment`), admins compris : un admin peut supprimer le
  contenu d'autrui, pas lui faire dire autre chose. Un commentaire non relié à un compte
  (antérieur à la migration 018) n'est modifiable par personne. L'API répond `403` sinon
- Le texte et l'ancrage (`timestamp_s`) sont modifiables. L'ancrage accepte les secondes,
  `mm:ss` ou `h:mm:ss` et peut être supprimé pour rendre le commentaire général
- Le repère se règle comme à l'écriture : **Général / Ancré** en deux boutons nommés, **−5 s, −1 s, +1 s, +5 s**
  autour de deux champs **minutes / secondes** au pavé numérique (le clavier d'un téléphone n'a pas de « : » sur
  le sien ; au-delà d'une heure, les minutes dépassent 59), on décale plutôt que de retaper, et « Prendre la position du lecteur » quand
  un lecteur est monté. Passer en « Ancré » part de la position du lecteur, sinon de 0:00
- `PATCH /api/comments/[id]` avec `{ content, timestamp_s }` pose `edited_at` ; « (modifié) » s'affiche
  à côté de la date, la date de modification au survol. Les réactions sont conservées
- L'horodatage d'un commentaire **se réduit à l'heure quand il date du jour**
  (`formatDateTime`, `src/lib/date.ts`) : à la date du jour, la date n'apprend rien.
  À l'inverse, **l'année apparaît dès qu'on sort de l'année en cours** (« 17 sept. 2025,
  10:33 »), pour qu'une vieille prise ne se lise pas comme celle d'hier. L'infobulle
  « Modifié le… » garde toujours sa date (`formatDateTimeFull`) — « Modifié le 12:35 »
  ne voudrait rien dire
- Pas de notification au groupe : une modification n'annonce pas de nouveau contenu.
  Seule exception, un membre ajouté en mention par la modification est prévenu

## Suppression des commentaires

- Lien « Supprimer » à côté de « Modifier », confirmation `danger`. **Auteur et admins du
  groupe** (`canDeleteGroupContent`) : contrairement à l'édition, un admin peut retirer le
  commentaire d'autrui. Un commentaire sans compte relié n'est supprimable que par un admin
- `DELETE /api/comments/[id]` : réactions en cascade, et les notifications qui renvoient au
  commentaire (`#comment-<id>`) sont retirées. Sans retour : pas de corbeille

## Liens et vidéos dans les commentaires

- Toute URL `http(s)` écrite dans un commentaire devient un lien cliquable, ouvert dans un
  nouvel onglet (`rel="noopener noreferrer nofollow"`). Le contenu reste du **texte** : il
  est découpé à l'affichage (`src/lib/comment-content.ts`), jamais interprété comme du HTML
- La ponctuation de la phrase n'entre pas dans le lien (« regarde https://… , c'est là ») et
  une parenthèse finale n'y entre que si le lien en ouvre une lui-même
- Un lien **YouTube** ajoute un lecteur sous le commentaire, sous toutes les formes déjà
  reconnues à l'upload (`parseYouTubeVideoId`). Tant qu'on n'a pas cliqué, il n'y a qu'une
  **vignette** : ni iframe, ni script YouTube, ni cookie — une liste de commentaires en porte
  parfois plusieurs. L'iframe (`youtube-nocookie.com`) n'arrive qu'au clic et démarre seule
- Le repère de départ du lien est respecté (`?t=90`, `?t=1m30s`, `?start=90`) et annoncé sur
  la vignette : un lien collé vise souvent un passage précis
- Lancer une de ces vidéos met le lecteur partagé en pause — un seul lecteur à la fois
- Trois lecteurs au maximum par commentaire ; au-delà les liens restent cliquables, sans
  vignette. La même vidéo citée deux fois n'ouvre qu'un lecteur
- Cela vaut partout où les commentaires s'affichent (`CommentList.svelte`) : lecteur, listes
  dépliées des vues session et morceau. **Rien n'est créé en base** : ces vidéos ne sont pas
  des prises, contrairement à « Prises vidéo YouTube »

## Réactions aux commentaires

- Chaque membre peut réagir à un commentaire par 👍 ou 👎, depuis le lecteur comme depuis
  les listes dépliées des vues session et morceau
- Une seule réaction par membre et par commentaire : cliquer l'autre pouce la remplace,
  re-cliquer le même la retire (`DELETE`)
- Sur ordinateur, le survol du compteur d'un pouce affiche les membres ayant posé cette
  réaction ; sur écran tactile, toucher ce compteur affiche la même liste sous le commentaire
- `POST /api/comments/[id]/reactions` avec `{ value: 1 | -1 }`, `DELETE` pour retirer ;
  les deux retournent les compteurs, les listes de votants et `my_reaction`
- Les compteurs affichés sont mis à jour localement, sans rechargement de page

## Playlists (`/playlists`, `/playlists/[id]`)

### Bibliothèque (`/playlists`)

- **Une grille de pochettes**, comme une bibliothèque musicale : la pile de la playlist,
  son nom, le nombre de prises et la durée, et un ▶ posé sur la pochette qui l'enchaîne sans
  quitter la page. Une bascule **grille / liste** (`ViewToggle.svelte`), gardée dans le
  navigateur (`src/lib/library-view.svelte.ts`) ; la liste montre en plus la description
- Toute la carte mène à la playlist (`LibraryCard.svelte`, partagée avec les autres
  bibliothèques ; le conteneur `.library.grid` ou `.library.list` décide de sa forme)
- **« Nouvelle playlist »** est la première case, vide et en pointillés (`LibraryAddCard.svelte`),
  en grille comme en liste : elle déplie le formulaire au-dessus, le curseur dans le nom. `/setlists`
  fait de même, au format de ses affiches

### Fiche d'une playlist

- **Bandeau** (`PlaylistSleeve.svelte`) : une **pile de pochettes** (`PlaylistCover.svelte`), nom,
  description, prises et durée ; ses morceaux floutés en fond. Celle du dessus porte les quatre
  premiers morceaux distincts. Un, deux ou trois se partagent le carré : jamais de case vide ni de
  pochette répétée. La pile se voit dès le premier morceau : à plat, une playlist d'un seul morceau
  était identique à la tuile de ce morceau
- Commandes : « Tout écouter », la prise en cours nommée à côté, puis en icônes « Créer une
  setlist » et « Modifier »
- **Onglets** : Pistes · n, Feuilles, Infos (auteur, dates, contenu, durée)
- **Pistes** (`PlaylistTrackRow.svelte`) : numéro (égaliseur sur la piste en cours), pochette,
  morceau (lien vers lui), « Prise n » (vers le lecteur complet), date, lieu, note de
  playlist, qualité, forme d'onde (`SongWave.svelte`, demandée une fois à l'écran, masquée
  sous 700 px), durée et ▶ cerclé
- Lecture en continu **par le mini-lecteur** : le ▶ du bandeau enchaîne la playlist dans
  l'ordre `position`, le ▶ d'une piste l'enchaîne à partir d'elle, ⏭ passe à la suivante.
  La lecture survit donc à la navigation, comme celle d'une session
- **Feuilles** : la feuille de répétition et les notes de jeu des morceaux qui en ont, celui qu'on
  écoute déplié et marqué « En cours » — c'est en répétant sur une playlist qu'on en a
  besoin. Un point sur l'onglet dit que le morceau en cours en a une
- **« Ajouter des prises »** en dernière ligne, en lecture comme en édition
- **Mode édition** (« Modifier », `PlaylistQueue.svelte`) : réordonner, retirer. Un geste de
  lecture ne doit rien déplacer par mégarde. L'ordre se change au glisser-déposer **et aux
  flèches ↑ ↓**, qui le remplacent au doigt → PATCH `position`. Toucher une piste la lance
  quand même : on réécoute pour décider de l'ordre
- Ajout d'une prise depuis trois contextes : sa page `/recording/[id]`, chaque ligne de prise
  des vues Session et Morceau, ou directement depuis la playlist (recherche par morceau/date)
- Le sélecteur indique les playlists qui contiennent déjà la prise, permet d'en créer une sans
  quitter le contexte, et empêche les doublons ; une nouvelle playlist et sa première prise sont
  créées dans la même transaction
- « × » retire une piste, en mode édition. Le
  retrait est immédiat, sauf si la piste porte une note de playlist : une confirmation
  `warning` la cite, puisqu'elle serait perdue
- **« Créer une setlist »** dans l'en-tête, en lecture, pour tout membre : le même nom, la même
  description, et un morceau par morceau de la playlist, dans son ordre. Une confirmation `info`
  dit ce que la setlist contiendra : plusieurs prises d'un même morceau n'en font qu'un, à la
  place de la première, et les morceaux abandonnés ne sont pas repris. Une copie, sans lien
  gardé : la playlist reste telle quelle, ses notes n'entrent pas dans la setlist, et le groupe
  est notifié comme pour toute setlist. Pas d'opération inverse : un morceau ne dit pas quelle
  prise écouter
- **Suppression** réservée à son auteur et aux admins du groupe (`canDeleteGroupContent`),
  comme une setlist : le bouton n'apparaît pas aux autres et l'API répond `403`. Elle se
  propose en mode édition (ou sur une playlist vide), avec une confirmation `danger` qui
  dit ce qui est perdu : l'ordre et les notes de playlist. Les prises restent dans leurs
  sessions — une playlist ne fait que les désigner. Ses notifications partent avec elle

## Setlists (`/setlists`, `/setlists/[id]`)

Le programme d'un concert ou d'une répétition : des **morceaux** du référentiel dans
l'ordre où on les jouera. C'est ce qui la sépare d'une playlist — celle-ci vise des
**prises** précises, pour réécouter ce qui a été enregistré. On ne programme pas la
prise du 12 mars, on programme « Sunny », et le jour venu on la jouera.

- Une setlist porte un **nom**, une **description**, sa **date de création** et son auteur,
  une **liste de morceaux ordonnée**, un **temps total**, et son propre espace de commentaires
- Créée par tout membre du groupe actif depuis `/setlists` ; nom, description et programme
  se modifient ensuite par tout membre, comme le reste du contenu du groupe
- **Suppression** réservée à son auteur et aux admins du groupe (`canDeleteGroupContent`) :
  le bouton n'apparaît pas aux autres et l'API répond `403`. Elle emporte le programme et
  les commentaires de la setlist, jamais les morceaux du référentiel
- Un **morceau ne figure qu'une fois** par setlist (`UNIQUE (setlist_id, song_id)`) : le
  sélecteur d'ajout marque ceux déjà programmés, et l'API répond `409`. Les morceaux
  `abandonne` ne sont pas proposés — comme au dépôt d'une prise
- Un morceau se programme depuis la setlist (sélecteur de `/setlists/[id]`) **ou** depuis le
  référentiel — la liste `/songs` comme la page d'un morceau `/songs/[id]` —, qui liste les
  setlists du groupe en signalant celles où il figure déjà. Une setlist et son premier morceau
  se créent dans la même transaction, comme pour une playlist

### Bibliothèque et fiche

- **`/setlists`** : une grille d'**affiches de concert** (`SetlistPoster.svelte`) — le groupe, le
  nom, les quatre premiers titres — ou une liste, au choix (`ViewToggle.svelte`). Trop petite pour son
  texte, l'affiche garde des lignes à la place des titres
- **Bandeau** (`SetlistSleeve.svelte`) : la scène où elle sera jouée, projecteurs et public
  (`ConcertScene.svelte`, le même décor que l'affiche ; quatre éclairages, selon l'id). Le nombre
  de morceaux et la durée s'y lisent en grand : c'est ce qu'on vérifie avant un concert
- **Onglets** : Programme · n, Commentaires · n, Infos (auteur, dates, morceaux sans durée avec un
  lien vers leur fiche, « Supprimer la setlist »). Les commentaires sont masqués et non démontés :
  un brouillon survit au changement d'onglet. `#comment-<id>` et `#commenter` ouvrent leur onglet
- **Programme** (`SetlistProgram.svelte`) : numéro, pochette, titre, puis tonalité, tempo et
  compositeur **s'ils sont connus** — une colonne de tirets n'aiderait personne —, statut d'un
  morceau pas encore au répertoire, liens vers la **feuille de répétition** et les **partitions
  PDF** quand il y en a (`/songs/[id]#partitions` y mène), durée et, dessous, la **durée
  jouée à la fin de ce morceau** (`runningTimes`, `src/lib/setlist-running-time.ts`). Elle prend
  « ≈ » dès la première durée inconnue, et le garde ensuite
- « Ajouter des morceaux au programme », en dernière ligne, ouvre l'édition et le choix

### Photo d'une setlist

La scène dessinée peut laisser la place à une image : la salle, l'affiche du concert.

- Mêmes gestes et mêmes règles que la photo de bandeau d'une session (voir plus haut) : « Photo »
  dans le bandeau tant qu'il n'y en a pas, puis remplacer, retirer et régler le voile en mode édition,
  le bandeau en aperçu et rien d'appliqué avant « Enregistrer ». Tout membre, **8 Mo** au plus
- **Deux cadrages**, chacun taillé au centre de l'original, qui n'est pas gardé : 1600 × 600 pour le
  bandeau, 480 × 640 pour l'affiche de `/setlists` et la carte du fil. Sur l'affiche, le nom et les
  titres restent écrits par-dessus, sous un voile fixe
- En base (`setlist_photos`, migration 065) : elle suit la setlist dans `pg_dump` et part avec elle.
  Pas dans l'archive JSON d'un groupe, pas de notification, pas de reprise dans un programme de travail
- Servie par `GET /api/setlists/[id]/photo` aux **seuls membres du groupe**. Passer par
  `src/lib/server/setlist-photos.ts`

### Ordre et temps total

- L'ordre se change **au glisser-déposer** et **aux flèches ↑ / ↓**. Les flèches ne
  doublent pas le glisser : elles le remplacent au doigt, le drag HTML5 n'existant pas sur
  écran tactile — et une setlist se réordonne surtout depuis un téléphone, en répétition.
  Sous 640 px, la poignée disparaît plutôt que de promettre ce qu'elle ne fait pas
- L'ordre est un brouillon jusqu'à « Enregistrer », qui le persiste par
  `PATCH /api/setlists/[id]/items` : l'appel réécrit tout le programme dans une transaction. Les positions passent d'abord en négatif : sans
  cela, `UNIQUE (setlist_id, position)` refuserait les états intermédiaires. Même règle
  au retrait d'un morceau, qui réindexe 1, 2, 3… sans trou
- Le **temps total** ne se stocke pas : il se somme à la lecture depuis
  `songs.reference_duration_s`. Le stocker obligerait à le recalculer à chaque durée de
  référence modifiée dans `/songs`, et il serait faux entre-temps
- Les morceaux sans durée de référence sont **comptés à part**, pas pour zéro : le total
  s'affiche alors précédé de « ≈ », et un renvoi vers `/songs` dit où renseigner ce qui
  manque. Un total muet sur ce qu'il ignore se lirait comme un total exact

### Commentaires d'une setlist

- Même espace de commentaires que celui d'une prise, même composant (`CommentsPanel`) :
  réactions 👍/👎, mentions `@pseudo`, édition par l'auteur, liens et vidéos YouTube
- Une seule table : `comments` porte soit `recording_id`, soit `setlist_id`, jamais les
  deux (contrainte `comments_target`, migration 029). Une seconde table aurait dupliqué
  les réactions, les mentions et l'édition pour n'en tirer aucune différence de fond
- **Pas de repère** : une setlist ne se lit pas, il n'y a pas de position où ancrer un
  commentaire. `timestamp_s` y reste `NULL`, l'édition ne propose pas d'ancrage, et l'API
  refuse un `timestamp_s` sur une setlist
- Les commentaires disparaissent avec la setlist qu'ils discutent (`ON DELETE CASCADE`)

### Partage et notifications

- `/setlists/[id]` est un permalien comme les autres : la destination survit à la connexion,
  et un lien reçu visant un autre de ses groupes bascule le groupe actif — voir
  « Partager un lien vers du contenu »
- Une notification `setlist` à la création, une notification `comment` (ou `mention`) par
  commentaire, pour tous les membres sauf l'auteur
- Le tableau de bord reprend les setlists créées et leurs commentaires dans son flux
  d'actualité — voir « Tableau de bord »

## Espace personnel (`/perso`)

Un carnet à soi, hors de tout groupe : les idées enregistrées au salon, une partie
travaillée seul, une vidéo repérée. Rien n'y est partagé tant qu'on ne le publie pas.

- **Personnel, pas groupe-scopé** : `/perso` montre les enregistrements de l'utilisateur
  connecté, quel que soit le groupe actif, et à lui seul. Aucun admin — global compris —
  ne voit l'espace d'un autre. Un enregistrement d'autrui répond `404`
- **Son visuel est une cassette** (`Cassette.svelte`), dans une teinte de la même palette que les morceaux, tirée de son id : ni le disque
  d'un morceau, ni le feuillet d'une session, pour ne pas le prendre pour une prise du groupe. Ses
  bobines tournent pendant qu'il joue. Le bandeau de `/perso` et celui de `/perso/[id]`
  (`PersonalSleeve.svelte`) la portent en grand, avec leurs commandes ; le surtitre dit qui y a accès
- **La liste** est faite des mêmes pistes que les prises (`TrackRow.svelte`) : « Publier », « Classer »
  et ▶ sur la ligne, les deux premiers dans un menu ⋮ au téléphone
- **« Ajouter »**, dans le bandeau, déplie le formulaire ; il est ouvert d'office quand l'espace est
  vide, et par `/perso?ajouter`. « Supprimer l'enregistrement » est en bas de sa page, comme pour une prise
- Un enregistrement perso (`personal_recordings`) a un **titre**, une **note** libre, une
  piste audio, une vidéo YouTube, ou les deux — comme une prise, contrainte
  `personal_recordings_source`. Il n'a **ni session, ni morceau, ni numéro de prise** :
  ce n'est pas une prise du groupe, et il ne se numérote avec rien
- Trois façons d'en ajouter : déposer un fichier, **enregistrer en direct** (le même
  `AudioRecorder` que `/record`, même copie de secours), coller un lien YouTube. Même
  chemin que l'upload d'une prise : réception en flux, conversion mp3 192 kbps, durée
  ffprobe, doublon par hash — ici **dans son propre espace** (`409`)
- Un fichier ou un enregistrement qui contient **plusieurs morceaux** se découpe sur les
  blancs, chaque passage devenant un enregistrement perso — voir « Découpe vers l'espace perso »
- Les fichiers vivent dans `AUDIO_DIR/perso/{id}.mp3` et sont servis par
  `/audio/perso/{id}.mp3`, **toujours par Node**. La route laisse passer le propriétaire,
  et un membre du **groupe actif** si l'enregistrement y est publié — rien d'autre
- **Lecture par la barre du bas**, comme une prise (`player.svelte.ts`) : chaque ligne de
  `/perso` a son ▶, « Tout écouter » enchaîne la liste, et la page `/perso/[id]` greffe sa
  forme d'onde sur le même média — la lecture survit à la navigation. Une piste perso est une
  `PersonalTrack` (`personal: true`) : son `recordingId` est l'id de `personal_recordings`,
  sans rapport avec celui d'une prise, donc **on compare les pistes par `sameTrack`**
  (`player.isRecording`, `isPersonal`, `isCurrent`), jamais par `recordingId` seul. La
  barre montre « espace perso » à la place de « prise n » et mène à `/perso/[id]`. Lancée depuis
  une publication (fil ou `/posts/[id]`), la piste porte `sharedBy` : la barre dit « partagé par
  Julie » et mène à la publication, la page perso n'étant qu'à son propriétaire. Une vidéo
  seule n'y joue pas ; une playlist ne désigne toujours que des prises. La page d'un lien
  d'écoute public garde son propre `<audio>` (`MediaPlayer` sans `shared`)
- Titre et note se modifient depuis `/perso/[id]`, par le propriétaire seul
- L'en-tête de la liste affiche l'**espace disque** occupé par ses pistes audio. Un
  enregistrement publié compte chez son propriétaire, jamais dans le volume du groupe

#### Classer un enregistrement perso dans une session

Le carnet sert aussi à capter ce qu'on n'a pas eu le temps de ranger : la session qu'on a
oublié de créer avant de jouer, l'idée venue seule. Elle se range après coup.

- **« Classer dans une session »** depuis la page de l'enregistrement, depuis sa ligne dans
  `/perso`, et d'emblée après un enregistrement fait sur place (`/perso/[id]?classer`,
  comme `?publier`). La modale demande la session — existante ou créée à la volée — et le
  morceau, avec la création de morceau sur place (voir « Morceau absent du référentiel »).
  Elle propose la session tenue **le jour de l'enregistrement** (sa création moins sa
  durée), pas celle du jour où on le classe : on range souvent après coup
- L'enregistrement **déménage** : le fichier passe de `AUDIO_DIR/perso/` à `AUDIO_DIR`, la
  prise le remplace, la ligne perso disparaît. Un seul exemplaire du son, une seule place
- Ses **publications partent avec lui**, et leurs commentaires : la modale les nomme avant
  de valider. La prise, elle, se commente dans le groupe
- Une prise n'a pas de titre — elle s'appelle « morceau, prise n ». Le titre et la note de
  l'enregistrement finissent donc dans la **note de la prise**, plutôt que d'être perdus
- Le même son déjà déposé comme prise du groupe (`file_hash`) répond `409`, comme à l'upload
- Le fichier est copié **dans la transaction**, avant le point de non-retour : un échec
  laisse l'enregistrement perso entier, et la copie inachevée est effacée. Les octets
  d'origine ne partent qu'une fois la prise acquise
- Une notification `recording` au groupe, comme pour un upload, qui rejoint au besoin celle
  des prises déposées juste avant dans la session
- **Supprimer** un enregistrement perso emporte son fichier, ses publications, leurs
  commentaires et leurs notifications : la confirmation (`danger`) dit combien. C'est le
  sens du choix « renvoi plutôt que copie » : l'auteur garde la main sur ce qu'il a publié
- La suppression d'un compte emporte son espace, fichiers compris

## Publications (`/posts/[id]`)

Ce qu'un membre apporte au groupe depuis l'extérieur des répétitions. Trois types :

| Type | Contenu |
|---|---|
| `recording` | un enregistrement de son espace perso, par **renvoi** (pas de copie du fichier) |
| `youtube` | une vidéo YouTube, sans passer par l'espace perso |
| `song_suggestion` | un morceau à proposer : titre, artiste d'origine, lien YouTube pour l'écouter |

Chacune porte un **message** facultatif (« écoutez le pont, j'ai changé les accords »).

- Publiée dans le **groupe actif**, depuis le fil (`/fil`, « + Publier »), depuis `/perso`
  (« Publier dans … ») ou depuis la page d'un enregistrement perso. Un même enregistrement se publie dans **plusieurs groupes** —
  une publication par groupe, chacune avec sa discussion — mais une seule fois par groupe
  (`UNIQUE (group_id, personal_recording_id)`, `409`)
- Publier **depuis un enregistrement précis** (bouton de sa ligne ou de sa page) ne
  redemande ni le type ni l'enregistrement : il ne reste que le message. Depuis le bouton
  général, les choix sont « Enregistrement », « Nouveau lien YouTube » et « Suggestion de
  morceau ». Une vidéo de l'espace publiée porte le badge « Vidéo » côté groupe
- Un **enregistrement** vient de trois sources : « Déjà dans mon espace » — une vidéo déjà
  rangée s'y trouve, avec la mention « (vidéo) » —, « Fichier » ou « Enregistrer » (le même
  `AudioRecorder`, même copie de secours). Un fichier déposé ou enregistré là est **rangé
  dans l'espace perso puis publié** : pour dire « je viens d'enregistrer une idée, écoutez »,
  on n'a plus à passer par `/perso`. L'espace reste l'endroit où il vit — la publication
  le désigne sans le copier, et le supprimer de l'espace retire la publication
- Ces deux étapes passent par les routes existantes (`POST /api/personal` puis
  `POST /api/posts`), **rien de neuf côté serveur**. Si la publication échoue après l'envoi,
  rien n'est perdu ni à moitié fait : l'enregistrement est entier dans l'espace, l'écran le
  dit, et « Publier » ne refait que la publication, sans renvoyer le fichier
- **Quand aucune session ne convient** : sous le champ « Session » de `/record` et `/upload`,
  « Aucune session ne convient ? Publier dans le groupe » ouvre le même formulaire avec le
  fichier déjà choisi (ou enregistré, recadrage compris), ou la vidéo YouTube déjà collée.
  Ne restent que le titre et le message : une idée jouée seule, un essai chez soi, n'a pas
  à faire naître une session. Rangé dans l'espace perso puis publié, comme ci-dessus, et
  l'écran mène à la publication. Pas pour un lot de fichiers ni une découpe
  (`initialAudio`, `initialVideoUrl` de `PublishDialog.svelte`)
- Le formulaire ne se ferme ni à Échap ni au clic à côté pendant un enregistrement ou un
  envoi : ce qu'on vient de capter ne doit pas tenir à une touche
- `/posts/[id]` est un permalien comme les autres : destination conservée à la connexion,
  bascule de groupe actif sur un lien visant un autre de ses groupes
- Lecteur sur la page : waveform pour un enregistrement audio, lecteur YouTube pour une
  vidéo (onglets si l'enregistrement a les deux), rien pour une suggestion sans lien
- **Bandeau « Pochette »** selon le type, avec l'auteur, la date et les commandes (« Modifier
  le message », et pour une suggestion « Ajouter au référentiel » ou « Voir le morceau ») :
  la cassette pour un enregistrement, la vignette de la vidéo nette à droite et floutée en
  fond pour une vidéo, un mot scotché au mur pour une suggestion (« Et si on jouait… »,
  `SuggestionNote.svelte`, aussi sur sa carte du fil) — ou le disque ou la pochette du morceau, une fois au
  référentiel. Le message suit le bandeau ; « Supprimer la publication » est en bas de
  page, à l'écart
- **Commentaires** : même espace que ceux d'une prise ou d'une setlist (`CommentsPanel`,
  réactions, mentions, édition). La table `comments` gagne une troisième cible, `post_id`
  (`comments_target` : exactement une des trois). Un commentaire s'**ancre** sur une
  publication qui a un lecteur (audio ou vidéo) ; une suggestion le refuse (`400`) — son
  lien d'écoute est une citation en vignette, comme dans un commentaire, sans position à suivre
- **Pouces** 👍/👎 sur la publication elle-même, pas seulement sur ses commentaires
  (`post_reactions`, migration 032) : réagir sans avoir à écrire. Mêmes règles qu'un
  commentaire — un pouce par membre, re-cliquer le retire, l'autre le remplace. Les noms
  s'écrivent sous les boutons (« Marc, Julie et 3 autres »), lisibles au doigt comme à la
  souris. Pas de notification : un pouce n'annonce pas de contenu. Seules les publications
  en portent — sur une session ou une prise, le signal n'aurait pas de sens
- **Droits** : le message se modifie par l'auteur seul (`canEditPost`). La suppression
  revient à l'auteur et aux admins du groupe (`canDeleteGroupContent`). Retirer une
  publication ne touche jamais l'enregistrement perso qu'elle montre
- Un membre qui quitte le groupe laisse ses publications, comme ses prises
- Sous le lecteur d'un enregistrement publié, une ligne rappelle que ce n'est **pas une
  prise** : il s'écoute et se commente comme elle, mais n'apparaît ni dans les sessions ni
  dans les morceaux, et on l'y chercherait. À son auteur, elle propose de le classer
  (`/perso/[id]?classer`) en disant que la publication et ses commentaires partiront avec lui

### Suggestion de morceau

- Une suggestion **n'entre pas** d'elle-même dans le référentiel : lancer une idée ne doit
  pas remplir `/songs` de titres que personne n'a retenus
- « Ajouter au référentiel » — tout membre — crée le morceau au statut
  `proposition_de_travail`, avec titre et artiste d'origine, et le relie à la
  publication (`posts.song_id`). Le bouton devient alors « Voir le morceau »
- Un morceau du même titre existe déjà dans le groupe : `409`, avec le lien vers lui
- Supprimer le morceau du référentiel délie la suggestion (`ON DELETE SET NULL`), qui
  redevient ajoutable

### Actualité et notifications

- Une notification `post` pour tous les membres sauf l'auteur, à la publication ; les
  commentaires d'une publication notifient `comment` / `mention` comme ailleurs
- L'activité récente du tableau de bord reprend les publications et les commentaires
  qu'elles reçoivent

## Fil d'actualité (`/fil`)

Tout ce qui se passe dans le groupe, du plus récent au plus ancien, en cartes qui se
lisent et se discutent sur place — là où « Activité récente » du tableau de bord ne fait
que signaler, en lignes qui mènent ailleurs. Les deux coexistent : le tableau de bord
reste la vue d'ensemble, et y renvoie par « Tout le fil d'actualité → ».

- Entrée dans la barre latérale, juste sous le tableau de bord. Au téléphone, il n'a pas
  d'onglet : trois chemins le rendent visible de partout — la première entrée de « Plus »,
  « Tout le fil → » à côté du titre « Activité récente » du tableau de bord, et le pied
  du menu des notifications
- **Rangé par jour** : « Aujourd'hui », « Hier », « Samedi 19 décembre » en intitulé, et l'heure seule
  sur chaque carte. Ni cadre ni fond : un filet sépare deux nouvelles, le contenu s'aligne sous le
  nom de l'auteur (pleine largeur au téléphone)
- **« Publier dans le groupe »**, première ligne du fil, vide et en pointillés, ouvre le formulaire sur
  place (pas dans la vue Commentaires, où une publication ne paraîtrait pas) — voir « Publications ». La nouvelle
  publication arrive en tête du fil, sans changer de page. `/fil?publier` l'ouvre d'emblée
  (c'est la cible du « + Publier » du tableau de bord et de « Publier dans le groupe »
  du menu + Ajouter, y compris depuis le fil lui-même)
- **Ce qui y figure**, à sa création : publications, sessions, prises, setlists,
  playlists, bilan de l'année — les **nouveautés** — et les **commentaires**, de toutes les cibles (prise,
  setlist, publication)
- **Trois vues**, en tête de page : **Tout** (par défaut), **Nouveautés**, **Commentaires**
  (`?vue=nouveautes`, `?vue=commentaires`). Dans l'URL : la vue est rendue par le serveur,
  se partage, et « Tous → » de la vue Commentaires du tableau de bord y mène. Basculer ne
  fait ni défiler ni empiler l'historique. Une vue inconnue retombe sur Tout. Elles se
  présentent en onglets, comme les rubriques d'une page (`.page-tabs`), mais ce sont des liens
- **Strictement chronologique.** Un commentaire ne fait pas remonter sa cible : il est son
  propre élément, daté de son écriture. Un fil qui se réordonne se relit mal dans un petit
  groupe
- **Les commentaires sont regroupés**, comme les prises : ceux d'un même jour sur une même
  cible forment une carte (« Marc et Julie ont commenté », « sur Sunny — prise 3 · … »).
  Une discussion de dix réponses est une nouvelle, pas dix. La carte cite les 5 derniers
  dans l'ordre de la discussion, chacun menant à lui-même (`#comment-<id>`, au repère
  `?t=` s'il en a un), puis « Répondre → » (`#commenter`). Une **citation**, pas la
  discussion, le long d'un filet : ni pouces ni saisie sur la carte, on réagit là où elle vit, avec le lecteur
  pour les repères. Ceux d'une publication ou d'une setlist se lisent aussi sous leur carte
  quand elle est dans la page — la vue Nouveautés évite ce doublon
- **Les prises sont regroupées** : celles qu'un même membre dépose le même jour dans une
  même session forment une seule carte (« Marc a ajouté 6 prises »). Une répétition
  découpée en douze prises est une nouvelle, pas douze. La carte en montre 5 et renvoie
  à la session pour la suite ; chaque prise s'écoute dans la barre du bas
- **Chaque carte montre l'objet dont elle parle**, avec le visuel de sa page : feuillet d'une session,
  pochette d'un morceau, pile d'une playlist, scène d'une setlist, cassette d'un enregistrement
- **Une publication** se montre en entier : message, lecteur, vignette YouTube (iframe au
  clic seulement), suggestion avec « Ajouter au référentiel », pouces, commentaires
- **Un enregistrement perso publié s'écoute comme une prise** : sa cassette, son titre, sa durée et un
  ▶ qui le joue dans la barre du bas ; les bobines tournent pendant la lecture. Pas de waveform : un
  fil peut en porter dix, et rien n'est téléchargé avant qu'on lance la lecture. La page de la
  publication garde la waveform et l'ancrage des commentaires
- **Commentaires sur place** sous les publications et les setlists : les 2 derniers, les
  précédents se déplient sur la carte. « Commenter », à côté des pouces, ouvre la zone de saisie,
  curseur dedans : ouverte sous chaque carte, elle prenait plus de place que la nouvelle (`CommentsPanel` en mode
  `inline` : ni titre ni tri, pas d'ancrage — il n'y a pas de lecteur à suivre). Tout est
  chargé avec la page : une discussion est bornée par la taille du groupe
- **« Charger plus »**, par pages de 20. Pagination **par curseur** (horodatage + clé de
  l'élément), pas par `offset` : le fil bouge pendant qu'on le lit, et un décalage ferait
  sauter ou doubler des cartes. Une seule requête (`UNION ALL`, `src/lib/server/feed.ts`)
  ordonne toutes les sources, pour qu'un type très actif ne cache jamais les autres
- Le curseur garde la précision de Postgres (microsecondes), repassé en texte : un `Date`
  JavaScript la perdrait et le curseur ne retrouverait plus sa ligne
- Une carte qui a changé de page entre deux chargements (prise ajoutée à une série du
  jour) n'est pas affichée deux fois
- Lié au groupe pour lequel il a été rendu : si un autre onglet a changé de groupe,
  « Charger plus » reçoit `409` et la page se recharge sur le nouveau groupe

## Référentiel de morceaux (`/songs`)

- Géré par tout membre du groupe actif (pas réservé aux admins) — scope toujours par `current_group_id`
- Ajout : titre (unique dans le groupe), tonalité, statut, année, durée de référence,
  tempo — voir « Tempo d'un morceau et de ses prises »
- **Composition du groupe ou reprise**, choisi en tête du formulaire (`SongFields.svelte`) :
  c'est ce qui dit quoi écrire où. Pas de colonne en base — une reprise est un morceau qui
  a un artiste original (`original_artist`) :
  - **Composition du groupe** : « Écrit par » (`composer`), facultatif — les membres qui
    l'ont écrit, vide pour tout le groupe. Ni le nom du groupe ni un « artiste » à saisir :
    le groupe est implicite. L'année est celle de la composition
  - **Reprise** : « Artiste ou groupe original » obligatoire (`400` sinon), « Compositeur »
    facultatif quand il diffère de l'interprète, année de sortie, et la recherche Deezer,
    qui n'est proposée qu'ici
  - Passer de l'un à l'autre ne perd pas la saisie ; enregistrée en composition, la fiche
    n'a jamais d'artiste original (`parseSongForm`, `src/lib/server/songs.ts`)
  - L'en-tête d'un morceau le crédite comme un album (`songCredit`, `src/lib/songs.ts`) :
    le **nom du groupe d'abord**, en interprète — reprise ou non, c'est lui qui le joue —,
    puis l'origine : « The Lambda · écrit par Julie », « The Lambda · reprise de Stevie
    Wonder (1972) »
- Modification possible après coup, dans le tableau (mode édition) ou depuis la page du
  morceau — voir « Vue morceau »
- Statut `abandonne` → masqué dans le sélecteur d'upload, prises existantes conservées ; reste visible et modifiable dans `/songs`. Les propositions de travail restent disponibles.
- Suppression bloquée si des prises existent pour ce morceau
- Liste affiche tous les statuts du groupe actif, avec nombre de prises (`take_count`)
- **Liste ou grille** (`ViewToggle.svelte`), au choix, gardé dans le navigateur ; en liste d'office,
  un répertoire se parcourant à ses titres et statuts :
  - **Liste** (`SongListRow.svelte`) : pochette, titre, compositeur / reprise / année, tonalité et
    tempo s'ils sont connus, statut, nombre de prises et **dernière session** où il a été joué
  - **Grille** (`LibraryCard.svelte`) : la pochette bord à bord, ou le disque du morceau sur un
    carton à sa teinte (`SongTile.svelte`)
- **« Nouveau morceau »** est la première case, vide et en pointillés, comme dans les autres
  bibliothèques. Elle s'efface dès qu'une recherche ou un filtre est actif, pour ne pas se lire comme
  un résultat, et en mode édition ; quand rien ne correspond, l'ajout se propose sous le message
- **▶ fait écouter le morceau** sans ouvrir sa page : sa prise de référence, sinon la dernière —
  la même règle que sur sa page
- Le **statut** est un point de couleur et son nom, sans badge : il change rarement, il n'a pas à
  dominer la liste. Toute la ligne, ou la carte, mène au morceau
- **« Modifier »** passe au **tableau** (mode édition) : colonnes triables, édition sur place,
  suppression. Recherche, filtres et tri y restent (`LibraryToolbar.svelte`, partagée avec
  `/sessions`)
- **Tri**, dans la barre de filtres des deux modes : titre, année de composition (ou de
  sortie pour une reprise), dernière session, nombre de prises, statut. Chaque critère part dans son sens le
  plus parlant (A → Z, du plus ancien au plus récent, le plus de prises d'abord), et la
  flèche voisine l'inverse ; son infobulle dit le sens dans les mots du critère. Un
  morceau sans année, ou jamais joué, reste en fin de liste dans les deux sens. Le sélecteur
  reste en mode édition : le tableau n'a pas de colonne pour l'année ni la dernière session
- Filtre « À nommer » et étiquette sur les morceaux créés à la volée sous un titre
  provisoire — voir « Morceau absent du référentiel »
- Chaque ligne porte **« Setlist »**, en liste et dans le tableau — au survol à la souris en
  lecture, pas au téléphone, où la place va au titre —, avant « Modifier » et « Supprimer » dans le tableau : on parcourt le
  référentiel pour bâtir un programme bien plus souvent que pour corriger une fiche, et la
  destruction reste en dernier. Même sélecteur qu'en vue morceau
  (`AddToSetlistButton.svelte`), et rien ne s'affiche sur un morceau `abandonne`

## Agenda partagé (`/agenda`)

La vue « Calendrier » de l'agenda — voir « Agenda : liste et calendrier ».

- Vue mensuelle, la vue d'arrivée, en grille 7 colonnes (lundi → dimanche), navigation mois par mois. Ni cadre ni
  colonnes tracées, un filet par semaine : ce sont les dates qui ressortent. Le jour choisi est en
  prune, aujourd'hui en orange pâle
- Chaque membre peut ajouter sur n'importe quel jour un événement :
- `indisponibilite` — indisponibilité personnelle, liée à `user_id` et sans `group_id`
- `repetition` | `concert` | `studio` | `autre` — événement de groupe, lié au groupe actif ;
  ces quatre types reflètent exactement `sessions.type`
- Une activité de groupe est enregistrée une seule fois dans `calendar_events`. La migration
  060 conserve les identifiants. `session_details` porte son éventuelle session, ses participants
  réels et son auteur. La vue `sessions` réunit les deux pour les lectures.
- Depuis l'agenda, « Ajouter une prise » et « Enregistrer » ouvrent l'activité choisie.
  La session est créée à la validation du classement ou de l'envoi, avant le transfert audio.
  En cas d'échec du transfert, la session reste disponible pour réessayer.
- Les sélecteurs de prise proposent les activités planifiées. Si plusieurs activités tombent
  le même jour, le membre choisit. Une date commune ne suffit jamais à fusionner deux activités.
- Chaque événement peut avoir `title`, `notes` et `location`
- Les indisponibilités affichées sont celles des utilisateurs membres du groupe actif, avec les
  jours où un autre groupe les prend (voir « Présences »)
- Clic sur un jour → panneau détail : liste des événements du jour + formulaire d'ajout. Toucher une
  date fait de même, avec ou sans session, dans toutes les vues ; « Ouvrir la session » est dans le panneau
- Dans ce panneau, un événement est une **fiche** : type et titre, avec la corbeille, puis
  heure, lieu, notes et session, et enfin ses sections Programme de travail et Présences.
  Une session sans titre n'y répète plus son type
- **Sur grand écran** (fenêtre ≥ 1200 px), le panneau devient une **colonne à droite du mois** :
  le mois reste en place quand on change de jour, et la colonne reste à l'écran en défilant sur
  elle-même. Elle ne montre qu'une chose à la fois, le jour ou son formulaire d'ajout. Sans jour
  choisi, elle liste les dates du mois, qui ouvrent leur jour au clic
- **En dessous de 1200 px, le panneau se superpose au calendrier**, saisie comprise : dessous, il
  s'ouvrait hors de l'écran. Carte flottante de 360 px, du côté opposé au jour choisi, ou en bas de
  l'écran au téléphone. Le calendrier reste utilisable derrière ; la croix ou Échap la ferme (Échap
  jamais pendant une saisie). En vue jour, le panneau tient à côté de la grille dès 800 px ; plus
  étroit, il est dessous et seule la saisie se superpose
- Pendant une saisie, « Annuler » et « Enregistrer » restent collés en bas du panneau
- **Au téléphone** (≤ 640 px), la grille du mois remplit l'écran et le panneau s'ouvrait
  dessous, hors de vue. Choisir un jour **replie le mois sur sa semaine** : il ne reste que
  cette rangée, le panneau juste dessous, et l'on remonte au titre du mois si l'on avait
  défilé. Un lien vers une date (`?date=`) s'ouvre de même, semaine visible. Le titre dit alors cette
  semaine, et les flèches de l'en-tête passent à la précédente ou à la suivante, au même jour — un
  autre mois se charge par `?date=`. « Tout le mois », ou la croix du panneau, rouvre la grille, où
  elles changent de mois. Une semaine à cheval sur deux mois s'y montre entière, les jours du mois
  voisin en gris ; la grille du mois, elle, les laisse vides. Replier et déplier s'animent : la semaine
  touchée glisse à sa place, le panneau monte du bas, les barres sortent par leur bord (250 ms, 180 au
  retour ; `src/lib/view-transition.ts`, View Transitions). Rien ne s'anime si le navigateur ne sait
  pas le faire ou si la réduction des animations est activée.
  **Pendant une saisie** (ajouter, modifier), un écran de
  passage : il ne reste que la semaine, le jour sur une ligne et les champs. En-tête, vues, titre et
  barres de l'application s'effacent (`data-entering`) ; « Annuler » ou la croix les fait revenir.
  Un jour vide atteint par les flèches garde donc son formulaire replié, contrairement à un jour touché. Sur ordinateur et tablette, rien
  ne change : la place ne manque pas
- **Formulaire d'ajout replié**, derrière « + Ajouter à ce jour » (voir « Nouvelle date ») : on ouvre un jour bien
  plus souvent pour voir qui vient que pour ajouter. Un jour **sans événement** s'ouvre
  formulaire déplié — on l'a touché pour y ajouter —, et il se replie après un ajout pour
  laisser voir l'événement créé. « Annuler » le replie et efface la saisie
- **« Modifier » sur chaque événement** ouvre les mêmes champs, préremplis, à la place des
  fiches du jour, à toutes les largeurs : date, titre, type, heure, programme, lieu et notes.
  Plus besoin de supprimer une date pour la corriger, ce qui perdait ses présences : elles
  restent tant que la date ne change pas, et rien n'est notifié (une notification déjà envoyée
  garde l'ancien titre). Rien n'est appliqué avant « Enregistrer », qui demande confirmation
  en nommant ce qui change : `info`, ou `warning` si la date déplacée touche aux présences.
  Sans aucun changement, le formulaire se referme, sans question
  - **Déplacer la date** efface les réponses et redemande qui vient si la nouvelle date est à
    venir, aujourd'hui compris — voir « Présences ». Le formulaire le dit dès que la date change,
    et le panneau suit l'événement à sa nouvelle date, au besoin dans un autre mois
  - L'agenda et la session permettent de modifier les mêmes informations communes, y compris
    l'horaire et le programme. Seule la session permet de gérer la photo et les présents réels.
  - Sur une **indisponibilité**, la date, le lieu et les notes, pour son auteur seul. Elle ne
    devient pas un événement de groupe, ni l'inverse
  - Le lien à une session ne s'y change pas : une session a déjà son événement
- `?date=YYYY-MM-DD` ouvre le mois de ce jour avec son panneau déplié et amené à l'écran
  (liens du tableau de bord) ; il l'emporte sur `?month=`. `&ajouter` l'ouvre sur le
  formulaire d'ajout, `&modifier=<id>` sur la saisie de cet événement. En semaine, où `date`
  désigne la période, c'est `&ouvrir` qui ouvre le jour. La notification d'une date y mène aussi
- **Le jour choisi est dans l'adresse** : elle se met à jour sans recharger ni ajouter d'entrée à
  l'historique, et se recharge telle quelle. « Retour » depuis une session rend le jour qu'on
  regardait (`snapshot` SvelteKit). Changer de période n'ajoute pas d'entrée non plus : « retour »
  quitte l'agenda au lieu de refaire le chemin mois par mois
- Badges colorés : rouge = indisponible, orange = répétition, or = concert (seul à texte sombre),
  violet = studio, gris = autre (mêmes teintes que le visuel d'une session, `SessionCover.svelte`). Pleins pour une date du groupe,
  pâles pour une absence. Pas de vert : il dit « présent » ou « au répertoire »
- **Mois, Semaine, Jour** (`CalendarViewSwitch.svelte`), dans l'adresse : `?vue=semaine&date=`,
  `?vue=jour&date=`, le mois sans `vue`. Les flèches avancent d'une période de la vue, et changer
  de vue garde le jour choisi, sinon aujourd'hui, sinon le début de la période. Périodes et
  placement des dates : `src/lib/calendar-period.ts` (testé)
  - **Le titre de la période ouvre le choix d'un mois** (`MonthPicker.svelte`) : une année à la
    fois, douze mois. En semaine et en jour, il mène à la période du 1er du mois choisi
  - **Au clavier**, la grille du mois est un seul arrêt de tabulation : ← → d'un jour, ↑ ↓ d'une
    semaine, Début et Fin aux bouts de la semaine, Page haut et Page bas d'un mois, Entrée ouvre
    le jour. Sortir du mois charge le voisin (`dayForKey`)
  - Semaine et jour se lisent sur une **grille horaire** (`TimeGrid.svelte`), qui défile sur
    elle-même et s'ouvre une heure avant sa première date (8 h s'il n'y en a pas). Dates sans
    heure et absences sont dans la bande du haut ; un trait marque l'heure qu'il est
  - Des dates qui se chevauchent se partagent la largeur. Sans heure de fin, une date occupe une
    heure à l'écran ; une fin après minuit s'arrête au bas de son jour
  - **Toucher un créneau vide** ouvre « Nouvelle date » avec le jour et l'heure de début, à la
    demi-heure. Toucher une date l'amène dans le panneau du jour
  - En vue jour, le panneau reste ouvert, à côté de la grille ou dessous
- Le panneau du jour s'ouvre sur son **feuillet**, à la couleur de sa première date (neutre sans
  date), avec le temps qui l'en sépare. Les dates du mois, dans la colonne de droite, se lisent comme
  « Ensuite » dans la liste
- Droits : seul l'auteur peut modifier ou supprimer son indisponibilité ; les événements de groupe sont modifiables/supprimables par les membres du groupe actif
- L'événement d'une session ne se supprime pas depuis l'agenda (`409`) : c'est par lui que
  la session y figure. Il part avec la session, qui porte la suppression
- `author` = nom de l'utilisateur connecté

### Heure et durée d'un événement

- Un événement de groupe peut porter une **heure de début** et, avec elle, une **heure de
  fin** (« 19:30 – 22:00 »). On saisit la fin, on stocke une durée
  (`calendar_events.start_time`, `duration_min`, migration 052) : une fin après minuit
  n'est pas un cas particulier. Une fin sans début est refusée (`400`)
- Saisie à la création (« Nouvelle date ») et à la modification, dans l'agenda ou sur la session.
- **L'heure se tape** (`TimeInput.svelte`), sans sélecteur : le clavier à chiffres au téléphone,
  « 1930 » s'écrit « 19:30 ». « 930 », « 19 », « 19h30 » se lisent aussi, et une heure
  illisible bloque l'envoi. Les roulettes et le cadran du champ natif étaient plus longs à régler
- Deux raccourcis sous les champs (`ActivityTimeFields.svelte`), rien n'étant rempli d'office :
  - **Horaires habituels** du type de date (« 19:30 – 22:00 ») : les plus fréquents des dix
    dernières dates de ce type qui ont un début et une fin, dates prévues comprises
    (`groupUsualTimes`). Rien tant qu'il n'y en a pas
  - **Durée** (1 h 30, 2 h, 2 h 30, 3 h), une fois le début saisi : pose l'heure de fin
  - Retoucher une pastille allumée efface ce qu'elle a posé
- La fiche session, son aperçu et les listes affichent la plage horaire quand elle est connue.
- Elle se lit dans la case du jour (masquée sous 600 px), le panneau du jour, la carte et
  les lignes « À venir » du tableau de bord, et la demande de présence
- Changer l'heure garde les réponses et ne notifie personne

### Programme de travail

Ce qu'on prévoit de travailler à une date : pour arriver à la répétition en ayant réécouté
les bons morceaux.

- **Facultatif**, sur tout événement de groupe — répétition surtout, mais aussi concert,
  studio, autre. Une indisponibilité n'en a pas. C'est l'**événement d'agenda** qui le porte
  (`event_program_songs`, migration 055), comme les présences : toute session a le sien, et un
  événement transformé en session garde son programme. Passer par
  `src/lib/server/event-program.ts`
- **Une liste ordonnée de morceaux** du référentiel, chacun une seule fois. Pas de note par
  morceau : les notes de l'événement portent ce qui s'écrit. Pas une setlist non plus, objet
  durable, nommé et commenté : un programme ne vaut que pour sa date, et n'a pas à remplir
  `/setlists`
- **Se choisit à l'ajout** (« Nouvelle date »), ou après coup par « Modifier » sur
  l'événement (ajouter, retirer, ↑ ↓ et glisser, comme une setlist) — tout membre, comme le
  reste de l'événement. Rien n'est appliqué avant « Enregistrer ». Sur une date passée, un
  programme existant reste modifiable, mais on ne propose plus d'en ajouter un
- **« Reprendre une setlist »**, à côté du choix d'un morceau : ses morceaux s'ajoutent au
  programme, dans son ordre, à la suite de ceux déjà choisis — sans doublon, sans les morceaux
  abandonnés. Une copie faite à l'écran, sans lien gardé : changer la setlist ensuite ne change
  pas le programme. Une setlist déjà tout entière au programme ne se propose plus
- Un morceau `abandonne` ne se programme pas (`400`). Abandonné après coup, il reste au
  programme, qui peut encore être réordonné. Supprimé du référentiel, il en sort
- **Où il se lit** : panneau du jour, page de la session liée (modifiable sur place) et carte de la prochaine date au tableau de bord (« Au programme », 5
  titres au plus)
- Pas de notification, comme pour l'heure : il se lit sur la date. Une date créée avec un
  programme notifie comme toute date, sans le détailler
- Un morceau « À nommer » au programme d'une date n'est pas supprimé quand sa dernière prise
  le quitte

### Présences (« tu viens ? »)

Savoir avant la répétition qui sera là, sans un fil de messages à côté.

- **Tout événement de groupe à venir** pose la question — répétition, concert, studio,
  autre. C'est l'**événement d'agenda** qui la porte (`calendar_events.attendance_requested`,
  `activity_participants`), jamais la session : toute session a le sien, et un événement
  transformé en session garde sa ligne, ses réponses avec. Passer par
  `src/lib/server/attendance.ts`
- **Trois réponses** : Présent, Peut-être, Absent, et un mot facultatif (« j'arrive à
  20 h », 140 caractères). On change d'avis tant que la date n'est pas passée
- **Quand la question se pose** : une date ajoutée pour le jour même (« ce soir »)
  ou plus tard, sauf si l'on y saisit déjà les présences réelles. Pas une session du jour créée
  par un envoi ou un enregistrement (`/record`, `/upload`) : la répétition a presque toujours
  commencé, et la question n'aurait plus d'objet. Les dates déjà prévues avant la migration la posent aussi, sans
  notification
- **Notification `attendance`**, à chaque membre sauf l'auteur, **non désactivable** —
  comme une mention, elle attend une réponse. Elle remplace la notification de création
  (session, événement), pas en plus. On répond **depuis la cloche**, boutons sur la ligne ;
  répondre la marque lue
- **Le tableau de bord** garde la question tant qu'on n'a pas répondu, boutons compris — sur la
  grande carte pour la prochaine activité, dans « À toi » pour les suivantes : la cloche se lit et s'oublie. L'auteur de l'événement y répond aussi
- **Une indisponibilité ne répond pas à la place du membre** : elle vaut pour la journée et
  tous ses groupes, la réponse pour cet événement seul. Elle se signale à côté de lui
  (« indisponible ce jour-là »), et répondre « Absent » ne crée pas d'indisponibilité
- **Pris dans un autre groupe** : répondre « Présent » dans un groupe signale le membre « pris ce
  jour-là » dans ses autres groupes, toute la journée. Le signal se lit partout où se lit une
  indisponibilité — case et panneau du jour, présences, tableau de bord, page du membre — et,
  comme elle, vaut absence tant qu'il n'a pas répondu, sans répondre à sa place
  - **Ni le groupe ni l'événement ne sont dits**, et le serveur ne les envoie pas. « Peut-être »
    et « Absent » ne signalent rien
  - **Déduit à la lecture** (`listBusyDays`), jamais copié en indisponibilité : une date déplacée,
    une réponse changée, un événement supprimé ou un groupe quitté l'effacent d'eux-mêmes. Une
    indisponibilité posée le même jour passe devant
  - **Le membre peut le lever** : « Je suis disponible », sur sa ligne du panneau du jour, dans
    l'un des groupes où il est signalé. Vaut pour la journée et tous ses groupes, sans changer ses
    réponses ; « Me signaler pris » le rétablit, et lui seul voit qu'il l'a levé. Retenu sur la
    réponse (`activity_participants.blocks_day`, migration 063) : changer de réponse ou déplacer
    la date le remet à zéro, et une nouvelle réponse « Présent » ce jour-là signale de nouveau
  - Pas de notification
- **Qui voit** : tout membre du groupe, dans le panneau du jour — décompte, sa propre
  réponse, puis chaque membre actif avec la sienne ou « Sans réponse ». Sur la carte de la
  prochaine date, le nombre de présents, les « peut-être » nommés et les sans réponse ; les
  absents — réponse, indisponibilité ou autre groupe — ne sont nommés qu'une fois
- **Relancer** : « Relancer les N membres sans réponse », **tout membre**, tant que la date
  n'est pas passée. Une seule demande par membre dans la cloche : la relance remplace la
  précédente. Sur un événement qui ne l'a pas posée (session du jour), le même bouton dit
  « Demander les présences »
- **La date change** depuis l'agenda ou la session. Les anciennes réponses et notifications
  sont retirées. La question est reposée si la nouvelle date est aujourd'hui ou plus tard.
- Sur la fiche session, les réponses positives peuvent être reprises explicitement comme
  liste de présents. Modifier les présences réelles ne change aucune réponse prévisionnelle.
  Une activité déplacée dans le futur conserve ses participants à confirmer. Les réponses et
  leurs anciennes notifications sont retirées dans la transaction du changement de date.
- Les réponses partent avec l'événement (`ON DELETE CASCADE`), donc avec la session. Un
  membre qui quitte le groupe sort de la liste
- Pas de rappel automatique la veille : sans e-mail ni tâche planifiée, la relance est un
  geste

## Groupe actif (`/group`)

- **Bandeau** (`GroupSleeve.svelte`) : la photo du groupe sous un voile, son logo en pastille, ses
  chiffres et ses réseaux (nouvel onglet). Sans photo, le **visuel** du groupe, qui porte
  son logo ou son nom — voir « Logo, photo et réseaux du groupe »
- **Consulter d'un côté, gérer de l'autre**, en onglets (`#membres`, `#lieux`, `#gestion`) :
  - **Aperçu** : morceaux au répertoire, prises (vidéos seules au survol), durée enregistrée,
    playlists ; la prochaine activité avec qui vient (`SessionCard.svelte`), les quatre dernières
    sessions, l'espace disque des pistes audio
  - **Membres** : une galerie — portrait, instruments, « Admin » —, chacun menant à sa fiche
  - **Lieux** : voir « Lieux et adresses »
  - **Gestion**, pour l'admin du groupe seulement, du plus courant au plus rare : une carte vers les
    **écoutes des prises**, qui dit combien n'ont jamais été écoutées (`groupListensSummary`), une vers les **analyses des prises**, membres,
    invitations en attente, « Inviter un membre », puis « Identité », et le lien vers les lieux
- **Membres**, dans « Gestion » : une ligne chacun, rôle et compte « Inactif » compris. « Retirer du
  groupe » est dans son menu ⋮, absent sur une ligne qu'on ne peut pas retirer. « Inviter un membre », dans
  l'onglet Membres, amène au champ de l'adresse
- **Identité** (`GroupIdentity.svelte`) **se lit d'abord** : nom, logo, photo, visuel et réseaux. Le nom, le
  visuel et les réseaux s'ouvrent par un crayon, une image part dès qu'elle est choisie. **Renommer le groupe demande
  confirmation** (`renameGroupRequest`, `src/lib/group-roles.ts`, aussi sur `/admin/groups/[id]`) : le nom se
  lit jusque sur les liens d'écoute et les invitations déjà envoyés. Le nom court seul n'en demande pas
- Le rôle **global** d'un membre (`users.role`) n'est affiché qu'aux admins globaux, et n'est
  pas sélectionné en base sinon — le masquer côté client le laisserait dans le payload
- Un **admin de groupe** (`user_groups.role = 'admin'`) y gère son groupe sans passer par `/admin`, dans l'onglet « Gestion » :
  renommer le groupe, ajouter un membre, retirer un membre, changer le logo, la photo, le visuel et les liens réseaux,
  gérer les lieux
- Inviter par e-mail : voir « Invitations »
- Ajout d'un compte existant **par pseudo exact** (« Déjà un compte ? », replié sous l'invitation), pas par liste déroulante : un admin de groupe n'a pas à voir
  l'annuaire des comptes des autres groupes de la plateforme
- Un membre ajouté depuis `/group` l'est toujours en rôle `member`
- Le sélecteur de rôle dans le groupe n'apparaît qu'au superadmin. Un admin de groupe ne peut
  ni promouvoir un membre, ni retirer un autre admin de groupe. Pour partir lui-même, voir « Quitter un groupe »
- Le dernier membre d'un groupe ne peut pas être retiré : le contenu deviendrait inatteignable
- **Retirer un membre** demande confirmation. S'il a créé des **liens d'écoute publics** encore valides vers
  des prises du groupe, la question en dit le nombre et propose de les révoquer aussi. Décoché d'office : une
  prise est au groupe, ses liens lui servent encore, et révoquer est sans retour. Les deux se font dans la même
  transaction. Les liens de son espace perso n'y sont ni comptés ni touchés : ils sont à lui. Vaut aussi sur
  `/admin/groups/[id]`

### Quitter un groupe

- **Tout membre** part de lui-même, admin de groupe compris : « Quitter le groupe », sous chaque groupe de
  l'onglet « Groupes » du profil, où mène aussi l'onglet Membres de `/group` (`/profile#groupe-<id>`).
  Confirmation `warning` ; pour revenir, il faut une invitation
- **Deux cas l'empêchent**, dits au clic : le **dernier membre actif**, sans qui le contenu serait inatteignable,
  et le **seul admin actif** du groupe, tant qu'un superadmin n'en a pas nommé un autre. Un compte désactivé ne
  compte pas. Règle et départ dans `src/lib/server/groups.ts` (`leaveBlocks`, `leaveGroup`)
- Ses prises, commentaires et publications restent au groupe. Ses liens d'écoute vers des prises du groupe se
  révoquent au passage s'il le coche, comme au retrait d'un membre
- Le groupe quitté était l'actif : le premier restant le devient, l'écran le dit, et la lecture en cours s'arrête
- **Les admins du groupe sont prévenus** (`member_left`, migration 071), eux seuls : « Marc a quitté le groupe »,
  vers « Gestion ». Pas quand un admin retire un membre

## Profil d'un membre (`/profile`)

Un membre n'était qu'un nom et ses initiales. Il peut se montrer, et dire ce qu'il joue.

- **Son bandeau est celui de sa fiche** (`MemberSleeve.svelte`) : il montre au membre ce que les
  autres voient de lui dans le groupe actif, avec un lien vers cette fiche. La photo se change là
- **Rubriques** : Informations, Groupes · n, Mot de passe. `#informations` ouvre la saisie du nom,
  `#groupes`, `#groupe-<id>` et `#notifications-<id>` les réglages d'un groupe

- **Photo de profil**, déposée par le membre lui-même : choisir un fichier suffit, il part
  aussitôt. « Retirer » sans confirmation : les initiales reviennent, et la photo se
  redépose. PNG, JPEG, WebP ou GIF, **8 Mo** au plus, format lu dans les octets, SVG refusé
- **Recadrée en carré au centre** et réencodée par ffmpeg en deux JPEG : 256 px (profil),
  96 px (partout ailleurs). L'original n'est pas gardé, ni ses métadonnées (EXIF, position GPS)
- En base (`user_avatars`, migration 046), comme une pochette : elle suit le compte dans
  `pg_dump` et part avec lui. Elle n'entre pas dans l'archive JSON d'un groupe
- **Visible** du membre, des membres d'un de ses groupes et des admins globaux — pas
  publique, et pas limitée au groupe actif : un compte appartient à plusieurs groupes.
  Servie par `GET /api/users/[id]/avatar` (`?size=thumb`, `?v=` pour un cache long) ; un
  compte hors de portée répond `404`, comme une photo absente (`src/lib/server/avatars.ts`)
- **Où elle paraît** (`Avatar.svelte`) : barre du haut, barre latérale, profil, membres de
  `/group`, cartes du fil, commentaires. Sans photo, ou si l'image ne charge pas, les
  initiales. Les participants d'une session restent du texte : pas de photo
- **Instruments, par groupe** (`user_groups.instruments`, migration 046) : on tient la basse
  dans l'un et on chante dans l'autre. Onglet « Groupes » du profil, un groupe à la
  fois, en vignettes (`InstrumentsInput.svelte`) : une liste usuelle proposée sans être
  imposée, saisie libre. **8 au plus**, 40 caractères chacun ; doublons écartés sans casse,
  l'orthographe de la liste reprise (« batterie » → « Batterie ») — `normalizeInstruments`,
  `src/lib/instruments.ts`, partagé par l'écran et le serveur
- **Le membre seul** écrit ses instruments (`setMemberInstruments`, `src/lib/server/groups.ts`,
  l'identifiant venant de la session) ; ni l'admin du groupe, ni un admin global. Ils se
  lisent sous son nom dans les membres de `/group`, où un membre qui n'a rien dit se voit
  proposer de le faire. Ils partent avec l'appartenance, et entrent dans l'archive JSON
- Pas de notification : un profil n'annonce pas de contenu
- « Groupes » porte aussi, groupe par groupe, les **préférences de notification** —
  voir « Notifications d'activité »

## Adresse e-mail du compte (`/profile#email`)

Sans adresse, un mot de passe oublié ne se rattrape qu'auprès d'un admin. Avec elle, le membre s'en
charge seul — voir « Mot de passe oublié ».

- **Facultative, et vérifiée avant d'être enregistrée** : le membre saisit l'adresse et son mot de passe
  actuel, reçoit un lien valable **24 h**, l'ouvre et confirme. D'ici là, elle attend dans `email_tokens`
  et `users.email` ne bouge pas (migration 069)
- **Le lien ne vaut que pour le compte qui l'a demandé, connecté** : une adresse mal tapée ne donne rien à
  qui reçoit le lien. L'ouvrir ne confirme rien non plus, c'est le bouton de `/verifier-email/[token]` :
  les messageries suivent les liens pour les contrôler
- Un seul lien en cours, à usage unique, gardé par empreinte. En demander un autre, changer de mot de
  passe ou d'adresse l'annule. **5 envois par heure** et par compte
- **Une adresse, un compte** (casse ignorée). Celle d'un autre compte donne la même réponse à l'écran, et
  c'est son propriétaire qui reçoit un message, sans lien : le formulaire ne dit pas qui est inscrit
- **Changer ou retirer** demande le mot de passe, et l'ancienne adresse est prévenue
- **Privée** : ni les membres, ni les admins ne la voient ; `/admin/users` dit seulement « Vérifié » ou
  « Aucun »
- Une annonce en bandeau (`adresse-email`) invite les comptes sans adresse, si l'envoi est configuré
- **En dev, rien ne part** : le message et son lien s'affichent dans le terminal
- Les e-mails n'ont ni image ni ressource distante : rien ne suit leur ouverture

### Mot de passe oublié

- **« Mot de passe oublié ? »** sur `/login` et sur l'accueil public, et dans le profil pour un membre
  connecté qui a oublié l'actuel : `/mot-de-passe-oublie` demande le pseudo ou l'adresse, casse ignorée
- **La même réponse dans tous les cas** — compte inconnu, inactif, sans adresse confirmée, limite
  atteinte, envoi refusé —, rendue avant toute recherche : ni le texte ni la durée ne disent qui est
  inscrit. Un échec d'envoi ne se lit que dans les journaux. L'écran donne le contact pour les autres cas
- **Le lien** (`/reinitialiser/[token]`) vaut **30 minutes** et une fois. L'ouvrir ne l'use pas, un mot
  de passe refusé non plus. Un nouveau lien, un mot de passe ou une adresse changés, un compte désactivé
  l'annulent
- **Le mot de passe changé** ferme toutes les sessions du compte. Pas de connexion d'office : le membre
  se connecte avec son pseudo, que la page et l'e-mail lui rappellent
- **Limites** : 10 demandes par heure et par visiteur (dit à l'écran), 5 liens par heure et par compte
  (tu à l'écran, dit à un admin)
- **Un admin envoie le lien** depuis `/admin/users` (« Mot de passe »), aux comptes qu'il peut gérer et
  qui ont une adresse : il n'a ni à inventer un mot de passe, ni à le connaître. Sans adresse, il en pose
  un à la main, comme avant
- **Tout changement de mot de passe est annoncé** à l'adresse du compte, d'où qu'il vienne : profil, lien
  ou admin
- Il ne donne pas les droits d'admin global : le mode admin demande toujours son code

### Longueur des mots de passe

Un **nouveau** mot de passe fait 12 caractères au moins (`src/lib/password.ts`), au profil comme dans
`/admin/users` et `scripts/create-user.mjs`. Sans autre règle : une phrase vaut mieux qu'un caractère
spécial. Les mots de passe déjà enregistrés, plus courts, restent valables.

## Page d'un membre (`/members/[id]`)

Qui est qui, et qui a fait quoi, dans le groupe actif.

- **Bandeau** (`MemberSleeve.svelte`) : son portrait, net à droite et flouté en fond — sans photo,
  ses initiales sur un halo uni, dans une teinte à lui —, nom affiché, `@pseudo` (celui des mentions),
  rôle, ancienneté dans le groupe, instruments. « Modifier mon profil » sur la sienne. Pas de totaux :
  une fiche n'est pas un tableau de scores
- **En onglets, ce qui vient de lui d'abord** ; une rubrique vide n'a pas d'onglet :
  - **Publications**, puis **Commentaires** : ses 8 derniers, chacun menant à lui-même, au repère de la prise
  - **Indisponibilités** : les 5 prochains jours où il n'est pas libre (déjà visibles dans l'agenda, où
    chacun mène). Une phrase le dit, et chaque ligne son motif : indisponibilité posée, avec son lieu et sa
    note, ou « Pris ce jour-là » par un autre groupe, que lui seul se voit préciser. L'année y est toujours
    écrite. Pas « Absences », qui se lisait comme des répétitions manquées
  - **Contributions**, en dernier et sans nombre : prises et sessions sont au groupe, pas à lui. Ses 8
    dernières **prises déposées**, à écouter d'affilée, et les **sessions** où il a été marqué présent. Ni une
    réponse positive ni la création d'une session ne valent présence réelle
- Rien de ses autres groupes, rien de son espace perso hors de ce qu'il a publié
  (`src/lib/server/members.ts`)
- **Membres du groupe actif seulement** : un compte qui n'en est pas répond `404`. Un lien
  vers un membre qui partage un **autre** de ses groupes bascule vers le premier groupe
  commun (`retargetActiveGroupToMember`, `src/lib/server/group-scope.ts`), comme tout
  permalien. Changer de groupe depuis la page ramène à `/group`
- **On y arrive** par les noms : membres de `/group`, auteur d'une carte du fil (pas d'une
  carte de commentaires à plusieurs voix), auteur d'un commentaire. Un ancien membre n'a
  pas de lien — le serveur dit pour chaque commentaire si son auteur est encore membre du
  groupe de la discussion (`author_is_member`, `commentsWithReactions`)

## Logo, photo et réseaux du groupe (`/group`)

- **Logo** : PNG, JPEG, WebP ou GIF, 2 Mo maximum, stocké en base (`group_logos`) pour suivre
  le groupe dans `pg_dump` et partir avec lui. Le format est lu dans les octets du fichier,
  jamais repris du navigateur ; SVG refusé (servi depuis notre origine, il pourrait exécuter du script)
- Servi par `GET /api/groups/[id]/logo`, **publiquement**, sans compte : en attendant des
  pages publiques de groupe, c'est l'image d'aperçu d'un lien d'écoute collé dans une
  messagerie, dont le robot n'est pas connecté. Un logo est une vitrine ; rien d'autre du
  groupe ne s'ouvre ainsi. L'URL porte `?v=<horodatage>` pour un cache long (`public`,
  `immutable`) sans jamais servir un ancien logo
- **Miniature** (`?size=thumb`) : JPEG carré de 512 px sur fond blanc, ~25 Ko, fabriqué par
  ffmpeg à la première demande puis gardé en base (`group_logos.thumbnail`, migration 034),
  remis à zéro quand le logo change. Un logo peut peser 2 Mo, et WhatsApp ignore les images
  d'aperçu trop lourdes. Un logo que ffmpeg ne sait pas réduire renvoie vers l'image par défaut
- Affiché à côté du nom sur `/group` et en pastille ronde dans la barre du haut (groupe actif)
- **Photo du groupe** (`group_photos`, migration 062) : le fond de la prochaine activité sur le
  tableau de bord quand sa session n'a pas la sienne. PNG, JPEG, WebP ou GIF, **8 Mo** au plus,
  recadrée au centre en 1500 × 1000 et réencodée en JPEG ; l'original n'est pas gardé, ni ses
  métadonnées. Cadre 3:2, parce que la carte est large sur ordinateur et haute au téléphone
  - **Pas publique**, contrairement au logo : on y voit des gens. `GET /api/groups/[id]/photo`
    ne la sert qu'aux membres du groupe et aux admins globaux (`404` sinon)
  - Retirée sans confirmation : le visuel choisi revient, et la photo se redépose
- **Visuel** (`groups.emblem`, migration 072), en tête de `/group` quand le groupe n'a pas de photo : une
  **caisse de tournée** (d'office), un **pass de coulisses** ou un **t-shirt**, au choix de l'admin du
  groupe. Il porte le logo, sinon le nom — le nom court s'il y en a un —, à la plus grande taille qui
  tienne (`fitText`, `src/lib/display-title.ts`). Dessiné par `GroupEmblem.svelte`, il n'y a pas d'image à
  servir. Un groupe qui a une photo garde son choix, caché derrière elle
- **Liens** : YouTube, Facebook, Instagram (`groups.youtube_url`, `facebook_url`, `instagram_url`).
  Saisie tolérante (« youtube.com/@groupe » est complété en https), mais le domaine doit être
  celui du réseau (sous-domaines compris, `youtu.be` et `fb.com` acceptés) et le lien doit
  mener à une page, pas à l'accueil du site. Toujours stockés en https. Champ vide = lien retiré
- Modification réservée à `canManageGroup` (admin du groupe ou admin global), via
  `src/lib/server/groups.ts` (`updateGroupLinks`, `setGroupLogo`, `removeGroupLogo`,
  `setGroupPhoto`, `removeGroupPhoto`, `setGroupEmblem`)
- L'archive JSON d'un groupe embarque le logo et la photo en base64 ; la suppression du groupe
  les emporte

## Invitations (`/invitation/[token]`)

Faire entrer quelqu'un sans lui fabriquer un compte ni un mot de passe : il reçoit un lien et s'en charge.

- **Qui invite** : l'admin du groupe invite des **membres**, sans rien demander à personne ; un admin
  global aussi. Un **admin de groupe** ne s'invite que par un superadmin, qui choisit alors le rôle
- **Où** : « Inviter un membre », dans l'onglet « Gestion » de `/group` et sur `/admin/groups/[id]`
  (`GroupInvitations.svelte`). L'ajout par pseudo reste, pour un compte existant
- **Le lien** vaut **7 jours** et une fois. « Renvoyer » en fait partir un nouveau, qui annule le
  précédent ; « Retirer » l'éteint. Une invitation par adresse et par groupe, 50 en attente au plus
- **Il ne vaut que tant que son auteur peut encore inviter** : un admin de groupe écarté, ou un compte
  désactivé, ne laisse pas de porte ouverte. L'invitation est alors marquée « plus valable », et un autre
  admin peut la renvoyer
- **La page du lien** dit qui invite et dans quel groupe, avec son logo. L'ouvrir n'engage à rien :
  - **sans compte** : un pseudo (ni espace ni `@`, pour rester mentionnable ; pris ou non, casse ignorée)
    et un mot de passe. L'adresse invitée devient celle du compte, sans autre confirmation puisque le
    lien y est arrivé. Le membre est connecté aussitôt, dans son groupe
  - **un compte porte déjà cette adresse** : il s'y connecte et revient sur l'invitation
  - **déjà connecté** : la page nomme le compte ouvert et propose « Rejoindre le groupe », même si le compte n'a pas cette adresse. C'est le lien reçu
    qui autorise ; il vaut donc aussi pour qui on le transfère, une seule fois
- Rejoindre ne rétrograde jamais. Un membre invité comme admin le devient
- **Les adresses invitées** ne se lisent que par ceux qui gèrent le groupe. Inviter une adresse qui a déjà
  un compte donne la même réponse qu'une autre. Elles sont effacées dès l'acceptation ou le retrait, et
  7 jours après l'expiration (`purgeInvitations`)
- **Limites** : 20 invitations par heure et par personne qui invite, 3 par heure et par adresse
- Pas de notification au groupe. L'archive JSON d'un groupe n'emporte pas les invitations

## Rôles dans un groupe

- `user_groups.role` vaut `member` ou `admin` et porte de vrais droits (migration 019)
- **Attribution réservée au superadmin**, depuis `/admin/groups/[id]` — un admin global peut
  gérer les membres d'un groupe mais ne peut ni nommer ni déposer un admin de groupe
- Un admin de groupe obtient, sur son groupe uniquement : gestion des membres, renommage,
  suppression des sessions et prises créées par d'autres
- Il n'obtient **aucun** accès à `/admin`, ni à un autre groupe
- Toutes ces décisions passent par `canManageGroup` / `canAssignGroupAdmin` /
  `canDeleteGroupContent` (`src/lib/types.ts`), utilisés à l'identique côté écran et côté API
- Les opérations d'appartenance passent toutes par `src/lib/server/groups.ts`

## Mode admin (`/mode-admin`)

Un admin global est aussi un musicien. Ses droits le suivaient partout : supprimer la prise d'un
autre par mégarde, ou laisser son téléphone ouvert, engageait toute la plateforme.

- **Éteint par défaut** : l'admin global et le superadmin ont alors les droits d'un simple membre,
  à l'écran comme dans l'API. Leur rôle d'admin **de groupe**, s'ils l'ont, reste : c'est lui qui
  sert au quotidien dans son propre groupe
- **S'active par un code à 6 chiffres** d'une application d'authentification (TOTP, RFC 6238).
  « Mode admin » dans la barre latérale, « Passer en mode admin » dans « Plus », ou toute
  adresse `/admin`, qui y mène et rouvre ensuite la page demandée
- **30 minutes**, sans prolongation : il s'éteint de lui-même. Un bandeau le dit sur toutes les
  pages, avec le temps restant et « Quitter » ; il ne se ferme pas autrement
- **Première activation** : le mot de passe du compte, puis un QR code à scanner (ou un lien qui
  ouvre l'application, sur téléphone, ou la clé à recopier), puis un premier code. Rien n'est
  enregistré avant. Le QR code est dessiné par le serveur (`src/lib/server/qr.ts`) : la clé ne
  passe par aucun service tiers
- **Dix codes de secours** à usage unique, montrés une seule fois. Relier une nouvelle application
  en donne dix autres ; cela demande le mode admin **et** le mot de passe, sans quoi un mot de passe
  volé suffirait à contourner le code
- **Tout perdu** : `scripts/reset-admin-code.mjs` délie l'application, depuis le VPS (voir `deploy.md`)
- Un code ne sert qu'une fois ; 5 essais par compte en 30 minutes
- Le mode tient à **la session qui l'a ouvert** : ni un autre appareil, ni un cookie copié n'en
  profitent. Se déconnecter, changer de mot de passe ou d'application l'éteint
- En base (`admin_second_factors`, migration 068), la clé est chiffrée et les codes de secours
  gardés par empreinte, l'une et l'autre par `AUTH_SECRET` : une sauvegarde seule n'en dit rien.
  Changer `AUTH_SECRET` oblige à relier son application de nouveau
- Côté code, `hooks.server.ts` pose le rôle effectif dans `locals.user.role`, que lisent toutes les
  décisions de droit : rien d'autre n'a à savoir que le mode existe

## Suppression d'un groupe (`/admin/groups/[id]`)

- **Superadmin uniquement** (`canDeleteGroup`), dans une section « Zone dangereuse » isolée
  en bas de la fiche du groupe. La liste `/admin/groups` ne propose plus de suppression.
- Déroulé en deux étapes imposées : **1. sauvegarder**, puis **2. confirmer**. Le champ de
  confirmation et le bouton restent verrouillés tant qu'aucune sauvegarde n'a été lancée
- Deux téléchargements proposés :
  - `GET /api/groups/[id]/export` — archive JSON du seul groupe (morceaux et leurs feuilles, sessions, prises,
    commentaires, playlists, agenda, membres) + **manifeste audio** (nom de fichier, taille,
    SHA-256). Une prise recadrée y ajoute `kind: 'cut_head'` et `'cut_tail'`
    (`{id}.head`, `{id}.tail`, ce qu'elle a écarté). Une prise au son amélioré y figure deux fois : `kind: 'audio'` (`{id}.mp3`, la
    version écoutée) et `kind: 'original'` (`{id}.original.mp3`). Ne contient **jamais** de
    hash de mot de passe. Superadmin uniquement
  - `GET /api/admin/backup` — dump `pg_dump` complet, le seul restaurable tel quel
- Ni l'un ni l'autre n'embarque les `.mp3` (plusieurs Go) : le manifeste sert à les archiver
  à part depuis `AUDIO_DIR` avant de lancer la suppression
- Le verrou sur la sauvegarde est un garde-fou d'**attention** : le navigateur ne signale pas
  la fin d'un téléchargement. La règle de droit, elle, est vérifiée côté serveur
- L'impact est chiffré avant confirmation : membres, morceaux, sessions, prises et **volume
  audio réel**, commentaires, playlists, événements d'agenda
- Confirmation par saisie du nom exact du groupe. Vérifiée **côté serveur** dans
  `deleteGroup()`, pas seulement par l'écran ; l'API exige le même nom en `?confirm=`
- Suppression en cascade dans une transaction, dans cet ordre imposé par les FK :
  `playlists` → `setlists` → `posts` → `calendar_events` → `sessions` (les prises, commentaires, réactions,
  entrées de playlist et photos de bandeau tombent en cascade), et les adresses des lieux
  (`group_places`) avec le groupe → `songs` → `notifications` → `group_logos` → `group_photos`
  → `group_invitations` → `user_groups` → `groups`
- Les fichiers `.mp3` sont supprimés **après** le commit : un fichier orphelin se rattrape,
  une ligne pointant vers un fichier disparu non
- Les **comptes utilisateurs sont conservés** — seule l'appartenance au groupe disparaît.
  Les **espaces perso** aussi : les publications partent, les enregistrements qu'elles
  montraient restent chez leurs auteurs.
  Les indisponibilités personnelles (`group_id IS NULL`) ne sont pas touchées
- Opération irréversible : aucune sauvegarde n'est prise automatiquement

## Notifications d'activité

- Cloche dans la barre du haut, avec pastille du nombre de non lues du **groupe actif**
- Au téléphone, le panneau descend de la barre du haut sur toute la largeur, sa hauteur
  s'arrête au-dessus de la barre d'onglets et la page derrière lui est voilée et figée.
  Toucher le voile ferme le panneau sans activer ce qui est dessous ; même règle pour le
  panneau de « + Ajouter » (`Menu.svelte`)
- Une notification est créée pour **chaque membre du groupe qui la veut, sauf l'auteur de
  l'action**, au moment de l'action (`src/lib/server/notifications.ts` → `notifyGroup`)
- **Préférences, par groupe** (`user_groups.notification_prefs`, migration 047), réglées
  dans l'onglet « Groupes » du profil ; la roue dentée de la cloche y mène
  (`/profile#notifications-<id>`, le réglage s'ouvre d'emblée) :
  - **Commentaires** : « Tous » (par défaut), « Ce qui me concerne » — sur ce qu'on a déposé
    ou créé (prise, setlist, publication) et dans les discussions où l'on a déjà écrit —, ou
    « Aucun ». C'est le seul type à trois niveaux : tout le groupe commente tout, et c'est
    ce qui fait le plus de bruit
  - Un interrupteur pour chacun des autres : prises, sessions, playlists, setlists,
    publications, agenda. Tous activés par défaut
  - **Les mentions ne se règlent pas** : qui écrit `@pseudo` s'attend à être lu, et les
    couper retirerait aux autres le seul moyen sûr d'attirer l'attention
  - Par groupe plutôt que pour le compte : on suit de près le groupe où l'on joue chaque
    semaine, et de plus loin un autre. Objet vide en base = tout, comme avant : une clé
    absente vaut sa valeur par défaut (`src/lib/notification-prefs.ts`)
  - Le filtre est **dans le fan-out** (`wantedBy`) : rien à changer chez les appelants. Le
    fil d'actualité, lui, montre toujours tout
  - Ne vaut que pour la suite : les notifications déjà écrites restent
- **Demande de présence** (`attendance`) : à la création d'une date à venir et à la relance,
  non désactivable, avec les boutons de réponse sur la ligne — voir « Présences » dans
  « Agenda partagé »
- **Demande de suppression** (`deletion_request`) : au déposant et aux admins du groupe
  seulement, non désactivable — voir « Demande de suppression d'une prise »
- **Départ d'un membre** (`member_left`) : aux seuls admins du groupe, non désactivable — voir « Quitter un groupe »
- Sept déclencheurs, un par création : prise uploadée (`recording`), commentaire (`comment`),
  session (`session`), playlist (`playlist`), setlist (`setlist`), publication (`post`),
  événement d'agenda (`agenda`, indisponibilité comprise). Une session crée déjà sa notification : l'événement
  d'agenda qu'elle génère n'en crée pas une seconde
- **Prises déposées d'affilée** : une seule ligne, « Marc a ajouté 6 prises »
  (`notifyRecordings`). Envoi par lots, prises en série, découpe : dix fichiers faisaient
  dix lignes et une pastille à « 9+ », pour une seule nouvelle. Une prise qui arrive
  **prolonge** la notification du même auteur pour la même session, si elle est **non lue**
  et que la précédente prise date de moins de **6 h** ; la ligne remonte alors en tête.
  - Une notification **lue n'est jamais rouverte** : qui a vu les trois premières prises
    reçoit une ligne à part pour les suivantes. Pas de fusion sur la fenêtre seule : une
    prise s'y cacherait à qui a déjà ouvert la notification
  - **6 h glissantes** plutôt que « le même jour » : une prise ajoutée plus tard à une vieille
    session ne se fond pas dans une notification oubliée, et une répétition qui passe minuit
    reste une seule nouvelle. Le fil, lui, regroupe par jour
  - **Une prise** : son morceau et son numéro, vers la prise, comme avant. **Plusieurs** : la
    session (son titre, sinon « Répétition du 12 mars 2026 ») et ses morceaux (« Sunny,
    Superstition et 2 autres »), vers la session — à la section du morceau s'il n'y en a qu'un
  - La notification garde la liste des prises qu'elle annonce (`notifications.recording_ids`,
    migration 057), d'où se tire leur nombre. À plusieurs, elle n'a plus de `recording_id` :
    supprimer une prise n'emporte pas l'annonce des autres, et elle part avec la session. Une
    prise supprimée entre-temps sort du compte à la fusion suivante, pas avant
  - La découpe annonce toutes ses prises d'un coup ; un envoi par lots, prise après prise,
    chacune rejoignant la précédente
- **Mentions** (`mention`) : un membre cité par `@pseudo` dans un commentaire reçoit « t'a
  mentionné » **à la place** du « a commenté » générique, pas en plus (`notifyMentions`).
  Pseudo comparé sans casse, ponctuation finale ignorée (« @marc, »), membres actifs du
  groupe uniquement, jamais l'auteur. À l'édition d'un commentaire, seuls les membres
  **nouvellement** mentionnés sont notifiés
- Notifier ne doit **jamais** faire échouer l'action notifiée : `notifyGroup` logue ses
  erreurs et n'en propage aucune
- Le menu offre les actions habituelles : filtre « Non lues » / « Toutes », marquer une
  notification comme lue ou non lue (pastille à droite de la ligne), tout marquer comme lu.
  Ouvrir une notification la marque lue puis navigue vers la page concernée. Une
  notification de commentaire mène au commentaire lui-même (`#comment-<id>`), mis en
  évidence. Pas de temps réel : les commentaires d'une page de prise, de setlist ou de
  publication se rechargent toutes les 30 s et au retour dans l'onglet (`CommentsPanel`, onglet
  visible seulement ; le brouillon n'est jamais touché, et le fil, lui, ne se sonde pas).
  Ouvrir la notification **recharge** de plus **ses données** même si l'on y est déjà
  (`invalidateAll`), sans couper la lecture ni la saisie en cours. En pied de
  menu, « Tout le fil d'actualité » mène à `/fil` : on ouvre la cloche pour savoir « quoi de
  neuf », et le fil en est la réponse complète
- Le nom de l'auteur est relu depuis `users` (`actor_name` n'est qu'un repli) : un changement
  de nom affiché se répercute sur l'historique, comme pour les commentaires
- Une notification disparaît avec le contenu qu'elle annonce (`session_id`, `recording_id`,
  `playlist_id`, `setlist_id`, `post_id`, `event_id` en `ON DELETE CASCADE`) plutôt que de pointer vers une page supprimée
- La pastille est comptée côté serveur dans `+layout.server.ts` — juste dès le premier rendu —
  puis rafraîchie par le menu toutes les 60 s tant qu'il reste fermé
- **Autres groupes** : un point sur le sélecteur de groupe et, dans son menu, le nombre de
  non lues en face de chaque groupe non ouvert (`unreadByGroup`, `notifications.ts`). Compté
  avec la page, puis sondé toutes les 60 s dans `+layout.svelte` avec la réponse de
  `GET /api/notifications` (`unread_by_group`), onglet visible et plusieurs groupes seulement
- Le menu est lié au groupe pour lequel il a été rendu : recréé à chaque bascule, et si un
  autre onglet a changé de groupe (cookie commun), l'API répond `409` et l'onglet se resynchronise
- Aucune purge : la table grandit indéfiniment, à traiter quand le volume le justifiera

## Tableau de bord (`/`)

Il répond à ce qui attend le membre, pas à ce qui s'est passé — c'est le rôle du fil et de
la cloche. D'abord la prochaine activité et ce qu'il y a à faire maintenant, puis la dernière
répétition à réécouter, puis seulement l'activité.

- En-tête : le salut seul. Créer une session ou publier passe par « + Ajouter » de la
  navigation (voir « Navigation ») ; des boutons ici ne feraient que le répéter. Plus de
  compteurs (sessions, prises, playlists) : un total n'appelle aucune action
- **La prochaine activité, en grand** (`NextActivity.svelte`), sur toute la largeur : type,
  temps qui reste (« Dans 2 jours »), titre ou date, heure, lieu, membres en pastilles,
  programme (5 titres au plus). Toute la carte mène à l'activité
  - **En fond, une photo** (`activityPhoto`, `src/lib/server/session-photos.ts`) : celle de sa
    session, sinon la **photo du groupe** (voir « Logo, photo et réseaux du groupe »), sinon le
    décor de son type (voir « Vue session »). Jamais celle d'une autre session : l'annonce se confondait avec
    la dernière répétition. Le voile y est d'au moins 85 %, même réglé plus clair pour la session
  - **Qui vient** : contour plein pour présent, en tirets pour peut-être et sans réponse, éteint
    pour absent ; le texte à côté compte les présents, nomme les « peut-être » et les absents.
    Une indisponibilité ou un autre groupe ce jour-là, sans réponse, vaut absence ; une réponse l'emporte (`groupAttendance`,
    `src/lib/attendance.ts`)
  - **« Tu viens ? »** s'y répond sur place. Répondu, les trois boutons se replient sur
    « Je viens ✓ », qui les rouvre
  - **Une action selon le moment** (`activityActions`, `src/lib/next-activity.ts`, testé) :

    | Moment | Action principale | Seconde |
    |---|---|---|
    | avant, sans programme | Préparer la session (concert : la setlist) | |
    | avant, programme écrit | Voir le programme (concert : Consulter la setlist) | |
    | le jour même | Enregistrer | le programme, s'il y en a un |
    | le jour même, du son déposé | Réécouter les prises | Enregistrer |

    La « setlist » d'un concert est son **programme de travail**, où l'on reprend une setlist :
    rien ne relie autrement une date à une setlist
  - **Session ou simple date d'agenda, la carte est la même** : c'est une activité. Seules les
    adresses changent — sa session (`#programme`, `#preparer` ouvre l'édition), ou son jour dans
    l'agenda (`&modifier=<id>` ouvre la saisie). Préparer ne crée pas de session
  - Elle reste jusqu'à son **heure de fin**, lue à l'heure de Paris, ou jusqu'au soir si elle
    n'en a pas ; la suivante prend alors sa place
- **« À réécouter »** : la dernière session passée ou du jour qui a au moins une
  piste audio. Son feuillet (`SessionCover`), son type et son ancienneté (« Hier »,
  « Il y a 5 jours »), son titre, morceaux, prises et durée, et le **▶ rond qui enchaîne
  toute la session** dans le mini-lecteur (`PlayAllButton`), dans l'ordre de sa page. Puis
  ses morceaux — 6 au plus, « et N autres » au-delà — avec le nombre de prises et de
  commentaires ; chacun mène à sa section dans la session (`#song-<id>`). Une session sans
  prise ou vidéo seule n'a rien à jouer : c'est la précédente qui s'affiche
  - **« Ajouter les enregistrements »**, au-dessus, quand la dernière activité est finie depuis
    moins d'une semaine et que rien n'y a été déposé (`activityMissingTakes`) : après un
    concert surtout, les fichiers dorment sur un téléphone. Disparaît dès la première prise,
    ou si l'on a joué depuis
- **« Ensuite »** : les deux dates suivantes en lignes, avec le nombre d'absents, puis les autres
  indisponibilités à venir en une ligne. Sans rien de prévu du tout, la grande carte n'existe pas
  et la section s'appelle « À venir » : « Rien de prévu », avec « Ajouter une date », qui ouvre
  l'agenda sur le jour même, formulaire déplié (`&ajouter`) — « Agenda » mène déjà au calendrier
- **« À toi »**, seulement s'il y a quelque chose : les dates qui attendent sa réponse
  (« Répétition — tu viens ? », boutons sur place — voir « Présences »), sauf la prochaine
  activité, dont la carte pose déjà la question, un enregistrement resté dans la copie
  de secours de ce navigateur (→ `/record`), des découpes en attente (→ `/upload`, ou
  `/perso` sans groupe actif), des morceaux « À nommer » (→ `/songs?filtre=a_nommer`). Pas
  les mentions : la cloche les signale déjà, et les marque lues à l'ouverture
- **« Activité récente »**, en deux vues, « Tout le fil → » à côté du titre (« Tous → »
  vers `/fil?vue=commentaires` dans la vue Commentaires) :
  - **Nouveautés** (par défaut) : les **3** dernières entrées. Sessions créées, prises
    ajoutées (regroupées par membre, session et jour, comme dans `/fil`), playlists créées
    ou modifiées, setlists créées, publications, bilan de l'année, triés par horodatage de création, de
    dépôt ou de modification — pas par date prévue. Pas de filtre par type : trois lignes
    n'en demandent pas, le fil montre le reste
  - **Commentaires** : les **5** derniers, seuls. Ils n'entrent pas dans les nouveautés :
    mêlés au reste, ils en sortaient dès qu'une répétition était déposée — et ni le fil
    ni la cloche (qui les marque lus) ne servent à rattraper la discussion
  - Deux vues à la même place plutôt qu'une section de plus : la page ne s'allonge que
    pour qui la demande. Le choix est gardé dans ce navigateur
- Un commentaire y mène là où il a été écrit — la prise, la setlist ou la publication —,
  **sur le commentaire lui-même** (`#comment-<id>`), au repère de la prise s'il en a un
  (`?t=`). La requête part de `comments` et rejoint les trois cibles — c'est la cible qui
  dit à quel groupe il appartient
- **« En préparation »** : les 3 dernières setlists créées et les 3 dernières playlists
  modifiées, avec leur nombre de morceaux ou de prises
- Sur ordinateur, sous la grande carte, « À réécouter » et « Ensuite » à gauche ; « À toi », l'activité et
  « En préparation » dans la colonne de droite. Sur une colonne (≤ 700 px), dans cet ordre
- Actualisation toutes les 60 secondes tant que l'onglet est visible, et dès qu'on y revient

## Nouveautés (`/nouveautes`)

Annoncer ce qui change dans la plateforme, sans écrire un message à part : le
`CHANGELOG.md` est la source, lu au build.

- **Un seul endroit où écrire** : les puces des versions publiées de `CHANGELOG.md`. Le
  paragraphe qui les précède (migrations, variables d'environnement) s'adresse à qui
  déploie et n'est pas montré. Les puces doivent donc être écrites pour les membres
  (`src/lib/changelog-parse.ts`, `src/lib/changelog.ts`). « [Non publié] » n'apparaît pas
- **Page `/nouveautes`**, réservée aux comptes connectés : toutes les versions, la plus
  récente d'abord, une carte par version sur un fil, avec une marque « Nouveau » et un liseré
  orangé sur celles sorties depuis la dernière visite.
  Entrée « Nouveautés » dans « Moi » (barre latérale, rail) et dans « Plus »
- **Bandeau** sous la barre du haut (comme celui de la mise à jour) quand une version est
  sortie depuis la dernière visite de ce navigateur : « Du nouveau dans BandStash depuis la
  v1.13.0 ». Se ferme, ou disparaît en ouvrant la page
- **Mémorisé par navigateur** (`localStorage`, clé `band_seen_version`), pas par compte :
  pas de table, pas de migration. Un navigateur qui n'a encore rien vu se place sur la
  version en service sans bandeau — un nouveau membre n'a rien à rattraper. Sans stockage
  (navigation privée), pas de bandeau plutôt qu'un bandeau à chaque page
- Rien n'est envoyé : ni notification, ni e-mail

## Annonces

Signaler quelque chose à **certains** membres, précisément : un profil incomplet, une
fonctionnalité qui concerne les admins de groupe, un geste à découvrir. Là où le bandeau des
nouveautés dit à tous « il y a du nouveau » et renvoie au journal, une annonce vise et dit
quoi faire.

- **Déclarées dans le code** (`ANNOUNCEMENTS`, `src/lib/server/announcements.ts`), pas en
  base ni depuis un écran d'admin : une annonce part avec la fonctionnalité qu'elle annonce,
  et sa condition (« sans prénom ») est du code. Chacune a un `id` stable, une fenêtre
  d'affichage (`since`, `until` facultatif), une condition sur le compte (`appliesTo`, lue
  sur la session, sans requête), un message et une action facultative
- **Nouveauté** (`news`) : seulement aux comptes qui existaient au premier jour de
  l'annonce. Un membre arrivé ensuite découvre l'application telle qu'elle est
- **Un bandeau**, sous la barre du haut avec les autres, teinté pour ne pas se lire comme
  un avis système. **Une annonce à la fois**, dans l'ordre de la liste : la suivante paraît
  à la navigation qui suit la fermeture. Calculée dans `+layout.server.ts`
- **Fermée par compte**, pas par navigateur (`announcement_dismissals`, migration 059) :
  on la ferme sur son téléphone, elle ne revient pas sur l'ordinateur. Contrairement au
  bandeau des nouveautés, qu'on peut revoir sans mal sur un autre appareil, une annonce
  demande souvent un geste, et la répéter à chaque appareil lasserait.
  `POST /api/announcements/[id]/dismissal`, `404` pour un id absent de la liste
- **Suivre son action vaut fermeture**, et le bandeau ne paraît pas sur la page que
  l'action ouvre. Une annonce dont la condition cesse (prénom et nom renseignés)
  disparaît d'elle-même, fermée ou non
- Tant qu'aucune annonce ne vise le compte, aucune requête : la base n'est lue que si une
  annonce est dans sa fenêtre et que sa condition vaut
- Pas de notification, pas d'e-mail : une annonce attend qu'on passe

### Prénom et nom au profil

Première annonce (`profil-prenom-nom`) : à tout compte dont le profil n'a pas à la fois un
prénom et un nom. « Compléter mon profil » ouvre `/profile#informations`, la saisie déjà
dépliée et le curseur dans le premier champ manquant. Le format d'affichage reste au choix
du membre : avoir renseigné son nom ne l'oblige pas à l'afficher.

## Bilan de l'année (`/bilan/[annee]`)

L'année d'un membre en une dizaine de scènes animées, qu'il fait avancer et peut partager.

- **À lui, tous ses groupes réunis** : rien n'y est filtré par le groupe actif, tout l'est par ses appartenances. Un groupe quitté n'y
  paraît plus. Personne d'autre ne l'ouvre, admins compris
- **Ses dates sont celles où il a été marqué présent**, pas ses réponses « Je viens ». Prises, morceaux et durées sont ceux de ces dates-là
- **Sans aucune présence notée**, le bilan est celui de ses groupes (« Votre année ») et le dit. Une année sans rien : un simple message
- **Les scènes** (`reviewScenes`, `src/lib/year-review.ts`, testé) : ouverture, dates mois par mois, groupes et leurs extraits, musique
  enregistrée, morceau de l'année, concerts, journée la plus remplie, commentaires écrits sous des prises, photos, récapitulatif. Une scène qui n'a
  pas assez à dire s'efface : 3 prises pour un morceau, 8 pour une journée, 10 commentaires, 4 photos
- **Avancer** : flèches à l'écran, balayage, ← →. Échap quitte. Rien ne défile tout seul. Sans animation si l'utilisateur en a demandé moins
- **Ce qui se choisit à l'œil et à l'oreille** est dans le code (`PICKS`, `src/lib/server/year-review.ts`), par id de la prod : un extrait par
  groupe, l'ordre des photos. Une année n'existe qu'avec son entrée (`404` sinon). Un groupe sans extrait n'a pas de ▶
- **Un extrait** est taillé à la première écoute, hors d'`AUDIO_DIR`, dans le répertoire temporaire. Il ne compte pas comme une écoute
- **Photos** : celles des sessions, en deux encres, traitées dans le navigateur (`src/lib/two-inks.ts`)
- **Partager** (`ReviewShare.svelte`) : une image, story (1080 × 1920) ou publication (1080 × 1350), ou une **vidéo** verticale d'une vingtaine de secondes,
  fabriquée dans le navigateur (`src/lib/year-review-image.ts`, `src/lib/year-review-video.ts`) et remise au menu de partage de l'appareil, ou enregistrée là où il n'existe pas. BandStash ne met rien en ligne
  - Ni nom de membre, ni commentaire, ni photo d'office. Les groupes et le morceau se nomment au choix
  - **« Ajouter les photos de l'année »**, pour la vidéo seule et dès 4 photos : la scène des chiffres, photos en deux encres. Décochée d'office,
    et l'écran le rappelle : d'autres membres y figurent. Jamais les photos de concert telles quelles
  - **La vidéo est redessinée pour sortir**, ce n'est pas le film : ni photo telle quelle, ni pochette, et aucun son, les extraits de reprises n'ayant pas à
    quitter le groupe. On ajoute sa musique dans l'application où l'on publie. Sans les noms, les scènes des groupes et du morceau sautent
  - Un MP4 (H.264, 30 images par seconde), encodé par l'appareil (WebCodecs) et rangé par `src/lib/mp4.ts` (testé), sans dépendance. 1080 × 1920,
    sinon 720 × 1280, que les encodeurs de téléphone acceptent plus souvent
  - **Navigateur sans encodeur** (Firefox sur Android) : il dessine quand même les images et les envoie au serveur, une vingtaine de
    mégaoctets, qui en fait un MP4 720 × 1280 (`src/lib/frame-pack.ts`, testé ; `src/lib/server/review-video.ts`). Rien n'en est gardé :
    images et vidéo s'effacent aussitôt. Une conversion à la fois, en priorité basse, 12 par heure et par membre
- **Annoncé par un bandeau** en janvier (`bilan-2026`, voir « Annonces »), qui s'en va dès que le bilan est ouvert, d'où qu'on y vienne.
  Ensuite, « Mon bilan 2026 » dans « Moi » et « Plus »
- **Une carte signée BandStash dans le fil** de chaque groupe (`REVIEW_CARDS`, `src/lib/year-review.ts`), dans « Tout » et « Nouveautés » :
  la même pour tous, sans aucun chiffre, et chacun y ouvre le sien. Déclarée dans le code, avec son heure : ni pouces, ni commentaires, ni
  notification. Elle a sa ligne dans l'activité récente du tableau de bord. Un groupe créé après n'en a pas
- Rien en base : tout se calcule à l'ouverture. Ni notification, ni e-mail
- **L'année suivante** : une entrée dans `PICKS` et `REVIEW_CARDS`, `REVIEW_YEAR`, et une annonce à son propre `id`

## Accueil public (`/accueil`, et `/` hors connexion)

- **Le premier écran reste à la connexion** (`PublicLanding.svelte`) : les membres passent par là pour
  entrer. « Découvrir BandStash » mène à la présentation, dessous
- **Trois usages** (`LandingTour.svelte`) : enregistrer les répétitions, écouter ensemble, garder ses
  idées. Un titre, une phrase, une vidéo, trois points : le texte suffit sans la vidéo
- **Une vidéo ne se charge qu'au clic** (`DemoVideo.svelte`) : avant, une image et un ▶. Jamais de
  lecture automatique, elles ont de la musique. Une seule à la fois, et lecteur du navigateur. Pour un
  membre connecté, elle met la barre du bas en pause, et inversement
- **Deux montages** : paysage, et vertical sous 640 px, où les textes du premier seraient illisibles
- Fichiers dans `src/lib/assets/decouverte/`, servis par l'application : ni cookie, ni service tiers.
  Chaque remplacement alourdit l'historique Git : n'y mettre que des versions définitives et allégées
  (2 à 4 Mo). Une nouvelle vidéo du même nom suffit, son adresse change au build
- **On y arrive** par l'adresse du site hors connexion, par « Découvrir BandStash » sur `/login` et sous
  un lien d'écoute public, et, connecté, par le même libellé (barre latérale, page « Plus »). Le
  domaine d'écoute public ne sert que `/ecoute/*` : ses liens vers le reste du site portent l'adresse
  complète (`siteOrigin`, `src/lib/legal.ts`), jamais un chemin relatif
- **Un mot par page** : à l'écran, « Accueil » est le tableau de bord (onglet du téléphone, rail) ;
  cette page-ci s'appelle « Découvrir BandStash », même si son adresse est `/accueil`
- **« Demander un accès »**, hors connexion seulement : un e-mail prérempli vers le contact des
  mentions légales (`LEGAL.publisher.email`). Pas d'inscription libre : on entre par une invitation, ou par un compte qu'ouvre un admin

## Pages légales (`/mentions-legales`, `/confidentialite`)

- **Publiques** (`PUBLIC_PATHS`, `src/routes/+layout.server.ts`) : la LCEN exige des mentions
  « directement et facilement accessibles », y compris à qui n'a pas de compte
- Liées depuis l'accueil public, `/login`, le bas de la barre latérale et la page « Plus »
  (`LegalLinks.svelte`). Dans ces deux derniers, « Découvrir BandStash » les précède (`home`) : connecté,
  `/` ouvre le tableau de bord, et le logo de la barre du haut mène aussi à `/accueil`
- Éditeur, hébergeur et contact vivent dans `src/lib/legal.ts`, seul endroit à modifier.
  Un champ encore inconnu vaut `TO_COMPLETE` et s'affiche tel quel plutôt que d'être inventé
- La politique de confidentialité décrit ce que fait **réellement** l'application : toute
  nouvelle donnée collectée, tout nouveau cookie ou service tiers (comme les vidéos YouTube)
  doit y être reporté
- Pas de bandeau cookies : seuls des cookies strictement nécessaires sont posés
  (`band_session`, `band_group`, `band_group_switched`, `band_admin`), et YouTube ne se charge qu'au clic

## Complétude des prises

La qualité et la complétude sont indépendantes. Le sélecteur du lecteur permet de
choisir Complète, Partielle, Passage travaillé ou Indéterminée. Automatique reprend
l’estimation, sans perdre le résultat calculé lors d’une correction. Une fois le choix
fait, le sélecteur quitte le bandeau : l’étiquette suffit, et « Modifier la complétude »,
dans le menu ⋮, le rouvre. En automatique, il reste en vue. La session et la fiche
morceau se filtrent par étiquette. Les playlists affichent aussi ce repère.

L’analyse compare chaque prise aux autres interprétations du même morceau, en
excluant son identifiant et ses doublons. Elle croise la durée de référence de la
fiche, la durée habituelle du groupe et les extrémités de l’alignement. La couverture
mesure la portion de la référence couverte par cet alignement, sans certifier que
chaque note a été jouée. Une durée seule peut signaler une prise courte mais ne
suffit pas à établir qu’un morceau est complet. Une référence insuffisante ou
contradictoire peut donner Indéterminée. Les choix manuels ont priorité.

Lors de la découpe uniquement, un alignement fort couvrant au moins 85 % de la
référence peut resserrer les bornes. Le moteur cherche un creux sonore autour d’une
marge de deux secondes. On peut écouter, rétablir ou déplacer les bornes, modifier
l’étiquette et ne garder que les prises complètes avant de valider. Les modifications
de durée, de fichier ou de morceau relancent l’estimation sans effacer les corrections.
Les prises existantes et les imports entiers ne sont jamais recoupés par ce traitement.

## Tempo d'un morceau et de ses prises

La fiche dit le tempo **voulu**, la prise montre le tempo **joué**. L'un ne modifie jamais l'autre.

### La fiche

Quatre cas (`songs.tempo_kind`, migration 073), choisis dans la fiche du morceau :

| Choix | En base | Ce qu'on saisit | À l'écran |
|---|---|---|---|
| **Non défini** | `NULL` | rien | rien |
| **Un seul** | `fixed` | le tempo, 20 à 300 BPM, obligatoire | « 96 BPM » |
| **Plusieurs** | `multiple` | combien de tempi différents (2 à 9) ; le BPM de départ, facultatif | « 3 tempi » |
| **Variable** (exprès, rare) | `variable` | rien | « Tempo variable » |

- « Combien » compte les tempi **différents** : un refrain qui revient au tempo du couplet n'en ajoute pas
- À la migration, une fiche qui avait un tempo est passée à « Un seul »
- Règles et libellés dans `src/lib/tempo.ts`, partagés par l'écran et le serveur

### La mesure

- **Toute prise avec piste audio** est mesurée d'elle-même, en tâche de fond, après la complétude et dans la même
  file (`scripts/music/tempo.mjs`, `tempo.py`), cinq morceaux par passage. Ni enregistrement perso, ni vidéo seule
- **Le résultat** (`recordings.tempo_analysis`) : un tempo et sa plage, plusieurs tempi avec leurs passages, un tempo
  variable, ou rien d'assez net (jeu très libre, prise trop courte)
- **La fiche guide la lecture** : « Un seul » donne toujours un tempo unique, « Plusieurs » jamais plus de tempi
  qu'annoncé, « Variable » une plage. Sans fiche, le module juge seul, en accordant les prises d'un même morceau
- Changer le tempo de la fiche refait la mesure de toutes ses prises ; changer le son ou le morceau d'une prise, la
  sienne (déclencheurs en base)
- **Limites** : la même pulsation se compte à 84 ou à 168, et sans fiche rien ne tranche ; un passage joué au double
  ou à la moitié n'est donc pas signalé comme un changement. Un piano-voix très libre reste souvent sans tempo

### Où elle se lit

- **Page d'une prise** : une pastille à côté du titre, et « Tempo de la prise » dans le menu ⋮. La fenêtre
  (`TakeTempoDialog.svelte`) donne la plage ou les passages, chacun menant à son endroit, et l'écart avec la fiche
  (« 3 BPM plus vite »)
- **Fiche sans tempo** : la fenêtre propose de le définir d'un geste — le tempo mesuré, la même pulsation comptée
  autrement, le nombre de tempi trouvés, ou variable. Tout membre, comme le reste de la fiche
- **Lignes de prise** (session, morceau), dans la provenance ; **« Infos » d'un morceau**, ce que mesurent ses prises
- La mesure d'une prise ne se corrige pas à la main : on corrige la fiche

## Accords d'une prise

La feuille dit la grille **écrite**, la prise montre les accords **joués**. Rien ne passe de l'un à l'autre.

- **À l'écran** : « Analyse de la prise », sous le lecteur de `/recording/[id]`, déplie une bande (`TakeChords.svelte`) qui suit la
  lecture. L'accord en cours est allumé, au tiers de la bande, pour lire ceux qui viennent ; en toucher un y va ; la
  largeur dit la durée
- **Majeur, mineur, diminué ou quinte**, en notation anglaise comme les feuilles : `F#m`, `C°`, et `B5` quand la tierce ne s'entend
  pas assez pour trancher. Dièses ou bémols selon la tonalité entendue ; « – » là où rien ne joue. Une septième ou un sus4 se
  lit comme l'accord le plus proche : la reconnaissance n'y est pas assez sûre
- **L'écran dit que c'est automatique, à vérifier à l'oreille.** Cette lecture ne se corrige pas : c'est la grille de la
  prise qui se corrige (voir plus bas), et elle prend la place de la bande dès qu'elle existe
- **Toute prise avec piste audio**, en tâche de fond, après le tempo et dans la même file, une par passage et en
  priorité basse, les plus récentes d'abord. Ni enregistrement perso, ni onglet Vidéo, dont le temps n'est pas celui de la piste audio
- **Comment** (`scripts/music/chords.py`) : un petit modèle libre, Basic Pitch (Spotify, Apache 2.0), dit quelles notes
  sonnent, dix fois par seconde. Chaque instant est comparé aux 24 accords, la basse comptant davantage, et la suite la
  plus plausible est retenue. Tout reste sur le serveur
- **Accord diminué** : un accord lu mineur s'écrit `C°` quand la quinte diminuée ressort nettement plus que la quinte juste
  (`FIFTH`, `chords.py`). Sa septième n'est jamais écrite, elle s'entend trop peu : `C°7` se complète à la main. Réglé sur
  « D'Allemagne » (Bm, C°7, C#, confirmé à l'oreille) : trouvé 13 fois sur 14, une fausse alerte sur 38 prises de quatre autres
  morceaux, aucune sur 19 prises de cinq morceaux gardés pour le contrôle. **Un seul morceau** en a un : à revoir sur un deuxième.
  Dans « D'Allemagne » même, deux à trois marques de plus par prise ne sont pas confirmées, surtout sur des accords mineurs où
  passe une quinte diminuée, et le même enchaînement dans les deux autres tons se lit encore mineur ou majeur
- **Pourquoi pas Librosa seule** : les deux ont été comparés sur 16 prises de 5 morceaux dont le groupe a écrit la grille,
  et qui n'ont servi à aucun réglage. Fondamentale juste 83 % du temps contre 80,5 %, majeur ou mineur compris 73 % contre
  71 %, et moins de quintes sans tierce (27 % contre 37 %). Les fondre en une seule lecture n'a rien ajouté (82 % et 72 %).
  Leur **désaccord**, lui, renseigne : d'accord, elles ont la bonne fondamentale 85 % du temps ; en désaccord, 42 % au mieux.
  Librosa sert donc de second avis dans la grille. Ces grilles étant simplifiées, parfois fausses, les chiffres comparent
  des méthodes ; ils ne donnent pas un taux d'erreur
- **En base** : `recording_chords` (migration 074), une ligne par prise analysée, `[]` si rien n'en ressort. Une table à
  part, pour ne pas alourdir les listes de prises. Le son change (recadrage défait) : la ligne part, l'analyse se refait.
  Changer la prise de morceau n'y touche pas. Hors de l'archive JSON d'un groupe : tout se recalcule
- **Limites** : un riff ou une basse seule donne des accords fantaisistes ; un accord de moins d'une demi-seconde est ignoré

## Analyses des prises (`/admin/analyses`)

Ce que BandStash a calculé, ce qui manque, ce qui tourne, et de quoi lancer le reste. **Admin global**, en mode admin, tous groupes confondus.
L'accueil de `/admin` en donne le résumé.

- **Cinq analyses** : accords entendus, tempo et complétude, faits d'office sur chaque nouvelle prise ; analyse de la prise et pistes séparées,
  que les membres demandent une à une et qu'un admin peut lancer en nombre. Le tableau et l'accueil de `/admin` les rangent sous « D'office »
  et « À la demande » (`ANALYSIS_MODES`)
- **« Où en sont les prises »** : un tableau par groupe, puis par morceau (`?groupe=`), puis par prise (`&morceau=`). « 10 sur 161 » : ce qui
  manque est en gras. Une analyse corrigée par un membre est faite ; une proposition d'un calcul remplacé depuis se lit « Ancien calcul » et
  compte parmi ce qui manque, leur nombre à côté pour un groupe ou un morceau (« 0 sur 161 · 9 à refaire ») ; une prise de plus de 20 min ou sans piste audio ne se compte pas
- **« Analyser »** la sélection — une prise, plusieurs, des morceaux, des groupes (`AnalysisLaunch.svelte`) :
  - **Quoi** : une ou plusieurs analyses, un lancement chacune. Ce qui manque est coché, jamais les pistes
  - **Quelles prises** : ce qui manque, ou tout refaire
  - **Quand** : maintenant, cette nuit à 2 h, ou à une date, à l'heure de l'appareil. À l'heure dite, la sélection se relit : une prise arrivée
    entre-temps en est. Serveur éteint à cette heure-là, le lancement part à son retour. Pas de répétition
  - **Priorité** : basse (d'office), normale, haute. Un lancement plus prioritaire passe dès la prise suivante, et reçoit plus de processeur. Elle se
    change en route
- **« En cours et à venir »** : avancement, prise calculée, temps restant, « Pause », « Reprendre », « Arrêter », « Lancer maintenant ». Pause et arrêt
  lâchent le calcul en cours ; ce qui est fait reste. Les cinq derniers finis se relisent, les autres s'effacent après 30 jours
- **Les membres passent avant**, quelle que soit la priorité : une prise à la fois dans la file commune, et leurs demandes entre deux. Les pistes
  ont leur propre file, comme quand un membre les demande. La page montre leurs demandes ; les découpes, en nombre seulement
- **Reprise après un redémarrage** : tout est en base (`analysis_batches`, migration 081)
- **Rien de ce que les groupes ont décidé ne change** : feuilles, accords décidés, analyses corrigées, fiches, étiquettes choisies à la main. Une prise
  illisible garde son résultat d'avant et se compte « sans résultat » ; trois échecs de suite mettent le lancement en pause
- **L'admin d'un groupe a la sienne** (`/group/analyses`, par une carte de « Gestion » ; `canManageGroup`), sur les prises de son groupe seulement :
  - Deux analyses, celles qui ne se font pas d'office : analyse de la prise et pistes séparées. Ses morceaux, puis leurs prises
  - Il lance **ce qui manque**, maintenant ou cette nuit, toujours en priorité basse : le serveur est commun. Les pistes, **20 prises à la fois**
    (`GROUP_STEMS_LIMIT`), un lancement de pistes à la fois par groupe
  - Il voit les lancements qui ne touchent que son groupe, et ce que ses membres demandent ; il n'arrête que les siens. D'un autre groupe, rien :
    un calcul qui attend est « En attente », sans dire derrière qui
  - Règles vérifiées par le serveur : `parseGroupLaunch` (`src/lib/analyses.ts`), `launchForGroup` et `dropGroupBatch`
- Passer par `src/lib/server/analyses.ts`. Un script lancé à la main en même temps ne gêne pas : le second attend

## Grille d'une prise

Les accords entendus disent *quand* ; la grille dit *dans quelle mesure*, et le groupe la corrige. Elle appartient à **une
prise** : c'est son temps à elle, et deux prises du même morceau ne tombent jamais aux mêmes instants.

### L'analyse propose

- **À la demande**, dans « Analyse de la prise » (`#analyse` l'ouvre) de `/recording/[id]` (`TakeGrid.svelte`), d'un seul bouton. La mesure (4/4
  d'office), le tempo, celui mesuré de la prise si on ne le change pas, et la grille vide sont repliés sous « Réglages ». Même file que les autres analyses, une à la fois ; on peut l'arrêter. La même
  demande n'est pas recalculée. Tout membre
- **Ce qu'elle rend** (`scripts/music/harmony.py`) : les mesures, leurs accords, la tonalité. Les accords viennent de la
  lecture de la prise (voir « Accords d'une prise »), les temps et la tonalité de Librosa, guidée par notre courbe de tempo.
  Le premier temps est choisi là où les accords et la basse changent
- **Une mesure plus courte qui revient** (un accord tenu deux temps à chaque tour de la boucle) est reconnue : elle porte sa
  signature (« 2/4 ») et la suite reste d'aplomb. Il faut la retrouver trois fois au moins, sur le même accord et entre les
  mêmes voisins (`halves`, `harmony.py`) : isolée, elle se confond avec un accord joué en avance. Contrôlé sur 36 prises,
  seules les quatre du morceau concerné ont changé
- **Ce qu'elle dit ne pas savoir** : une barre en tirets, premier temps incertain ; un accord souligné, Librosa entend une
  autre fondamentale, ou l'accord est lu diminué (« C° ou Cm ? »). Leur nombre est dit au-dessus de la grille ; « Aller à la suivante » les
  parcourt en lecture, « Suivante à vérifier » en correction. Là où rien ne bat, un passage **libre** : un accord par case,
  sans numéro de mesure
- Le son analysé est celui d'avant amélioration. S'il change pendant le calcul, le résultat est jeté

### Les sections, proposées puis validées

- **L'analyse propose aussi la structure** (`scripts/music/sections.py`) : intro, couplet, refrain, pont, instrumental,
  interlude, fin. Quatre indices, mesure par mesure : le chant paraît ou se tait (YAMNet), la boucle d'accords se rompt, un
  passage revient ailleurs, le son change ; et des longueurs de 4 ou 8 mesures si possible. **L'entrée de la voix ouvre
  le premier couplet**, ou une à deux mesures plus tôt si les accords le disent, jamais juste après. Un passage chanté de plus de
  20 mesures sur une même boucle se coupe là où le chant reprend son souffle. Les noms suivent l'ordre et les
  retours : le couplet ouvre, le refrain est ce qui le suit le plus souvent. Ni les paroles ni la feuille ne sont lues
- **Rien n'est acquis sans un membre.** Une section proposée a un contour en tirets et un « ? » ; validée, un aplat de
  couleur. L'état se garde avec la grille : enregistrée sans tout valider, elle dit encore à tous ce qui reste à confirmer
- **La frise** (`GridStructure.svelte`), au-dessus des mesures : le morceau d'un coup d'œil, une couleur par nom, la section
  en cours soulignée. Toucher une section y va
- **« Vérifier les 11 sections »** (« 11 sections à valider » sur une grille déjà gardée) ouvre la liste (`GridSections.svelte`) : écouter le début, changer le nom, avancer ou reculer
  le début d'une mesure, valider, retirer. Les **passages semblables** se valident ensemble — renommer « Couplet » en
  « Refrain » puis valider les trois d'un geste. Une intro et une fin restent à part : l'interlude joue souvent pareil.
  « Tout est juste » valide le reste
- **Le numéro ne s'écrit pas** : « Couplet 2 » se déduit de l'ordre
- **Sans chant audible**, pas de couplet ni de refrain, mais « Partie A, B… ». Moins de 12 mesures battues : aucune section
- **À la main** : dans « Mesures », on nomme la section qui commence à une mesure ; « Chercher où ça revient » compare les
  fondamentales et propose, sans rien nommer
- **Une grille déjà corrigée** garde ses mesures : une nouvelle analyse propose de n'en prendre que les sections, et
  celles que quelqu'un a validées ne bougent pas

### Le groupe corrige

- **Rien n'est au groupe avant « Garder cette analyse »** (elle ne touche pas à la feuille, d'où son nom), et une nouvelle analyse ne touche jamais à
  la grille enregistrée : elle se propose à côté
- **Lire** : quatre mesures par ligne, celle en cours allumée, toucher une mesure y va. Une section se met **en boucle**,
  et la lecture se lance si la prise est en pause ; chercher ailleurs l'arrête
- **Corriger** (`GridBarEditor.svelte`) : un accord par temps (`F#m`, `Fa#m`, `N` quand rien ne joue), prendre l'autre
  lecture d'un accord douteux, dire où est le premier temps — pour toute la suite —, déplacer une barre, couper, réunir,
  retirer, changer la signature d'une mesure. « Défaire » remonte pas à pas
- **À deux en même temps** : le second à valider apprend que l'autre a enregistré, voit combien de mesures diffèrent, et choisit.
  Chaque version remplacée reste dans « Versions précédentes »
- **Partir d'une grille vide**, au tempo donné et depuis la position du lecteur, quand l'analyse n'aboutit pas
- **Copier pour la feuille de répétition** : la grille en ChordPro, à coller. La feuille ne change pas d'elle-même
- Quitter la page avec des corrections demande confirmation ; replier le panneau les garde
- **Recadrage défait** : la grille glisse d'autant, comme les repères des commentaires
- Prises avec piste audio seulement, pas sur l'onglet Vidéo, dont le temps n'est pas celui de la piste. Ni enregistrement
  perso, ni lien d'écoute public. Pas de notification. La grille enregistrée entre dans l'archive JSON d'un groupe

### Grille de référence d'un morceau

Une grille corrigée dit ce que le morceau **est** ; celle d'une autre prise dit ce qu'on y a joué. On compare la seconde à la
première.

- **La valider** : sous l'en-tête de la grille enregistrée d'une prise, « Retenir ceux de cette prise ». Tout membre. Il
  faut que toutes ses sections soient validées ; les mesures encore « à vérifier » sont seulement citées dans la question.
  Une par morceau : la remplacer demande confirmation (`warning`) et nomme ce qu'on remplace
- **Une copie, en mesures et en temps** (`song_grids`, migration 076), jamais en secondes : chaque prise a son tempo. Corriger
  la prise d'origine ne la change pas, « Mettre à jour les accords décidés » le propose. Supprimer la prise ne l'emporte pas
- **La lire** : « Décider d'après les prises », dans l'onglet « Feuille » du morceau (`/songs/[id]#grille`), avec la prise d'où elle vient, et de quoi la copier pour la
  feuille de répétition. Elle s'y établit aussi à partir de plusieurs prises, voir « Ce qu'on joue ». **Retirer** : qui l'a validée et les admins du groupe (`canDeleteGroupContent`)
- **Comparer** : la page d'une prise dit la part de mesures semblables, que sa grille soit proposée, enregistrée ou en cours
  de correction. « Comparer » marque les mesures : **différente** (« réf. A B »), **en plus**, et à leur place celles qui
  **manquent**. « Écart suivant » y mène
  - Les deux suites de temps sont recalées l'une sur l'autre : un couplet sauté ou une intro plus longue ne rend pas fausse la
    suite. Une prise partielle n'est pas fausse non plus : ce qu'elle ne joue pas au début ou à la fin est dit à part
  - **Diminué et mineur** sont deux accords différents, ici comme dans « Ce qu'on joue » et face à la feuille ; `B°`, `Bdim7` et `Bm7b5`
    n'en font qu'un
  - **Ne compte pas comme un écart** : une tierce qu'on n'entend pas (`B5` pour `Bm`), une septième, une basse, un accord posé
    un temps plus tôt ou plus tard, un passage que l'une des deux grilles laisse libre
  - **Jouée dans un autre ton** : la référence est transposée, l'écran dit de combien. **Premier temps décalé** : dit à part
  - Sous 50 %, les grilles se ressemblent trop peu : l'écran le dit, et suggère de refaire l'analyse à un autre tempo
- **« Reprendre leurs sections »** reporte celles de la référence sur la prise, à leur place dans son temps. Elles restent
  proposées, à valider ; les accords, eux, ne se reprennent pas
- **Un écart n'est pas une faute de jeu** : l'analyse se trompe aussi. Deux prises d'un même morceau, non corrigées, se
  ressemblent de 54 à 100 % selon les morceaux ; deux morceaux différents, autour de 35 %
- Un morceau « À nommer » qui a une référence n'est plus supprimé quand sa dernière prise le quitte. Elle part avec le
  morceau, et entre dans l'archive JSON d'un groupe

- **Ou un endroit à la fois**, dans la feuille : « Corriger » de l'écran « Jouer » (voir « Corriger »). Une référence née ainsi dit combien de mesures
  y ont été choisies ; retouchée ainsi, elle n'est plus la copie d'une prise

### La référence et la feuille de répétition

La référence est ce que le groupe a **décidé**, prises à l'appui ; la feuille est ce qu'on **lit** pour jouer. L'une ne remplace pas
l'autre, et rien ne les accorde d'office : l'écran dit où elles diffèrent.

- **Où** : en tête de l'onglet « Feuille », « La feuille diffère des accords décidés à 3 endroits » ; « Voir » mène à la liste,
  au-dessus de la référence (`SheetReference.svelte`), où l'on arrive aussi en validant « Ce qu'on joue ». Feuille en mesures seulement
- **Mesure contre mesure** (`sheetGaps`, `src/lib/sheet-reference.ts`, testé) : ni tempo ni bord flou, contrairement à une prise. Une
  septième, une tierce qu'on n'entend pas, un accord posé un temps plus tôt ne sont pas des écarts. Jouée dans un autre ton, la
  référence est transposée dans celui de la feuille
- **« Reprendre »**, un endroit à la fois ou tous, écrit les accords de la référence dans la feuille (`setBars`,
  `src/lib/chord-correction.ts`) : paroles, barres et autres mesures ne bougent pas. Tout membre, pour tout le groupe ; « Défaire »
  aussitôt, et la feuille d'avant reste dans ses versions précédentes. Mêmes gardes que dans l'atelier (`src/lib/sheet-edit.ts`)
- **À faire dans l'atelier** : des mesures en plus ou en moins, et un refrain écrit une fois que la référence joue autrement d'un
  passage à l'autre
- Les noms de sections ne se comparent pas. Un écart voulu reste affiché : la référence se change dans « Ce qu'on joue »
- Pas de notification, pas de migration

### Ce qu'on joue : la grille commune aux prises

Quand la feuille est en mesures, le plus simple est de choisir **dans la feuille** (voir « Corriger »). Cette vue-ci sert à partir de zéro, et à voir d'un
coup toute la structure.

Une reprise a déjà sa grille. Une composition se cherche : il faut entendre ce qu'on joue, voir ce qui change d'une prise à
l'autre, puis fixer une façon de jouer.

- **Où** : « Décider d'après les prises », dans l'onglet « Feuille » du morceau (`SongTakesGrid.svelte`). Avec une référence, une bascule « Accords décidés / Ce qu'on joue ».
  « Analyser les prises » écoute celles qui n'ont pas de grille, une à la fois, 30 au plus, les plus récentes d'abord ; tout membre
  la lance ou l'arrête, et on peut quitter la page. Il faut deux prises
- **La grille commune** (`gatherTakes`, `src/lib/takes-grid.ts`) : les prises sont recalées sur l'une d'elles, dite « Structure de la
  prise N », qui donne les mesures et les sections. À chaque mesure, la façon de jouer du plus grand nombre. Une prise partielle compte, une prise
  jouée dans un autre ton ou comptée à moitié est ramenée aux autres. Celle qui ressemble trop peu est laissée de côté, et l'écran le dit
- **Structure** : d'office la prise la plus proche des autres, de préférence une dont un membre a gardé la grille. Une grille corrigée
  par un membre passe avant l'analyse de la même prise
- **« 4 endroits où vous ne jouez pas toujours pareil »** : une autre façon de jouer ne se demande que si deux prises au moins l'ont, et
  une sur cinq. En dessous, c'est le plus souvent une erreur de lecture. Un accord changé un temps plus tôt, une tierce qu'on n'entend pas ne se
  demandent pas. Les passages semblables n'en font qu'un, tranché partout à la fois
- **Pour chaque endroit** : les versions, les prises où on les entend et leurs dates — une façon de jouer abandonnée se voit là —,
  chaque prise s'écoutant sur cet endroit seul, une mesure avant et une après. On garde, on choisit, ou l'on écrit autre chose
  (« G7 », « G Gm »). Toute autre mesure s'ouvre de même au clic
- **« Décider ces accords »**, une fois les sections validées : la grille devient celle du morceau, « d'après 18 prises ». Rien n'est
  au groupe avant. Ce qui n'a pas été tranché garde la version la plus jouée, et la question le dit. Si quelqu'un a changé la
  référence entre-temps : `409`
- **Ce que le groupe a déjà tranché l'emporte sur le nombre** : avec une référence, ses accords et ses sections se reportent sur la
  grille commune (`followReference`). Sections à revalider seulement si les mesures ne sont pas les mêmes
- Les barres ne s'y corrigent pas : ouvrir la prise de structure, corriger sa grille, revenir
- Pas de migration : `song_grids` porte la grille, sans prise d'origine, avec le nombre de prises. Les choix en cours ne se gardent pas, et
  quitter la page le demande
- **Ce que ça vaut**, sur deux morceaux dont la grille est écrite : « Shower of Seeds » (18 prises), accords justes 89 % en moyenne avant,
  96 % après, dont un `Gm` lu une fois sur deux ; « Restart » (13 prises), 72 % du temps contre 81 %. Trois à cinq prises suffisent au premier, le second
  gagne jusqu'au bout. Mais la grille commune n'annonce pas mieux une prise de plus que la plus centrale d'entre elles : son
  intérêt est une base propre, et surtout les endroits qui divergent. Une erreur que toutes les prises partagent y reste

### Ce que ça vaut

- Sur la seule prise dont le groupe a relu la grille (113 mesures) : 110 barres à moins de 120 ms, et la bonne fondamentale en
  tête de mesure 108 fois sur 110. **Une seule prise** ne dit pas ce que donneront les autres : sur 42 passages de 40 prises,
  les deux indices du premier temps s'accordent 29 fois
- **Sections** : sur cette même prise, 9 limites sur 10 à moins de trois secondes, couplets et refrains nommés comme par le
  groupe. Elle a servi au réglage, avec sept prises de trois autres morceaux. Jugé en dehors : « Shower of Seeds » sort avec
  la même structure sur trois prises, conforme à sa feuille au pont près ; d'autres se trompent franchement. « Hero », où
  couplet et refrain ont les mêmes accords, garde des passages trop longs, tous nommés « Couplet »
- **Limites** : une mesure courte qui ne revient pas décale la suite, on place alors le premier temps à la main ; une pulsation comptée à moitié ou au double donne des mesures de la mauvaise longueur, on refait alors l'analyse
  avec le bon tempo ; un jeu très libre reste libre
- Mémoire : environ 400 Mo le temps du calcul, quelques secondes sur un ordinateur portable récent
- **Une prise séparée en pistes s'analyse mieux** — voir « Pistes séparées d'une prise »

## Pistes séparées d'une prise

Couper la basse pour jouer la sienne, écouter la voix seule, vérifier ce que fait la batterie : la prise se sépare en **voix**,
**batterie**, **basse** et **autres instruments**.

- **À la demande**, par « Pistes » dans le bandeau du lecteur de `/recording/[id]` (`TakeStems.svelte`), une fois pour tout le
  groupe. Tout membre demande, arrête ou efface les pistes : elles se recalculent. Effacer demande confirmation (`warning`)
- **Le calcul est long** : quelques minutes par prise, une séparation à la fois. Elles ont leur propre file : reconnaître un envoi ou
  analyser une grille n'attend pas derrière. L'écran dit la part faite, et on peut quitter la page. Prises de 20 min au plus, avec
  piste audio. Supprimer la prise, sa session ou son groupe arrête le calcul ; ce qu'un arrêt du serveur laisse à moitié écrit
  s'efface au démarrage (`sweepStemParts`). Ni enregistrement perso, ni lien d'écoute public. Pas de notification
- **Régler** : par piste, un volume (0 à 150 %), « Couper », « Seule » (plusieurs à la fois), et le téléchargement en mp3. « Tout
  remettre » rend la prise. Les réglages sont à soi et ne se gardent pas ; panneau replié, le bouton dit « réglées »
- **C'est la prise qui mène** (`StemMixer`, `src/lib/stem-mixer.svelte.ts`) : le lecteur partagé garde le temps, la forme d'onde, les
  repères et le compte des écoutes, et se tait pendant que les pistes jouent. Sans réglage, on entend la prise elle-même, et rien
  n'est téléchargé. Quitter la page y revient
- **Par morceaux de 10 s** : quatre fichiers entiers décodés prendraient 400 Mo, trop pour un téléphone. `separate.py` encode donc
  des trames de taille fixe, décodables seules (`src/lib/stems.ts`). Changer cet encodage oblige à refaire toutes les pistes
- **Séparées du son tel qu'on l'écoute** au moment de la demande, amélioré ou non. Améliorer le son ensuite ne les refait pas : les
  effacer et les redemander
- **Un instrument qui ne joue pas n'a pas de piste** (`recording_stems.absent`, migration 082). Le modèle en rend toujours quatre : sans
  batteur ou sans bassiste, il n'y met que des restes. L'écran n'en propose pas le réglage et le dit (« Pas de batterie ni de basse
  dans cette prise ») ; sans l'une ni l'autre, « Autres instruments » devient « Instruments »
  - **Présent** : entendu 10 secondes au moins, à moins de 20 dB sous le niveau moyen de la prise (`absent`, `separate.py`). Compté en
    secondes et non en moyenne, pour garder une voix qui n'entre qu'à la fin. Mesuré sur 56 prises : les 20 de Brume sortent sans
    batterie ni basse, les 9 de L'Air de Réan sans batterie, et aucune batterie de The Lambda n'est perdue (−12 dB et plus avec un batteur, −25 dB et moins sans)
  - **Rien ne se perd** : la piste absente suit les autres instruments, volume et coupure compris (`gainsOf`, `src/lib/stems.ts`). Son fichier
    reste, l'analyse de la prise s'en sert. Un instrument joué quelques secondes seulement s'entend donc là
  - Les prises séparées avant sont mesurées au démarrage de l'application, quelques secondes chacune (`markAbsentStems`)
  - **Limite** : un jeu percussif peut passer pour une batterie. Une piste de trop reste alors proposée
- **Pas parfait** : un peu d'une piste reste dans une autre, et un instrument rare part où il peut. L'écran le dit
- Les fichiers (`{id}.stem-….mp3`, 4,8 Mo par minute de musique en tout) comptent dans le volume du groupe et partent avec la prise. Un recadrage défait les
  efface. Ni la sauvegarde de la prod, ni l'archive JSON d'un groupe ne les emportent
- **Le modèle** : HTDemucs (Meta), exporté en ONNX, sur le serveur. Son code est sous licence MIT ; celle de ses **poids n'est pas
  tranchée** par son auteur, une partie des données d'entraînement étant réservée à la recherche. À régler avant tout usage payant

### Ce que l'analyse y gagne

Quand les pistes existent, la grille de la prise s'en sert : les accords se lisent sur la basse et les autres instruments, sans la voix
ni la batterie. Une grille analysée avant elles le dit et propose « Refaire l'analyse avec les
pistes » (`stems_unused`), sauf sur la grille de référence du morceau ; celle qu'un membre a enregistrée ne bouge pas. La bande des accords entendus, elle, reste lue sur la prise entière.

- **Un gain réel, mais modeste.** Sur 24 prises de 7 morceaux dont la grille est écrite : bonne fondamentale 83,7 % du temps contre
  81 %, majeur ou mineur compris 75,7 % contre 72,1 %. Deux prises d'un même morceau se ressemblent à 65,8 % contre 62,3 %
- Sur la prise relue par le groupe, presque rien ne change : 109 fondamentales sur 110 au lieu de 108, les mêmes barres
- **Avec un batteur, les mesures** : tempo et temps se suivent sur la batterie, la basse et les autres instruments, sans la voix. Une intro
  sans batterie, comptée aux 3/4 ou aux 4/3 de son tempo, prend celui auquel le batteur entre (`counted_in`). Le gain est local, mais
  franc : cinquante secondes de « Restart » (prise 9) étaient comptées à 157 BPM au lieu de 122, accords à cheval sur les barres
  - Sans batteur (`drummer`), le tempo se suit sur la prise entière. La piste « batterie » n'y porte que des restes, les attaques les plus
    sèches : ajoutées aux autres, elles aident un peu à placer les temps
  - **La batterie seule ne suffit pas** : elle se tait, ou se dédouble. Sur la prise relue, 68 barres justes au lieu de 111
  - **Grosse caisse et caisse claire** tombent bien où on les attend (1 et 2-4), mais les ajouter au choix du premier temps n'a rien changé :
    les accords et la basse le trouvaient déjà
- **La voix isolée ne sert pas aux sections** : le chant s'y repère plus nettement, mais les couplets et refrains n'en sortaient
  meilleurs que sur « Hero », et parfois moins bons sur « Shower of Seeds »
