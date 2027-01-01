# Conventions et architecture

## Structure des fichiers

```
src/
├── lib/
│   ├── server/
│   │   ├── db.ts          # client postgres.js + helpers SQL
│   │   ├── storage.ts     # lecture/écriture fichiers audio
│   │   ├── ffmpeg.ts      # conversion mp3, proxy, détection des blancs, canal muet, extraction, durée,
│   │   │                  #   miniature du logo de groupe, recadrage des images déposées
│   │   ├── audio-enhance.ts # amélioration du son d'une prise : mesure, aperçu, application,
│   │   │                  #   retour à l'original (réglages partagés : src/lib/audio-enhance.ts)
│   │   ├── audio-profile.ts # profil d'un fichier pour le mode expert : spectre par tiers
│   │   │                  #   d'octave, bruit de fond, répartition des niveaux, au fil de l'eau
│   │   │                  #   (courbes des graphiques : src/lib/audio-enhance-curves.ts)
│   │   ├── audio-trim.ts  # recadrage d'un enregistrement (bornes début/fin) : validation avant
│   │   │                  #   ffmpeg, empreinte propre à chaque coupe, contrôle du rendu
│   │   │                  #   coupe à l'envoi, retour au fichier entier (recadrage défait)
│   │   ├── mp3-cut.ts     # coupe d'un mp3 sur ses octets, aux frontières de trames, et recollage
│   │   ├── trim-segments.ts # découpe d'un fichier recadré : ce qui sort du passage part écarté
│   │   ├── peaks.ts       # forme d'onde d'une prise : extraction ffmpeg, cache à côté du mp3
│   │   ├── deletion-requests.ts # demande de suppression d'une prise : destinataires, envoi
│   │   │                  #   (notification `deletion_request`), demandes faites et reçues
│   │   ├── recording-grids.ts # grille d'une prise : analyses demandées, enregistrement par révision, versions
│   │   │                  #   (retouches : src/lib/recording-grid.ts ; calcul : scripts/music/harmony.py)
│   │   ├── recording-stems.ts # pistes séparées d'une prise : demande, état, retrait (calcul : scripts/music/separate.py ;
│   │   │                  #   découpage et réglages : src/lib/stems.ts ; écoute : src/lib/stem-mixer.svelte.ts)
│   │   ├── song-grids.ts  # grille de référence d'un morceau : validation, lecture, retrait (comparaison : src/lib/song-grid.ts)
│   │   ├── song-takes.ts  # grille commune aux prises d'un morceau : analyses manquantes, état (calcul : src/lib/takes-grid.ts)
│   │   ├── sheet-choices.ts # accords à choisir dans la feuille, d'après les prises, et ce que le groupe décide (calcul : src/lib/sheet-choices.ts)
│   │   ├── practice.ts    # « Jouer » : feuille en mesures d'un morceau, prises et temps de chacune (calcul :
│   │   │                  #   src/lib/practice.ts ; format : src/lib/measured-sheet.ts, schémas : src/lib/chord-shapes.ts,
│   │   │                  #   positions de guitare : src/lib/guitar-positions.ts,
│   │   │                  #   leur son : src/lib/chord-sound.ts)
│   │   ├── analyses.ts    # analyses des prises pour l'admin : état par groupe, morceau et prise, lancements (moment, priorité,
│   │   │                  #   pause, reprise après redémarrage) ; types et formulaire : src/lib/analyses.ts
│   │   ├── listens.ts     # écoutes d'une prise : enregistrement (lectures par membre et par jour),
│   │   │                  #   nombre d'auditeurs, détail pour /group/listens (seuil : src/lib/listen-meter.ts)
│   │   ├── upload-stream.ts # réception multipart d'un fichier audio (prise ou import)
│   │   ├── imports.ts     # zone de transit des outils audio d'après upload
│   │   ├── youtube.ts     # vidéo YouTube d'une prise : lien, oEmbed, doublon
│   │   ├── playlists.ts   # bibliothèque de playlists : durée, premiers morceaux, pistes à lancer
│   │   ├── setlists.ts    # lecture des setlists et de leur programme (durée sommée)
│   │   ├── comments.ts    # commentaires d'une cible (prise, setlist ou publication) + réactions
│   │   ├── personal.ts    # espace perso : enregistrements d'un utilisateur, fichiers, droit d'écoute,
│   │   │                  #   classement d'un enregistrement en prise d'une session
│   │   ├── posts.ts       # publications dans le groupe (enregistrement perso, vidéo, suggestion) + pouces
│   │   ├── feed.ts        # fil d'actualité : toutes les sources ordonnées, paginé par curseur
│   │   ├── account-email.ts # adresse e-mail d'un compte : demande, lien de confirmation, retrait
│   │   ├── password-reset.ts # « Mot de passe oublié ? » : demande, envoi par un admin, nouveau mot de passe
│   │   ├── invitations.ts # invitations à rejoindre un groupe : envoi, liste, acceptation, compte créé
│   │   ├── invitation-actions.ts # leurs actions de formulaire, communes à /group et /admin/groups/[id]
│   │   ├── email-tokens.ts # liens envoyés par e-mail : création, empreinte, domaine
│   │   ├── client-address.ts # adresse du visiteur, pour limiter les essais
│   │   ├── mailer.ts      # envoi des e-mails par SMTP (rien ne part en dev : affiché dans le terminal)
│   │   ├── email-templates.ts # texte des e-mails, sans ressource distante
│   │   ├── password.ts    # mot de passe d'un compte : redemander l'actuel, le remplacer
│   │   ├── admin-mode.ts  # mode admin : application reliée, codes, cookie `band_admin`
│   │   ├── totp.ts        # codes à 6 chiffres (RFC 6238) et codes de secours, calcul seul
│   │   ├── qr.ts          # QR code en tracé SVG (mode admin), par `uqr`
│   │   ├── seal.ts        # chiffrement de ce qui se relit (jetons d'écoute, clé des codes)
│   │   ├── share-links.ts # liens d'écoute publics : jeton, résolution, ce qui est exposé
│   │   ├── songs.ts       # référentiel : lecture du formulaire de fiche, modification,
│   │   │                  #   suppression d'un morceau (scopée au groupe, sans prise)
│   │   ├── song-covers.ts # pochettes de morceau : dépôt (recadrage ffmpeg), lecture, retrait
│   │   ├── song-attachments.ts # partitions PDF d'un morceau : dépôt (plusieurs à la fois), lecture, retrait
│   │   ├── score-documents.ts # feuilles de répétition : validation, accès, droit de suppression, versions (écart et messages :
│   │   │                  #   src/lib/sheet-versions.ts)
│   │   ├── session-photos.ts # photo de bandeau d'une session : dépôt (recadrage ffmpeg), lecture, retrait
│   │   ├── setlist-photos.ts # photo d'une setlist : bandeau et affiche, dépôt, lecture, retrait
│   │   ├── members.ts     # page d'un membre : fiche dans le groupe actif, activité récente
│   │   ├── avatars.ts     # photo de profil : dépôt (recadrage ffmpeg), retrait, lecture selon
│   │   │                  #   le partage d'un groupe, versions d'un lot de comptes (fil)
│   │   ├── attendance.ts  # présences à un événement de groupe : question, réponses, relance, date déplacée
│   │   ├── create-activity.ts # création d'une activité : événement, session s'il en faut une, notification
│   │   ├── date-form.ts   # ce que propose « Nouvelle date » : morceaux, setlists, membres, dates prévues, horaires habituels
│   │   ├── event-program.ts # programme de travail d'un événement : lecture, validation, réécriture
│   │   ├── places.ts      # lieux du groupe (/group) : liste, ajout, modification (renommage propagé), retrait
│   │   ├── addresses.ts   # Base Adresse Nationale : recherche d'une adresse pour un lieu
│   │   ├── images.ts      # images déposées : format lu dans les octets, taille de requête
│   │   ├── deezer.ts      # catalogue Deezer : recherche d'une reprise, détail, pochette d'album
│   │   ├── review-video.ts # vidéo du bilan assemblée par ffmpeg, pour un navigateur sans encodeur (envoi : src/lib/frame-pack.ts)
│   │   ├── year-review.ts # bilan de l'année d'un membre, tous groupes réunis : chiffres, photos, extraits (scènes et phrases :
│   │   │                  #   src/lib/year-review.ts ; image et vidéo à partager : src/lib/year-review-image.ts,
│   │   │                  #   src/lib/year-review-video.ts, rangée en MP4 par src/lib/mp4.ts ou, faute d'encodeur, par review-video.ts ; photos en deux encres :
│   │   │                  #   src/lib/two-inks.ts)
│   │   ├── announcements.ts # annonces en bandeau : liste déclarée dans le code, condition par
│   │   │                  #   compte, la prochaine à montrer, fermeture (par compte)
│   │   └── notifications.ts # écriture (fan-out, filtré par les préférences) et lecture
	│   └── components/
	│       ├── ConfirmDialog.svelte   # confirmation réutilisable, selon le niveau de risque
	│       ├── EmptyState.svelte      # liste vide : ce qui manque et l'action pour y remédier
│       ├── Menu.svelte            # menu déroulant (bouton + panneau) : partage, ⋮ d'une prise,
│       │                          #   cloche des notifications
│       ├── AudioPlayer.svelte     # lecteur WaveSurfer.js
│       ├── AudioRecorder.svelte   # enregistrement en direct depuis le navigateur (micro, interface)
│       ├── TrimNotice.svelte      # avertissement « recadré », dans la frise et au-dessus de l'envoi
│       ├── TrimRestore.svelte     # « Rétablir l'enregistrement entier » (prise, enregistrement perso)
│       ├── Modal.svelte           # fenêtre modale (Échap ne ferme que la plus haute) ; socle des dialogues,
│       │                          #   attachée au corps de la page d'où qu'on l'ouvre
│       ├── MiniPlayer.svelte      # mini-lecteur persistant (barre du bas), pilote `player.svelte.ts`
│       ├── PlayerPanel.svelte     # volet du mini-lecteur : file d'attente, plein écran au téléphone
│       ├── RecordingPlaybackActions.svelte # ▶ / ⏸ d'une prise vers le mini-lecteur (ou « Voir » pour une vidéo seule)
│       ├── NextActivity.svelte    # prochaine activité du groupe, en grand (tableau de bord) ;
│       │                          #   ses actions selon le moment : src/lib/next-activity.ts
│       ├── SessionSleeve.svelte   # bandeau « Pochette » d'une fiche session
│       ├── SleeveBackdrop.svelte  # fond des bandeaux « Pochette » : photo voilée, décor de session
│       │                          #   ou vinyle au nom du groupe (avec `.sleeve-banner`, src/app.css)
│       ├── BandstashLogo.svelte   # logo animé de l'accueil public (joué une fois)
│       ├── PublicLanding.svelte   # accueil public (`/`, `/accueil`) et connexion
│       ├── LandingTour.svelte     # « Découvrir BandStash », sous l'accueil : trois usages en vidéo, demande d'accès
│       ├── DemoVideo.svelte       # une de ces vidéos : image et ▶, chargée au clic, paysage ou verticale
│       ├── YouTubePlayer.svelte   # lecteur de la vidéo YouTube d'une prise (API IFrame, chargée à la demande)
│       ├── YouTubeEmbed.svelte    # vidéo YouTube citée dans un commentaire (vignette, iframe au clic)
│       ├── CommentsPanel.svelte   # commentaires d'une prise + formulaire d'ajout (page lecteur)
│       ├── MentionTextarea.svelte # saisie de commentaire avec autocomplétion des @mentions
│       ├── MembersInput.svelte    # participants d'une session en vignettes (saisie libre)
│       ├── CommentList.svelte     # liste de commentaires + réactions 👍/👎 (partagée) ;
│       │                          #   commentaire courant, suivi de lecture, repli des plus anciens
│       ├── RecordingContextBar.svelte # page d'une prise : retour à la session ou au morceau,
│       │                          #   l'autre page, précédent / suivant (src/lib/recording-origin.ts)
│       ├── RecordingMiniBar.svelte # page d'une prise : le lecteur réduit à 56 px, collé en haut
│       │                          #   quand sa carte a quitté l'écran (lecture, repères, position)
│       ├── RecordingFollowUp.svelte # page d'une prise, sous les commentaires : retour, prise suivante
│       ├── RecordingRow.svelte     # une prise en piste de tracklist (vues session et morceau) ;
│       │                          #   porte le menu ⋮ de la prise et l'état « en lecture »
│       ├── SongCover.svelte       # morceau : un disque, ou la pochette déposée d'où dépasse le disque
│       ├── Avatar.svelte          # pastille d'un membre : sa photo de profil, sinon ses initiales
│       ├── InstrumentsInput.svelte # instruments joués dans un groupe, en vignettes (profil)
│       ├── SongFields.svelte      # champs de la fiche d'un morceau (ajout, tableau de /songs,
│       │                          #   édition sur la page du morceau)
│       ├── SongCoverEditor.svelte # déposer, remplacer, retirer la pochette (page du morceau)
│       ├── SongAttachments.svelte # partitions PDF d'un morceau : liste, ajout, retrait (page du morceau)
│       ├── CatalogSearch.svelte   # recherche d'une reprise sur Deezer (fiche et pochette)
│       ├── PlayAllButton.svelte   # « tout écouter » : enchaîne des prises dans le mini-lecteur
│       ├── SongWave.svelte        # forme d'onde d'une ligne de morceau (vue session), aperçu seul ;
│       │                          #   barres chargées et gardées par src/lib/wave-bars.ts
│       ├── RoundPlayButton.svelte # le ▶ rond orange des en-têtes (affichage seul)
│       ├── SleeveBanner.svelte    # structure commune des bandeaux « Pochette » : surtitre, titre,
│       │                          #   précisions, commandes, et le visuel de chaque objet (`backdrop`, `art`)
│       ├── SongSleeve.svelte      # bandeau « Pochette » d'un morceau : son disque, ou sa pochette
│       ├── SleeveDisc.svelte      # le grand vinyle d'un bandeau (morceau, écoute publique)
│       ├── SessionScene.svelte    # décor d'une session sans photo, selon son type
│       ├── PlaylistSleeve.svelte  # bandeau d'une playlist : sa pile de pochettes
│       ├── PlaylistCover.svelte   # pile de pochettes d'une playlist, ses quatre premiers morceaux dessus
│       ├── SongTile.svelte        # un morceau en tuile carrée : son disque sur un carton, ou sa pochette
│       ├── LibraryCard.svelte     # un objet d'une bibliothèque, carte ou ligne selon `.library`
│       ├── LibraryAddCard.svelte  # l'emplacement vide en pointillés, en tête d'une bibliothèque : en créer un
│       ├── LibraryToolbar.svelte  # recherche, filtres en pastilles, tri et affichage d'une bibliothèque
│       ├── PersonalSleeve.svelte  # bandeau de l'espace perso et d'un enregistrement : la cassette
│       ├── Cassette.svelte        # visuel d'un enregistrement perso, à sa teinte ; tourne quand il joue
│       ├── SessionCard.svelte     # la prochaine date (/sessions, /group) : un bandeau de session, en réduction
│       ├── UpcomingRow.svelte     # une date à venir après la prochaine, en une ligne (/sessions)
│       ├── GroupSleeve.svelte     # bandeau du groupe (/group) : sa photo, ou son visuel
│       ├── GroupEmblem.svelte     # visuel d'un groupe sans photo : caisse, pass ou t-shirt (src/lib/group-emblem.ts)
│       ├── SuggestionNote.svelte  # un morceau suggéré : un mot scotché au mur (publication, fil)
│       ├── MemberSleeve.svelte    # bandeau d'un membre : sa fiche, son profil
│       ├── PageTabs.svelte        # rubriques d'une page, sous son bandeau (src/lib/page-tabs.ts)
│       ├── AvatarStack.svelte     # membres en pastilles superposées, avec leur réponse au contour
│       ├── ViewToggle.svelte      # grille / liste (src/lib/library-view.svelte.ts)
│       ├── TrackGroupRow.svelte   # groupe de prises repliable sur une ligne : un morceau dans une
│       │                          #   session, une session dans un morceau (onglets, tête de liste
│       │                          #   et ligne d'ajout : `.page-tabs`, `.list-head`, `.list-add-row`)
│       ├── SessionCover.svelte    # visuel d'une session : feuillet d'éphéméride, papier clair, bandeau à la couleur du type
│       ├── RecordingComments.svelte # commentaires d'une prise chargés à la demande (hors lecteur)
│       ├── NotificationsMenu.svelte # cloche + menu des notifications (barre du haut)
│       ├── AttendanceButtons.svelte # Présent / Peut-être / Absent : cloche, tableau de bord, agenda
│       ├── EventAttendance.svelte # présences d'un événement dans le panneau du jour (/agenda)
│       ├── EventProgram.svelte    # programme de travail d'un événement, en lecture (agenda, session)
│       ├── EventProgramField.svelte # programme de travail en saisie : ajout, ordre, retrait
│       ├── GroupSwitcher.svelte   # groupe actif (logo, nom), changement de groupe, entrée « Mon espace perso »
│       ├── AddMenu.svelte         # « + Ajouter » : enregistrer, envoyer, date, publier
│       ├── AgendaHeader.svelte    # en-tête de l'agenda : Liste (/sessions) ou Calendrier (/agenda), « Nouvelle date »
│       ├── CalendarViewSwitch.svelte # Mois / Semaine / Jour du calendrier (src/lib/calendar-period.ts)
│       ├── MonthPicker.svelte    # titre de la période du calendrier, qui ouvre le choix d'un mois
│       ├── TimeGrid.svelte        # grille horaire d'une semaine ou d'un jour (/agenda)
│       ├── NewDateForm.svelte     # « Nouvelle date » : le seul formulaire de création, en fenêtre ou
│       │                          #   dans le panneau du jour (brouillon : src/lib/date-draft.ts)
│       ├── TimeInput.svelte       # une heure qui se tape (« 1930 » → « 19:30 »), jamais `type="time"`
│       ├── DateFields.svelte      # ses champs, partagés avec « Modifier » dans le calendrier
│       ├── PlaylistQueue.svelte   # mode édition d'une playlist : ordre (glisser), retrait
│       ├── PlaylistTrackRow.svelte # une piste de playlist, en lecture
│       ├── SongListRow.svelte     # un morceau du référentiel, en lecture (/songs)
│       ├── SessionListRow.svelte  # une session passée en une ligne (/sessions) : feuillet,
│       │                          #   titre, lieu, morceaux joués, prises et durée
│       ├── TrackRow.svelte        # socle de toute piste (prise, piste de playlist, morceau) :
│       │                          #   grille, repli, survol, état « en cours », tiroir
│       ├── TrackLead.svelte       # colonne de tête d'une piste : numéro, ▶ au survol, égaliseur
│       ├── SetlistSongs.svelte    # programme en cours d'écriture (setlist, programme de travail) :
│       │                          #   ordre (glisser + ↑↓), retrait
│       ├── SetlistProgram.svelte  # programme d'une setlist, en lecture : durées et cumul
│       ├── SetlistSleeve.svelte   # bandeau d'une setlist : la scène
│       ├── SetlistPoster.svelte   # affiche d'une setlist (bibliothèque)
│       ├── ConcertScene.svelte    # décor commun au bandeau et à l'affiche
│       ├── AddToPlaylistButton.svelte # ajout d'une prise à une playlist (sélecteur + création)
│       ├── AddToSetlistButton.svelte  # ajout d'un morceau à une setlist (listes et vue morceau)
│       ├── MediaPlayer.svelte     # lecteur d'un enregistrement perso (audio et/ou vidéo ; barre du bas via `shared`, sinon son propre <audio>)
│       ├── PublishDialog.svelte   # publier dans le groupe actif : enregistrement perso, vidéo, suggestion
│       ├── ClassifyDialog.svelte  # classer un enregistrement perso en prise (session + morceau)
│       ├── AudioEnhanceDialog.svelte # améliorer le son d'une prise : mesure, chaîne, écoute comparée
│       ├── EnhanceExpertPanel.svelte # mode expert de l'amélioration : un curseur par valeur, par étage
│       ├── EnhanceSpectrumChart.svelte # graphique du timbre : spectre, bruit de fond, correction
│       ├── EnhanceDynamicsChart.svelte # graphique de la compression : courbe, temps à chaque niveau
│       ├── JourneySteps.svelte    # fil d'étapes d'un parcours (/record, /decoupe) : repère, non cliquable
│       ├── AccessPage.svelte      # habillage des pages d'accès : connexion, mot de passe oublié, nouveau
│       ├── EmailSettings.svelte   # adresse e-mail du compte (profil) : ajout, attente, retrait
│       ├── AdminModeBanner.svelte # bandeau du mode admin en cours : temps restant, « Quitter »
│       ├── MusicJobBanner.svelte  # bandeau d'une analyse de découpe laissée en route, sur toutes les pages
│       ├── PendingImports.svelte  # fichiers encore en transit : reprendre ou refaire une découpe
│       ├── UploadBatch.svelte     # envoi par lots (/upload) et prises en série (/record) :
│       │                          #   un fichier par ligne, son morceau, son état
│       ├── TakeTempoDialog.svelte # tempo mesuré d'une prise, écart avec la fiche, tempo du morceau à définir
│       │                          #   (règles et libellés : src/lib/tempo.ts ; mesure : scripts/music/tempo.py)
│       ├── TakeChords.svelte      # accords entendus dans une prise : bande qui suit la lecture
│       │                          #   (src/lib/chords.ts ; analyse : scripts/music/chords.py)
│       ├── AnalysisTable.svelte   # où en sont les prises, à cocher pour lancer ce qui manque (/admin/analyses, /group/analyses)
│       ├── AnalysisQueue.svelte   # lancements en cours, prévus et finis (les deux mêmes pages)
│       ├── AnalysisLaunch.svelte  # leur fenêtre « Analyser » : quoi, quelles prises, quand, priorité
│       ├── TakeStems.svelte       # pistes séparées d'une prise : demander, régler, couper, télécharger
│       ├── TakeGrid.svelte        # grille d'une prise : demander l'analyse, lire, corriger, enregistrer
│       ├── GridReference.svelte   # la grille d'une prise face à la référence du morceau : valider, comparer
│       ├── SheetStart.svelte      # départ d'une feuille : paroles collées, mesures et accords des prises (placement :
│       │                          #   src/lib/lyric-placement.ts)
│       ├── SheetReference.svelte  # la feuille face à la référence : écarts, reprise (calcul : src/lib/sheet-reference.ts ;
│       │                          #   enregistrement, commun avec « Jouer » : src/lib/sheet-edit.ts)
│       ├── SongReferenceGrid.svelte # la grille de référence d'un morceau, en lecture (onglet « Feuille »)
│       ├── SongTakesGrid.svelte   # « Ce qu'on joue » : grille commune aux prises, endroits qui diffèrent, validation
│       ├── PlayedSheet.svelte     # une feuille en mesures qui avance avec la musique (« Jouer », page d'une prise)
│       ├── TakeSheet.svelte       # la feuille sur la page d'une prise : suit la lecture, sinon se lit telle quelle
│       ├── SongPlay.svelte        # écran « Jouer » : la feuille en pleine fenêtre, avec une prise ou au tempo
│       │                          #   (réglages de lecture : src/lib/sheet-prefs.ts ; défilement : src/lib/sheet-scroll.svelte.ts)
│       ├── AbcScore.svelte        # une mini-partition gravée, en lecture (moteur chargé à la demande)
│       ├── SheetChoicePanel.svelte # « Jouer », en correction : les versions d'un endroit, à écouter et à choisir
│       ├── ChordDiagram.svelte    # schéma d'un accord, guitare ou clavier
│       ├── SheetVersions.svelte   # versions précédentes d'une feuille de répétition : liste, à relire
│       ├── GuitarShapes.svelte    # atelier d'une feuille : ses accords et leur position à la guitare
│       ├── ChordEditor.svelte     # corriger un accord d'une feuille : nom, position, pour lui seul ou pour tous
│       │                          #   (« Jouer » et atelier ; réécriture : src/lib/chord-correction.ts, décalage des
│       │                          #   paroles : src/lib/line-shift.ts)
│       ├── GuitarNeck.svelte      # un manche à toucher, note à note (nom des notes : src/lib/chord-names.ts)
│       ├── RecordingGrid.svelte   # la grille affichée : mesures par quatre, sections, mesure en cours (prise, référence, feuille)
│       ├── GridStructure.svelte   # frise du morceau, une bande par section, proposée ou validée
│       ├── GridSections.svelte    # sections à valider : écouter, nommer, déplacer, confirmer avec les semblables
│       ├── GridBarEditor.svelte   # une mesure en retouche : accords, premier temps, barre, section
│       ├── DeletionRequestDialog.svelte # demander la suppression d'une prise : destinataires, motif
│       ├── ShareLinkDialog.svelte # liens d'écoute publics d'un enregistrement : créer, révoquer
│       ├── ShareMenu.svelte       # bouton « Partager » d'une prise : lien pour le groupe, lien public
│       ├── PostReactions.svelte   # pouces 👍/👎 d'une publication (fil et page de la publication)
│       ├── FeedItem.svelte        # une carte du fil d'actualité, selon le type d'élément
│       ├── SongSelect.svelte      # sélecteur de morceau + création sur place (« À nommer — … »)
│       ├── SessionEditor.svelte   # édition des métadonnées de session
│       ├── LocationInput.svelte   # lieu d'une session ou d'un événement : lieu du groupe ou adresse
│       ├── AddressField.svelte    # adresse d'un lieu du groupe (Base Adresse Nationale), dans /group
│       ├── GroupIdentity.svelte   # nom, logo, photo, visuel et réseaux du groupe, en lecture puis en saisie (/group)
│       ├── GroupInvitations.svelte # inviter par e-mail, invitations en attente (/group, /admin/groups/[id])
│       ├── GroupPlaces.svelte     # section « Lieux » de /group : liste, gestion par l'admin du groupe
│       ├── SuggestInput.svelte    # champ libre avec suggestions (combobox ARIA), générique
│       ├── BannerPhotoAdd.svelte   # ajouter une photo de bandeau depuis l'en-tête (session ou setlist sans photo)
│       ├── BannerPhotoField.svelte # photo de bandeau en édition (session, setlist) : remplacer, retirer, voile
│       ├── SongChartPrototype.svelte # feuille de répétition : lecture, et atelier de blocs
│       │                          #   ChordPro / ABC en édition
│       ├── YearReview.svelte      # bilan de l'année, en pleine fenêtre : ses scènes, ses extraits, leur avancée
│       ├── ReviewDisc.svelte      # son vinyle, un sillon par prise
│       ├── ReviewDigits.svelte    # l'année en grands chiffres, remplis des photos
│       ├── ReviewShare.svelte     # partager le bilan : image ou vidéo, format, menu de l'appareil
│       ├── Metronome.svelte       # clic au tempo du morceau et son témoin (feuille de
│       │                          #   répétition) ; moteur : src/lib/metronome.svelte.ts
│       └── SheetText.svelte       # feuille de répétition en lecture seule (playlist, feuille sans mesures d'une prise)
├── routes/
│   ├── mode-admin/+page.svelte    # activation du mode admin
│   ├── mot-de-passe-oublie/+page.svelte # demande d'un lien, sans compte
│   ├── reinitialiser/[token]/+page.svelte # nouveau mot de passe, par le lien reçu
│   ├── invitation/[token]/+page.svelte # rejoindre un groupe par le lien reçu
│   ├── verifier-email/[token]/+page.svelte # confirmation d'une adresse e-mail
│   ├── bilan/[annee]/+page.svelte # bilan de l'année du membre connecté
│   ├── nouveautes/+page.svelte    # journal des nouveautés (CHANGELOG.md lu au build)
│   ├── +layout.svelte     # layout global + vérif auth
│   ├── +page.svelte       # tableau de bord
│   ├── sessions/[id]/+page.svelte
│   ├── songs/+page.svelte         # liste + gestion référentiel (tout membre du groupe)
│   ├── songs/[id]/+page.svelte
│   ├── songs/[id]/jouer/+page.svelte # la feuille en pleine fenêtre, avec une prise ou sans
│   ├── songs/[id]/partition/+page.svelte # atelier de la feuille de répétition (elle se lit sur songs/[id])
│   ├── recording/[id]/+page.svelte
│   ├── playlists/[id]/+page.svelte
│   ├── setlists/+page.svelte
│   ├── setlists/[id]/+page.svelte
│   ├── upload/+page.svelte
│   ├── decoupe/[id]/+page.svelte  # découpe d'un import sur les blancs (groupe ou espace perso)
│   ├── record/+page.svelte        # enregistrement en direct, classé après coup
│   ├── perso/+page.svelte         # espace personnel (hors groupe)
│   ├── perso/[id]/+page.svelte    # un enregistrement perso
│   ├── posts/[id]/+page.svelte    # une publication + ses commentaires
│   ├── members/[id]/+page.svelte  # un membre du groupe actif : fiche et activité
│   ├── fil/+page.svelte           # fil d'actualité du groupe actif
│   ├── ecoute/[token]/            # écoute publique sans compte (page + fichier audio)
│   └── api/               # voir src/routes/api/CLAUDE.md
data/audio/                # fichiers mp3 (volume Docker)
schema.sql                 # schéma SQL — source de vérité
migrations/                # 001_init.sql, 002_...sql, ...
```

## TypeScript
- Strict partout, pas de `any`
- Les types des entités DB sont définis dans `src/lib/types.ts`
- Exemple de type attendu :
```typescript
type Recording = {
  id: number
  session_id: number
  song_id: number
  take: number
  file_path: string
  duration_s: number | null
  status: string | null // qualité libre : 'À revoir' | 'Moyen' | 'Bon' | 'Référence' | texte court ; NULL = pas évaluée
  file_hash: string | null
  notes: string | null
  uploaded_by: string
  created_at: Date
}
```

## Confirmations d'action

Les confirmations client utilisent `ConfirmDialog.svelte`, jamais `window.confirm()` dans une
nouvelle vue. Le composant affiche une modale cohérente et associe explicitement le traitement
visuel à l'impact de l'action.

| Niveau | Cas d'emploi | Bouton de validation |
|---|---|---|
| `info` | action sans perte, mais qui mérite une seconde intention | secondaire |
| `warning` | abandon d'un brouillon ou conséquence réversible | principal |
| `danger` | suppression ou perte définitive de contenu | danger, libellé explicite |

Une action `danger` doit nommer ce qui sera perdu et ses conséquences (par exemple les
commentaires supprimés en cascade). Elle conserve en plus les contrôles d'autorisation côté API :
la confirmation est une protection d'interface, jamais une règle de sécurité.

Sur un formulaire `use:enhance`, un `onsubmit` qui appelle `preventDefault()` **n'arrête
rien** : le gestionnaire de SvelteKit envoie quand même. La confirmation passe par
`createSubmitConfirm` (`src/lib/confirm-submit.svelte.ts`), appelé en tête de la fonction
`enhance` : il annule l'envoi par `cancel()`, pose la question, et relance le formulaire
sur « oui ». `option` y ajoute une case à cocher, dont la valeur part avec le formulaire.

## Base de données
- SQL brut via `postgres.js` — pas de Prisma, pas de Drizzle
- Toutes les requêtes passent par `src/lib/server/db.ts`
- `postgres.js` : `ssl: false` en dev Docker, `ssl: 'require'` si base externe
- Toute modification du schéma = nouveau fichier numéroté dans `migrations/`

## Auth
- Cookie signé `band_session` vérifié dans `hooks.server.ts`, écrit seulement par `setSessionCookie`
  (`src/lib/server/session.ts`). Il porte une empreinte du mot de passe enregistré : changer ou
  réinitialiser un mot de passe annule toutes les sessions du compte, sans table. Il expire au
  bout de 30 jours, côté serveur aussi
- Essais de mot de passe limités par `AttemptLimiter` (`src/lib/server/attempt-limiter.ts`), en mémoire :
  10 par adresse et pseudo, 50 par adresse, sur 15 minutes. L'adresse vient de `ADDRESS_HEADER`
  (`docker-compose.yml`), que pose Caddy
- Rôle d'admin global effectif seulement en mode admin (cookie `band_admin`, 30 minutes, lié à la
  session et à la clé des codes) : `src/lib/server/admin-mode.ts`, voir « Mode admin » dans docs/features.md
- En-têtes de sécurité dans `hooks.server.ts` ; ce que le navigateur peut charger d'un autre site
  se déclare dans `csp` (`svelte.config.js`), sinon il est bloqué
- Mot de passe individuel stocké en hash `scrypt` dans `users.password_hash`
- Un nouveau mot de passe se contrôle par `newPasswordError` (`src/lib/password.ts`, 12 caractères) et
  s'écrit par `setPassword` (`src/lib/server/password.ts`), qui annule aussi les liens envoyés par e-mail
  et prévient l'adresse du compte
- `users.email` ne porte qu'une adresse vérifiée ; elle n'est rendue qu'à son propriétaire. Voir « Adresse
  e-mail du compte » dans docs/features.md
- Si absent ou invalide → redirect `/login`
- L'utilisateur connecté fournit `author` / `uploaded_by`
- Le groupe actif est persisté dans le cookie `band_group`
- `AUTH_SECRET` dans `.env` uniquement

## Fichiers audio
- Stockés dans `/data/audio/{recording_id}.mp3`
- Un enregistrement recadré à l'envoi garde ce qu'il écarte à côté : `{id}.head`, `{id}.tail`
  (et sous `perso/`), jamais servis. Voir « Rétablir un enregistrement recadré » dans docs/features.md
- Une prise au son amélioré garde son original à côté : `/data/audio/{id}.original.mp3`,
  jamais servi par `/audio/` (seulement par `/api/recordings/[id]/enhance/audio`). Effacer
  les fichiers d'une prise passe par `removeRecordingFiles`
- Enregistrements perso dans `/data/audio/perso/{id}.mp3`, servis par `/audio/perso/`
- Un lien d'écoute public sert le même fichier par `/ecoute/[token]/audio`, toujours par
  Node : le jeton y remplace la session, et se revérifie à chaque requête
- Convertis en mp3 192 kbps (débit constant) à l'upload via ffmpeg — 128 kbps pour les
  fichiers antérieurs au passage à 192k
- Servis par Node (`src/routes/audio/[id]/+server.ts`), en développement comme en production :
  la route vérifie la session et l'appartenance de la prise au groupe actif avant d'ouvrir le
  fichier. Caddy proxyfie `/audio/*` vers l'application et ne sert jamais `AUDIO_DIR` lui-même —
  la protection ne doit pas dépendre de la configuration du proxy
- `BODY_SIZE_LIMIT` configuré dans `docker-compose.yml` (200M), aligné sur `MAX_UPLOAD_SIZE`
  de `src/lib/server/upload-stream.ts` — les deux doivent bouger ensemble
- Ne jamais les charger entièrement en mémoire Node
- Un fichier déposé mais pas encore validé (import à découper) reste **hors** `AUDIO_DIR` :
  ce dossier est celui des prises validées, dont l'accès s'autorise par l'id de la prise. Il
  vit dans le répertoire temporaire du conteneur. Voir `src/lib/server/imports.ts`
- Un import tient en deux fichiers : l'**original** intact, dans lequel les prises sont
  taillées, et un **proxy** léger qui porte l'analyse et la préécoute. On travaille sur le
  proxy, on rend depuis l'original — jamais l'inverse
- Les doublons sont détectés par `recordings.file_hash` avant conversion

## Styles partagés

Pas de framework CSS : les tokens et les classes communes vivent dans `src/app.css`. Une page
n'écrit dans son `<style>` que ce qui lui est propre.

- **Couleurs, tailles, rayons, ombres** : toujours un token (`var(--color-…)`, `--text-…`,
  `--radius-…`, `--shadow-popover` / `--shadow-modal`), jamais une valeur en dur. Un besoin
  nouveau (une teinte d'avertissement, un rouge de danger) devient un token, pas un hexadécimal
- **Teinte d'un visuel sans image** (disque, tuile, cassette, halo) : une des dix classes `.tint-n` de
  `src/app.css`, attribuée par `tintClass(id)` (`src/lib/songs.ts`), jamais un `hsl()` calculé
- **Contraste** : 4,5:1 au moins pour tout texte. L'orange vif (`--color-accent`) n'est pas une couleur
  de texte : en texte, `--color-accent-dark` ; plein sous du texte blanc, `--color-accent-strong`.
  L'encre (`--color-ink`) est une couleur de texte : un aplat sombre (bouton principal, filtre ou
  choix actif) prend `--color-primary`, le prune des bandeaux. Sur
  fond encre ou navigation (`--color-nav` : barres, onglets, mini-lecteur), le texte secondaire prend
  `--color-on-ink`, pas `--color-mid`
- **Cibles tactiles** : 34 px de haut au moins sous 640 px. Un bouton qui ne peut pas grandir sans
  écarter le texte (`.btn-link`, actions d'un commentaire) garde sa taille et déborde par un `::after`
- **Cartes et encarts** : `--radius-card`, bordure `--color-border-light`
- **Tailles de police** : sept paliers, `--text-2xs` (11 px) à `--text-xl` (24 px), avec
  leur rôle en tête de `src/app.css`. Pas de taille entre deux paliers : la nuance passe
  par la couleur et la graisse. Une taille en dur ne règle qu'un glyphe (×, ▶, initiale
  d'avatar), jamais du texte
- **Colonne de page** : `<main class="page">` (720 px), `page-narrow` (640 px, formulaire ou
  liste simple) ou `page-wide` (900 px, bandeau « Pochette », bibliothèque, tableau, agenda). Marges et repli
  mobile sont portés par la classe — ne pas redéfinir `main` dans la page
- **En-tête de page** : `.page-header` (titre à gauche, action principale à droite, passe
  sous le titre faute de place sans s'étirer), `.page-actions` s'il y a plusieurs boutons.
  Ne pas le redéfinir dans la page
- **Boutons** : `.btn` + une variante (`btn-primary`, `btn-secondary`, `btn-ghost`,
  `btn-danger`, `btn-record` pour lancer une captation, rien d'autre) + une taille (`btn-sm`, `btn-lg`, `btn-icon`). Une action dans une phrase
  est un `.btn-link` (orange), `.btn-link-muted` quand elle renonce (« Retirer »).
  Pas de `.btn-delete` / `.remove-btn` local
- **Liens** : un lien sans classe prend l'orange lisible (`--color-accent-dark`), règle de
  base sans poids (`:where(a)`) que toute classe surcharge ; dans un `.message-*`, la couleur
  du message, en gras. « Voir la suite » (toutes les sessions, le programme, le lecteur) est
  un `.link-more` suivi de `<Icon name="chevron-right" />`, souligné au survol. **Jamais de
  flèche tapée** (→, ←) : elle ne s'aligne pas sur le texte. Précédent / suivant, mois de
  l'agenda : `chevron-left` / `chevron-right`
- **Liste vide** : si elle appelle un geste (session sans prise, setlist vide, encart du
  tableau de bord), `EmptyState.svelte` — icône, titre, une phrase qui dit à quoi sert la
  liste, et l'action sur place (`block`, `row` ou `compact`). Un vide qui n'appelle rien
  (« Aucun membre ») reste une ligne `.empty`. Un **chargement** n'est pas un vide :
  `.loading` avec `.spinner`, et `role="status"`
- **Créer** (nouvelle date, publier, ajouter une prise…) : `<Icon name="plus" />` suivi
  du verbe, jamais un « + » tapé — un glyphe ne s'aligne pas sur les icônes voisines.
  L'action principale d'une page est un `btn-primary` de taille normale (`btn-sm` reste aux
  commandes d'une ligne ou d'un tiroir), une seule par écran. Le bouton qui referme le
  formulaire de création (« Annuler ») redevient `btn-secondary`. L'orange plein est
  réservé à « + Ajouter » de la navigation (`--color-accent-strong`, dont le texte blanc se
  lit) et à la lecture (▶)
- **Bandeau « Pochette »** : l'en-tête de la page d'un objet musical (session, morceau,
  playlist, setlist, groupe, membre). Toujours `SleeveBanner.svelte`, avec les tokens `--sleeve-*` ; un objet n'apporte
  que son illustration, dont les couleurs propres restent dans son dessin. La taille du titre
  dépend de son mot le plus long (`src/lib/display-title.ts`) : un titre ne se coupe pas dans un mot
- **Rubriques d'une page** : `PageTabs.svelte`, jamais une rangée de boutons écrite à la main. Une
  ancre ouvre son onglet (`tabFromHash`, `src/lib/page-tabs.ts`). Quand chaque rubrique a son adresse (vues du fil), des
  liens `aria-current="page"` dans un `<nav class="page-tabs">`, même dessin
- **Bibliothèque** : une page qui rassemble des objets se dessine par `.library.grid` /
  `.library.list` et `LibraryCard.svelte`, avec le même visuel que sur la page de l'objet
  On y crée par une carte vide en pointillés, en tête (`LibraryAddCard.svelte`), sans bouton dans
  l'en-tête ; bibliothèque vide, l'action est dans l'`EmptyState`. Là où l'on cherche et filtre
  (`/songs`), la case s'efface des résultats, et l'action se propose quand rien ne correspond. Le fil
  (`/fil`) fait de même en ligne, par `.list-add-row`
- **Cases et boutons ronds** : prune, règle globale de `src/app.css` ; pas d'`accent-color` local.
  L'orange reste aux curseurs
- **Mouvement** : durées et courbe par `--motion-fast`, `--motion-base`, `--motion-sheet`,
  `--motion-ease`, jamais en dur. Un changement de page ou de vue passe par `runTransition` ou
  `fadeChange` (`src/lib/view-transition.ts`), une surface par `reveal` (`src/lib/motion.ts`), un contenu
  déplié par la classe `.reveal`, un défilement animé par `scrollBehavior()`. Tous s'effacent quand
  l'utilisateur a demandé moins de mouvement. Voir « Transitions » dans docs/features.md
- **Focus clavier** : l'anneau orange est global (`:focus-visible`). Un composant ne le
  retire que pour en dessiner un équivalent
- **Menu déroulant** : `Menu.svelte`, jamais un panneau et ses écouteurs (clic à côté,
  Échap) réécrits à la main. Ses entrées portent `.menu-item`
- **Type de session** : ses couleurs viennent de `.session-type-{type}`, qui expose
  `--type-bg`, `--type-text`, `--type-from`, `--type-to`, `--type-on` (le texte sur l'aplat, jamais
  un blanc en dur : l'or du concert porte du sombre) ; la liste et les libellés de
  `SESSION_TYPES` et `sessionTypeLabel` (`src/lib/types.ts`)

## Tableaux et mobile

Un tableau sert à **comparer des valeurs alignées** d'une ligne à l'autre. Une liste dont
chaque ligne porte surtout des contrôles n'en est pas un : elle se construit en flex, et se
replie seule. C'est le cas des prises (`RecordingRow.svelte`) — ne pas les remettre en
tableau. Toute ligne de ce genre — prise, piste de playlist, morceau du référentiel — se
bâtit sur `TrackRow.svelte`, qui porte seul la grille, le repli sur ligne étroite, le
survol et l'état « en cours » : une liste n'y met que son contenu, pour que deux listes
ne divergent pas. Les règles ci-dessous valent pour les vrais tableaux : `/songs` (mode édition ;
sa vue de lecture est une liste, `SongListRow.svelte`), `/admin/users`,
`/admin/groups`, `/playlists`.

Attention à la largeur réellement disponible : la colonne de contenu vaut la fenêtre **moins
les 188 px de la sidebar** à partir de 1024 px, moins les 76 px du rail entre 641 et 1023 px.
Un tableau confortable à 640 px de bascule ne l'est pas forcément à 1024 px de fenêtre.

- Tout tableau porte `class="data-table"` (styles dans `src/app.css`) — ne jamais redéfinir
  `table` / `th` / `td` dans le `<style>` d'une page
- Sous 640 px, `app.css` transforme **tout** `.data-table` en pile de cartes : `thead`
  masqué, chaque ligne devient une carte en flex. Une page n'ajoute que ce qui lui est
  propre : l'ordre des cellules (`order`), celles qui prennent toute la largeur
- Une cellule dont l'en-tête manquerait à la lecture porte `data-label="…"` : le libellé
  est repris devant son contenu une fois l'en-tête masqué
- Chaque tableau vit dans un `<div class="table-scroll">` : plus large que sa colonne, il
  défile sur lui-même au lieu d'élargir la page (mode édition des prises, fenêtre étroite)

## Données
- Les noms de tables ne sont pas les mots de l'écran : `recordings` = les **prises**,
  `personal_recordings` = les **enregistrements** perso — voir « Vocabulaire » dans docs/features.md
- `recordings` est le nœud central — il appartient à une session ET à un morceau
- Vue session = requête sur `recordings` groupée par `song_id`
- Vue morceau = requête sur `recordings` filtrée par `song_id`, toutes sessions
- Une playlist pointe vers des `recordings` spécifiques (pas des morceaux)
- Une setlist, elle, pointe vers des `songs` : c'est un programme à jouer, pas des prises
  à réécouter. Son temps total n'est pas stocké, il se somme depuis
  `songs.reference_duration_s` — voir « Setlists » dans docs/features.md
- Un commentaire porte sur une prise, une setlist **ou** une publication (contrainte `comments_target`) :
  c'est sa cible qui dit à quel groupe il appartient, et donc qui a le droit de le lire
- Le `take` est toujours calculé automatiquement — jamais saisi manuellement
- Les entités métier visibles sont filtrées par `current_group_id`, sauf les indisponibilités personnelles qui sont filtrées par appartenance utilisateur au groupe actif, comme les jours où un autre groupe prend un membre (`listBusyDays`)
- L'espace perso (`personal_recordings`) est filtré par propriétaire, jamais par groupe. Il
  n'entre dans un groupe que par une publication (`posts`), qui le **désigne** sans le copier
