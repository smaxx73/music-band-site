# Changelog

BandStash adapte [SemVer](https://semver.org/lang/fr/) à une application. Le niveau de
version dépend de l’impact sur les usages, les données et le déploiement.

- **MAJEUR** — rupture fonctionnelle ou technique incompatible avec les usages ou
  l’installation existante, par exemple la suppression d’une fonctionnalité, une perte
  de données ou un changement d’infrastructure obligatoire. Une étape qui change ce qu’est
  l’application peut aussi l’ouvrir, même compatible : l’analyse musicale des prises (4.0.0).
- **MINEUR** — nouvelle fonctionnalité ou évolution compatible, y compris une migration
  qui reprend intégralement les données. Supprimer une table ou une colonne après
  transfert et vérification de son contenu reste une évolution mineure si les usages
  et le déploiement restent compatibles.
- **CORRECTIF** — correction qui rétablit le comportement attendu.

Chaque version indique les migrations à appliquer lors de la mise à jour (voir `deploy.md`).

## [4.6.3] — 2027-01-01

Pas de migration. Reconstruire l'image de l'application.

- **Le logo n'est plus écrasé dans la vidéo du bilan** — il l'était sur certains téléphones.

## [4.6.2] — 2027-01-01

Pas de migration. Reconstruire l'image de l'application.

- **Le bilan de l'année dans l'activité récente de l'accueil** — il n'était annoncé que dans le fil complet.

## [4.6.1] — 2027-01-01

Pas de migration. Reconstruire l'image de l'application.

- **La vidéo du bilan, sur tous les téléphones** — quand le navigateur ne sait pas la fabriquer, comme Firefox sur Android, BandStash s'en charge. Il faut alors envoyer une vingtaine de Mo : mieux vaut être en Wi-Fi. Rien n'est gardé sur le serveur.

## [4.6.0] — 2027-01-01

Pas de migration. Reconstruire l'image de l'application.

- **Ton année 2026 en musique** — tes dates, tes groupes, ton morceau de l'année, tes concerts et vos photos, en quelques scènes animées avec un extrait de chaque groupe. À regarder depuis le fil ou « Mon bilan 2026 », et à partager en image ou en courte vidéo, sans son ni nom de membre, et sans photo à moins de le choisir.

## [4.5.3] — 2026-12-31

Pas de migration. Reconstruire l'image de l'application.

- **Analyses des prises : d'office ou à la demande** — l'administration sépare les analyses faites d'elles-mêmes sur chaque prise de celles qui attendent qu'on les demande.

## [4.5.2] — 2026-12-31

Pas de migration. Reconstruire l'image de l'application.

- **Analyses des prises : ce qui est à refaire se voit** — une analyse faite avec un calcul amélioré depuis ne se confond plus avec une prise jamais analysée :
  « 0 sur 161 · 9 à refaire ».

## [4.5.1] — 2026-12-31

Appliquer `migrations/082_missing_stems.sql`, puis reconstruire l'image de l'application.

- **Pistes séparées : seulement les instruments qui jouent** — sans batteur ou sans bassiste, « Pistes » ne propose plus de batterie ni de basse vides, et le dit.
  Rien n'est perdu à l'écoute, et les prises déjà séparées en profitent sans être refaites.

## [4.5.0] — 2026-12-31

Appliquer `migrations/081_analysis_batches.sql`, puis reconstruire l'image de l'application.

- **Les analyses, prise par prise, depuis l'administration** — les administrateurs de BandStash voient ce qui est analysé et ce qui manque, par groupe, par morceau
  et par prise, ainsi que ce qui tourne. Ils lancent une ou plusieurs analyses tout de suite, la nuit ou à une date choisie, avec une priorité. Ce que
  vous demandez passe toujours avant, et vos corrections ne changent pas.
- **Les analyses de votre groupe** — si vous êtes admin de votre groupe, « Gestion » ouvre une page « Analyses des prises » : morceau par morceau, ce qui est analysé,
  ce qui a ses pistes séparées, et de quoi lancer ce qui manque, tout de suite ou dans la nuit.

## [4.4.0] — 2026-12-31

Appliquer `migrations/080_analysis_sweeps.sql`, puis reconstruire l'image de l'application.

- **Relire toutes les prises depuis l'administration** — « Analyses des prises » permet aux administrateurs de BandStash de refaire les accords, le tempo
  ou la complétude de toutes les prises, de suivre l'avancement et de le mettre en pause. Vos feuilles et vos choix n'y changent pas.

## [4.3.0] — 2026-12-31

Appliquer `migrations/078_score_revisions.sql` et `migrations/079_song_text.sql`, dans cet ordre, puis reconstruire l'image de l'application.
Pour relire les accords des prises déjà analysées : `docker compose exec -T app node scripts/music/chords.mjs --all`.

- **Choisissez vos accords dans la feuille** — quand vous ne jouez pas toujours pareil, « Corriger » vous dit à combien d'endroits. Touchez un accord
  marqué « ? » : vous voyez quelles prises jouent chaque version, vous touchez leur numéro pour les écouter, et vous choisissez. La feuille change pour tout le groupe, et
  l'accord est décidé. Il n'y a plus à passer par l'analyse de chaque prise.
- **Un seul écran pour jouer** — « Jouer la feuille », dans le bandeau du morceau, remplace le pupitre. Choisissez à côté du titre : avec une prise,
  ou sans. Sans prise, une feuille écrite en mesures avance au tempo du morceau, avec un clic qui peut compter une mesure avant de
  partir, et chaque section peut tourner en boucle. Les autres défilent comme avant. Colonnes, grand texte et thème sombre sont
  sous « Affichage », le plein écran d'un seul toucher en haut à droite, et les pédales tournent toujours les pages. L'écran s'ouvre sans
  prise, puis chaque appareil retient votre choix.
- **La feuille en grille** — « Afficher : Grille » montre une feuille écrite en mesures quatre mesures par ligne, avec la structure du morceau
  en couleurs. Dans « Jouer », la mesure en cours s'allume, et toucher une mesure la joue. C'est la même feuille : un accord corrigé change partout.
- **La feuille face aux accords décidés** — une fois les accords du morceau décidés, l'onglet « Feuille » dit à combien d'endroits la
  feuille s'en écarte, et lesquels. « Reprendre » les y met, un par un ou tous, sans toucher aux paroles.
- **Travailler chez soi sur une prise** — les paroles et les accords défilent avec l'enregistrement, au temps où le groupe les a
  joués. Touchez une ligne pour y aller, ralentissez jusqu'à moitié, faites tourner une section, et affichez les schémas de guitare
  ou de clavier, celui de l'accord en cours et les suivants. Il faut que la feuille de répétition soit écrite en mesures. On y va par
  « Jouer la feuille », dans le bandeau du morceau, puis en choisissant la prise à côté du titre.
- **La feuille suit la prise que vous écoutez** — sur la page d'une prise, « Feuille » allume la ligne et l'accord en cours. Touchez une ligne pour
  y aller, et « Corriger » pour reprendre un accord ou des paroles en pleine fenêtre, au même endroit, sans couper le son. Si la prise n'a pas encore été
  analysée, « Caler cette prise » s'en charge. Et si la feuille n'est pas écrite en mesures, un lien permet de l'y mettre.
- **Des noms plus clairs** — la feuille, c'est ce que vous jouez ; « Grille » n'est plus qu'une façon de la lire, sans les paroles. Sur une prise,
  « Grille et accords » devient « Analyse de la prise » : ce que BandStash y a entendu. Sur un morceau, la « grille de référence » devient les
  « Accords décidés », que l'on choisit ensemble dans « Décider d'après les prises ». « Garder cette analyse » remplace « Garder pour le groupe » :
  l'analyse d'une prise ne change pas la feuille. Rien n'a disparu.
- **Page d'un morceau plus simple** — trois onglets au lieu de cinq : Prises, Feuille, Infos. « Feuille » montre directement la feuille
  de répétition. « Corriger » y change un accord ou décale des paroles en écoutant une prise, « Modifier le texte » ouvre l'atelier. « Décider d'après les prises » et les partitions PDF sont juste dessous. Pour jouer, tout est dans le bandeau.
- **Paroles et accords à un seul endroit** — ils s'écrivent dans la feuille de répétition, que vous retrouvez aussi sur la page d'une
  prise et dans une playlist. Les paroles saisies dans la fiche d'un morceau sont devenues sa feuille. S'il en avait déjà une, elle n'a pas
  changé, et l'ancien texte se relit dans « Versions précédentes ». La fiche garde des notes de jeu : son du clavier, qui joue quoi.
- **Une feuille à partir de vos prises** — collez les paroles, ou partez de la feuille que vous avez déjà : BandStash les pose sur les
  mesures et les accords entendus dans vos prises. Leur place est une estimation : relisez-la en écoutant une prise.
  Dans « Jouer », « Corriger », décalez une ligne d'une mesure, seule ou avec la suite, et entendez aussitôt si elle tombe juste. Une même feuille suit toutes les prises, à leur tempo et dans leur ton.
- **Schémas de guitare** — chaque accord a d'office sa position classique. Pour une autre, touchez l'accord dans l'atelier de la
  feuille : choisissez un barré, ou dessinez votre position sur le manche, et écoutez-la avant de la garder.
- **Corriger un accord sans quitter la prise** — dans « Jouer », « Corriger » puis touchez l'accord : réécoutez la prise à cet
  endroit, changez son nom, ou dessinez-le note à note et BandStash vous dit quel accord c'est. Il en manque un ? Ajoutez-le sur son temps
  et sur sa syllabe. Il tombe sur le mauvais mot ? Déplacez-le. Il y en a un de trop ? Retirez-le. Une correction vaut pour lui seul ou
  pour tous les mêmes du morceau, à votre choix. Elle va dans la feuille du groupe, et « Défaire » la reprend.
- **Une feuille de répétition ratée se rattrape** — chaque enregistrement garde la version d'avant : relisez-la et rétablissez-la
  depuis « Versions précédentes ». Si quelqu'un a modifié la feuille en même temps que vous, vous choisissez laquelle garder. Et si
  « Jouer » doit la suivre moins bien, une question le dit avant d'enregistrer.
- **Accords diminués** — l'analyse d'une prise sait maintenant les reconnaître : « C° » au lieu de « Cm ». Ils sont soulignés dans l'analyse,
  à vérifier à l'oreille, et ne se confondent plus avec un accord mineur quand vous comparez vos prises. La septième s'ajoute à la main.
- Les accords « Fadd9 » et « Faug » sont maintenant reconnus dans l'analyse d'une prise et dans une feuille.

## [4.2.0] — 2026-12-30

Aucune migration. Reconstruire l'image de l'application.

- **Ce qu'on joue, d'une prise à l'autre** — dans l'onglet « Grille » d'un morceau, BandStash écoute toutes ses prises, en tire la
  grille qu'elles ont en commun, et montre les endroits où vous ne jouez pas toujours pareil. Écoutez chaque version d'un clic,
  choisissez, et validez le résultat comme grille de référence.

## [4.1.0] — 2026-12-29

Appliquer `migrations/077_recording_stems.sql`, puis reconstruire l'image de l'application. Prévoir 2,8 Go de mémoire libre sur le
serveur : voir « Pistes séparées des prises » dans `deploy.md`.

- **Séparer les instruments d'une prise** — sous le lecteur, « Pistes » isole la voix, la batterie, la basse et les autres
  instruments. Coupez votre partie pour jouer par-dessus le groupe, ou écoutez une piste seule. La séparation prend quelques
  minutes, une fois pour tout le groupe, et chaque piste se télécharge.
- **Grille plus juste** — une fois les pistes d'une prise séparées, l'analyse de sa grille s'en sert pour lire un peu mieux les
  accords. Avec un batteur, elle suit aussi mieux le tempo : intros et passages lents tombent plus souvent sur la bonne mesure.
  Une grille analysée avant propose de refaire l'analyse avec les pistes.
- **Grille plus facile à prendre en main** — elle s'ouvre par « Grille et accords », s'analyse d'un seul bouton, et dit combien de
  mesures sont à vérifier en y menant. « Garder pour le groupe » dit ce qu'il fait, et « En boucle » lance la lecture.
- **Comparaison avec la grille de référence** — elle ne se bloque plus quand une prise s'arrête au milieu d'une mesure de la
  référence.

## [4.0.1] — 2026-12-29

Aucune migration. Reconstruire l'image de l'application.

- **Écouter une mesure ou une section** — pendant la correction d'une grille, ces boutons lancent la lecture. Ils ne
  faisaient que déplacer le curseur quand la prise était en pause.

## [4.0.0] — 2026-12-29

Appliquer dans l'ordre `migrations/073_tempo.sql`, `migrations/074_recording_chords.sql`,
`migrations/075_recording_grids.sql` et `migrations/076_song_grids.sql`, puis reconstruire l'image de l'application. Cette
version remplace la 3.46.0 et en reprend le contenu.

- **BandStash écoute vos prises** — tempo, accords, mesures, couplets et refrains : l'application propose une lecture de ce
  que vous avez joué. Tout est repéré automatiquement : votre oreille garde le dernier mot.
- **Tempo de vos prises** — chaque prise affiche le tempo auquel elle a été jouée. Touchez-le pour voir s'il a bougé,
  l'écart avec la fiche du morceau, ou les passages quand il y a plusieurs tempi.
- **Tempo d'un morceau** — la fiche accepte un seul tempo, plusieurs (en disant combien), ou un tempo variable exprès.
  S'il manque, la page d'une prise propose de le remplir d'après ce qu'elle a mesuré.
- **Accords d'une prise** — sous le lecteur, « Accords » montre ceux qui sont joués et suit la lecture. Touchez-en un pour
  l'écouter.
- **Grille d'une prise** — au même endroit, « Analyser la prise » propose ses mesures et ses accords, qui s'allument en
  écoutant. Une mesure plus courte qui revient à chaque tour s'affiche avec sa signature (2/4). Corrigez un accord, replacez
  le premier temps, mettez une section en boucle pour la travailler. Les versions précédentes se rouvrent.
- **Couplet, refrain, pont** — l'analyse propose aussi la structure du morceau, en tirets avec un « ? », et repère où le
  chant entre. Écoutez, corrigez le nom ou le début, et validez : une section, ou d'un geste tous les passages semblables.
- **Grille de référence d'un morceau** — une fois la grille d'une prise corrigée, « Valider celle-ci comme référence » en
  fait celle du morceau. Elle se lit dans le nouvel onglet « Grille » de sa page.
- **Comparer une prise à la référence** — la grille d'une prise dit combien de ses mesures lui ressemblent, et « Comparer »
  montre lesquelles diffèrent, sont en plus ou manquent. « Reprendre ses sections » y reporte couplets et refrains, à
  valider.

## [3.45.0] — 2026-12-28

Appliquer `migrations/072_group_emblem.sql`, puis reconstruire l'image de l'application.

- **Visuels plus parlants** — chaque objet a sa forme, la même partout : un disque pour un morceau, une pile de
  pochettes pour une playlist, un feuillet de calendrier en papier clair pour une session. Vos
  images déposées passent toujours devant.
- **Sessions sans photo** — le décor dit de quoi il s'agit : des amplis pour une répétition, une enseigne pour
  un concert, une console pour le studio.
- **Visuel du groupe** — sans photo, la page du groupe montre une caisse de tournée, un pass de coulisses ou un
  t-shirt, à son logo ou à son nom. L'admin du groupe choisit dans « Gestion », rubrique « Identité ».
- **Suggestions de morceaux** — un mot scotché au mur, « Et si on jouait… », jusqu'à ce que le morceau entre au
  référentiel.

## [3.44.0] — 2026-12-28

Aucune migration. Reconstruire l'image de l'application.

- **Fiche d'un membre** — l'onglet « Absences » s'appelle « Indisponibilités » et dit de quoi il s'agit : les jours à
  venir où le membre n'est pas libre, avec l'année et le motif. Les prises déposées et
  les sessions jouées, qui sont au groupe, passent dans un dernier onglet, « Contributions ».

## [3.43.0] — 2026-12-28

Aucune migration. Reconstruire l'image de l'application.

- **Écoutes des prises** — les admins d'un groupe les trouvent en tête de l'onglet « Gestion », avec le nombre de
  prises jamais écoutées. Une prise s'y supprime directement, par exemple parmi les moins écoutées, et la
  liste est plus compacte, surtout au téléphone.

## [3.42.0] — 2026-12-28

Migration à appliquer : `071_member_left_notification.sql`. Reconstruire l'image de l'application.

- **Départ d'un membre** — les admins d'un groupe reçoivent une notification quand un membre le quitte.

## [3.41.0] — 2026-12-28

Aucune migration. Reconstruire l'image de l'application.

- **Quitter un groupe** — depuis ton profil, onglet « Groupes ». Tes prises et tes commentaires restent au groupe.
  Le seul admin d'un groupe doit d'abord être remplacé.

## [3.40.0] — 2026-12-28

Aucune migration. Reconstruire l'image de l'application.

- **Gérer le groupe** — l'onglet « Gestion » commence par les membres et les invitations. Le nom du groupe ne se
  change plus par mégarde : il s'ouvre par un crayon et demande confirmation.
- **Inviter un membre** — le bouton de l'onglet « Membres » mène directement au champ de l'adresse e-mail.
- **Logo et photo du groupe** — l'image part dès qu'elle est choisie, comme une photo de profil.

## [3.39.0] — 2026-12-28

Aucune migration. Reconstruire l'image de l'application.

- **Retirer un membre** — s'il a créé des liens d'écoute publics vers des prises du groupe, la confirmation dit
  combien, et propose de les révoquer en même temps.

## [3.38.0] — 2026-12-28

Aucune migration. Reconstruire l'image de l'application.

- **Gérer le groupe** — les admins d'un groupe ont un lien « Gérer le groupe » dans le menu (sur téléphone,
  sous « Plus ») : inviter ou retirer un membre, changer le nom, le logo ou la photo. Dans le profil, « Gérer »
  suit chaque groupe dont tu es admin.

## [3.37.0] — 2026-12-28

Migration à appliquer : `070_group_invitations.sql`. Reconstruire l'image de l'application.

- **Invitations** — l'admin d'un groupe invite un nouveau membre avec son adresse e-mail, dans
  l'onglet « Gestion » de la page du groupe (nom du groupe en haut à gauche, puis « Infos du groupe »). La
  personne reçoit un lien valable 7 jours, choisit son pseudo et son mot de passe, et arrive directement dans
  le groupe. Si elle a déjà un compte, elle rejoint avec le sien.
- **Suivi des invitations** — celles qui attendent une réponse se lisent au même endroit, et peuvent être
  renvoyées ou retirées.

## [3.36.1] — 2026-12-27

Aucune migration. Reconstruire l'image de l'application.

- **Connexion** — après l'ouverture d'un lien reçu par e-mail, se connecter ou se déconnecter dans le même
  onglet affichait « Cross-site POST form submissions are forbidden ». C'est corrigé.

## [3.36.0] — 2026-12-27

Aucune migration. Reconstruire l'image de l'application.

- **Mot de passe oublié** — la page de connexion propose « Mot de passe oublié ? » : tu reçois par e-mail un
  lien, valable 30 minutes, pour en choisir un nouveau. Il faut avoir confirmé ton adresse e-mail dans ton
  profil.
- **Sécurité** — quand ton mot de passe change, un e-mail te prévient, si tu as confirmé une adresse.
- **Administration** — un administrateur peut envoyer ce lien à un membre au lieu de lui choisir un mot de
  passe. Modifier un compte met aussitôt la liste à jour.

## [3.35.0] — 2026-12-27

Appliquer la migration `069_account_email.sql` avant la mise à jour, et renseigner `SMTP_HOST`,
`SMTP_PORT`, `SMTP_USER` et `SMTP_PASSWORD` dans le `.env` (voir « Envoi des e-mails » dans `deploy.md`).

- **Adresse e-mail** — tu peux relier ton adresse à ton compte, depuis ton profil, et la confirmer par un
  lien reçu par e-mail. Elle servira à te rendre l'accès si tu oublies ton mot de passe. Personne
  d'autre ne la voit.
- **Mots de passe** — un nouveau mot de passe doit faire au moins 12 caractères. Le tien reste valable,
  même plus court.

## [3.34.0] — 2026-12-27

Appliquer la migration `068_admin_second_factors.sql` avant la mise à jour. Aussitôt après, chaque
admin global ouvre « Mode admin » et relie son application d'authentification.

- **Administration** — les droits d'administration de la plateforme ne s'activent plus qu'à la demande,
  avec un code à usage unique, pour 30 minutes. Le reste du temps, un administrateur est un membre
  comme les autres.
- **Sécurité** — les pages d'administration vérifient le rôle à chaque requête.

## [3.33.0] — 2026-12-27

Aucune migration. Reconstruire l'image de l'application.

- **Découpage des répétitions** — tu peux quitter la page pendant l'analyse et retrouver le résultat en
  revenant. Un bandeau dit sur toutes les pages où elle en est, puis que la découpe est prête. L'écran dit
  aussi quand une autre analyse passe avant la tienne, et « Arrêter » l'interrompt vraiment.
- **Autres groupes** — le nombre de notifications non lues de tes autres groupes se met de nouveau à jour
  sans changer de page.

## [3.32.0] — 2026-12-27

Aucune migration. Reconstruire l'image de l'application. **Nouveau domaine** : DNS et `Caddyfile`
d'abord, puis `PUBLIC_SHARE_ORIGIN=https://ecoute.bandstash.app` dans le `.env` (voir `deploy.md`).

- **Nouvelle adresse : bandstash.app** — l'ancienne y mène toute seule, et les liens déjà partagés
  continuent de fonctionner. Il faut se reconnecter une fois. Un enregistrement resté non envoyé se
  récupère sur music.maximenguyen.fr/record.
- **Nouvelle adresse de contact : contact@bandstash.app**, pour une question, une demande d'accès ou tes
  données personnelles.
- **Vidéos YouTube** — une vidéo ne se charge plus à l'ouverture de la page, seulement quand tu la lances :
  YouTube ne dépose plus de cookies avant. À l'envoi d'une vidéo, lance l'aperçu pour que sa durée s'enregistre.
- **Politique de confidentialité** — cookies, réglages gardés dans le navigateur, liens d'écoute et journaux
  y sont décrits plus précisément.
- **Comptes mieux protégés** — changer ton mot de passe déconnecte tes autres appareils, et trop d'essais
  ratés font patienter 15 minutes. Tout le monde devra se reconnecter une fois après cette mise à jour.
- **Découpage des répétitions** — deux morceaux enchaînés après une courte pause, dès 2 secondes, sont
  maintenant proposés séparément, chacun avec son titre. Une pause au milieu d'un morceau est
  recollée toute seule quand le groupe en a déjà une autre prise : l'écran le signale, et « Séparer »
  l'annule.

## [3.31.0] — 2026-12-24

Aucune migration.

- **Écoutes des prises, pour les admins de groupe** — la page montre maintenant le nombre de lectures et
  toutes les prises, y compris celles que personne n'a écoutées. On peut les trier de la moins à la plus
  écoutée.

## [3.30.0] — 2026-12-24

Migration `067_listen_plays.sql` à appliquer avant la mise à jour.

- **Bandeau du lecteur allégé** — une fois la complétude d'une prise choisie, seule son étiquette reste
  affichée. Pour la changer : menu ⋮, « Modifier la complétude ».
- **Écoutes d'une prise** — chaque réécoute est maintenant comptée, même le même jour. Le nombre affiché à
  côté d'une prise reste celui des membres qui l'ont écoutée.

## [3.29.0] — 2026-12-24

Aucune migration.

- **Des changements de page plus doux** — la page s'ouvre en glissant légèrement, et repart dans l'autre
  sens au retour. Les barres restent en place, et l'onglet touché s'allume aussitôt.
- **Pochettes qui suivent** — la pochette d'un morceau, la mosaïque d'une playlist ou la cassette d'un
  enregistrement perso glisse de la liste à sa page.
- **Fenêtres, lecteur et contenus dépliés** — ils apparaissent en douceur au lieu de surgir. Rien ne
  bouge si ton appareil est réglé pour réduire les animations.

## [3.28.1] — 2026-12-24

Aucune migration.

- **Logo sur ordinateur et tablette** — il mène à « Découvrir BandStash », comme sur téléphone.

## [3.28.0] — 2026-12-24

Aucune migration.

- **Découvrir BandStash en vidéo** — la page d'accueil présente l'enregistrement des répétitions, l'écoute
  à plusieurs et l'espace perso, avec une courte vidéo pour chacun. De quoi montrer l'application à un
  autre groupe, qui peut y demander un accès.
- **Logo sur téléphone** — il passe en haut à droite, et mène à la présentation en vidéos.
- **« Découvrir BandStash »** — c'est le nouveau nom du lien « Page d'accueil », en bas du menu et de la page
  « Plus ». « Accueil » ne désigne plus que le tableau de bord.
- **Liens d'écoute publics** — le logo et les mentions légales y menaient à une page introuvable. Ils
  fonctionnent, et « Découvrir BandStash » y présente l'application à qui vient d'écouter.

## [3.27.0] — 2026-12-23

Aucune migration.

- **Calendrier : ne plus perdre sa place** — revenir d'une session, ou recharger la page, rend le jour
  qu'on regardait. « Agenda », en haut d'une session ouverte depuis le calendrier, y ramène aussi.
- **Nouvelle date depuis le calendrier** — « + Ajouter » ouvre le formulaire sur place, au jour choisi.
- **Retour** — après avoir feuilleté plusieurs mois, un seul « retour » suffit pour quitter le calendrier.
- **Notification d'une nouvelle date** — elle ouvre le jour concerné, et non plus seulement son mois.
- **Liste et calendrier** — repasser par la liste ne ramène plus au mois en cours : le calendrier rouvre
  la vue et la période que tu regardais.
- **Toucher une date** — elle ouvre toujours le détail du jour, qu'elle ait une session ou non ;
  « Ouvrir la session » s'y trouve.
- **Calendrier sur téléphone** — une seule paire de flèches : semaine par semaine quand un jour est
  ouvert, mois par mois sinon. Une semaine à cheval sur deux mois s'y voit en entier.
- **Ajouter une date sur téléphone** — il ne reste à l'écran que la semaine et le formulaire, le temps
  de le remplir. La semaine touchée glisse à sa place, et y retourne quand on annule.
- **Aller droit à un mois** — toucher le titre du calendrier (« Décembre 2026 ») ouvre le choix du mois
  et de l'année.
- **Calendrier au clavier** — les flèches passent d'un jour à l'autre, Page haut et Page bas d'un mois à
  l'autre, Entrée ouvre le jour.

## [3.26.0] — 2026-12-23

Appliquer la migration `066_group_short_name.sql` **avant** de démarrer cette version : la lecture
des groupes l'attend à chaque page.

- **Logo sur téléphone** — le vinyle dans son bac apparaît en haut à gauche de toutes les pages ; le
  toucher ramène au tableau de bord.
- **Nom court d'un groupe** — un admin du groupe peut en ajouter un, dans « Gestion » de la page du
  groupe. Il remplace le nom complet dans la barre du haut et le menu, où la place manque.
- **Noms de groupe longs** — sur téléphone, ils sont coupés proprement au lieu de passer sous la cloche.

## [3.25.0] — 2026-12-23

Aucune migration.

- **Page d'accueil** — un lien pour la revoir une fois connecté, à côté des mentions légales : en bas
  du menu et dans « Plus ».

## [3.24.0] — 2026-12-23

Aucune migration.

- **Nouveau logo** — BandStash change de visage : un vinyle rangé dans son bac, au milieu du nom.
  Il s'anime à l'arrivée sur l'accueil.

## [3.23.0] — 2026-12-23

Aucune migration.

- **Enregistrements partagés** — dans le fil, ils s'écoutent comme les prises : un ▶ sur la carte, et
  la lecture dans la barre du bas, qui continue quand on change de page.

## [3.22.0] — 2026-12-23

Aucune migration.

- **Fil d'actualité** — une présentation plus légère : les nouvelles sont rangées par jour, sans
  cadres, avec de plus grands visuels. « Commenter » ouvre la saisie à la demande, et on publie
  depuis la première ligne en pointillés.

## [3.21.0] — 2026-12-23

Aucune migration.

- **Morceaux** — on en ajoute un depuis la première case en pointillés, comme pour les playlists et
  les setlists, à la place du bouton du haut.

## [3.20.0] — 2026-12-22

Aucune migration.

- **Playlists et setlists** — on en crée une depuis la première case de la bibliothèque, un
  emplacement vide en pointillés, à la place du bouton du haut.

## [3.19.0] — 2026-12-22

Aucune migration.

- **Agenda** — les sessions et l'agenda ne font plus qu'une section, « Agenda », avec deux
  vues : la liste pour retrouver et réécouter, le calendrier pour planifier. Au téléphone,
  l'agenda a son onglet en bas, à la place de l'icône du haut. Les anciens liens marchent toujours.
- **À venir** — la liste montre toutes les dates prévues, y compris celles posées dans le
  calendrier qui n'ont pas encore de prise. La prochaine s'affiche en grand, les suivantes en lignes.
- **Photos des sessions** — la photo de bandeau d'une session se voit aussi dans la liste, en
  vignette.
- **Calendrier** — une grille plus légère, où les dates prennent les couleurs de la liste.
  Sur une tablette, le détail d'un jour s'ouvre par-dessus, au lieu d'être sous le mois.
- **Concerts** — ils passent du vert à l'or, dans le calendrier, les listes et sur le vinyle : le
  vert reste aux présences et au répertoire.
- **Semaine et jour** — le calendrier s'affiche aussi par semaine ou par jour, heure par heure.
  Toucher un créneau vide y ajoute une date.
- **Nouvelle date** — un seul formulaire pour ajouter une répétition, un concert ou une
  indisponibilité, depuis la liste, le calendrier ou « + Ajouter ». Le programme de travail s'y
  choisit partout.
- **Horaires** — l'heure se tape directement, « 1930 » suffit. Les horaires habituels du groupe
  se posent d'un toucher, et la fin peut se choisir par la durée (« 2 h », « 2 h 30 »).
- **Morceaux** — à l'ajout d'un morceau, le champ « Tempo » n'est plus coupé au bord de la fenêtre,
  ni le statut au téléphone.
- **Session d'une date à venir** — elle se crée à la première prise, plus à l'ajout de la date.
  Pour l'ouvrir avant, par exemple pour y mettre une photo, « Nouvelle date » sur ce jour
  propose « Utiliser l'activité prévue ».

## [3.18.2] — 2026-12-22

Aucune migration.

- **Navigation** — l'icône de la page ouverte ressort mieux sur sa pastille.

## [3.18.1] — 2026-12-22

Aucune migration.

- **Boutons et filtres** — les boutons principaux et les choix actifs passent du noir au prune
  des bandeaux.

## [3.18.0] — 2026-12-22

Migration `065_setlist_photos.sql` à appliquer avant la mise à jour.

- **Photo d'une setlist** — la salle ou l'affiche du concert remplace la scène dessinée, dans
  le bandeau et dans la bibliothèque. Tout membre peut la déposer, la changer ou la retirer,
  et régler le voile sombre, comme pour une session.
- **Couleurs des morceaux et des cassettes** — sans image, un morceau ou un enregistrement
  perso prend désormais l'une de dix teintes assorties aux bandeaux, la même sur son disque
  et dans une mosaïque. Les couleurs changent donc une fois.
- **Vinyle des sessions** — il prend la couleur du type : orange pour une répétition, vert
  pour un concert, prune pour un studio, beige pour le reste. Le logo du groupe, s'il en a
  un, prend place au centre du disque.
- **Navigation** — les barres, les onglets et le mini-lecteur prennent une légère teinte prune,
  assortie aux bandeaux.
- **Lisibilité** — la date des feuillets de session et l'initiale des disques ressortent
  mieux, et les arcs du bandeau d'un membre n'ont plus de bord net.

## [3.17.1] — 2026-12-22

Aucune migration.

- **Reconnaissance du morceau** — pendant qu'elle tourne, l'écran dit où elle en est :
  l'envoi du fichier en pourcentage, l'attente quand une autre analyse passe avant, puis
  la comparaison avec les prises du groupe et le temps écoulé. La carte du fichier le
  rappelle. Le morceau se choisit toujours sans attendre.
- **Page quittée pendant la reconnaissance** — l'analyse s'arrête et le fichier envoyé
  pour elle est effacé, que l'on change de page ou que l'on ferme l'onglet. Elle ne retient
  plus la file des autres membres jusqu'à son terme.

## [3.17.0] — 2026-12-22

Aucune migration.

- **Envoyer un fichier** — l'écran prend la forme de celui de l'enregistrement : le
  fichier d'abord, à choisir ou à glisser dans la zone de dépôt, puis le classement, avec
  la session proposée résumée sur une ligne et la pochette du morceau. Le bouton d'envoi
  dit ce qui manque encore.
- **Fil d'actualité** — Tout, Nouveautés et Commentaires passent en onglets, comme sur
  les autres pages.
- **Nouveautés** — une carte par version, et celles sorties depuis votre dernière visite
  sont soulignées.

## [3.16.1] — 2026-12-22

- **Amélioration du son** — la mesure du volume fonctionne avec FFmpeg 5.1. En cas
  d’échec, le lecteur signale une erreur d’analyse sans présumer que le fichier est illisible.

## [3.16.0] — 2026-12-22

Migration `064_take_completeness.sql` à appliquer avant la mise à jour.

- **Coupures affinées** — la comparaison avec les prises du groupe aide à écarter
  les préparatifs et les échanges après le morceau. On peut rétablir les bornes initiales.
- **Complétude** — les prises nouvelles et existantes portent une étiquette distincte
  de la qualité. Le choix manuel prime sur l’estimation et reste réversible.
  Les listes des sessions et des morceaux se filtrent par étiquette.

## [3.15.0] — 2026-12-22

Aucune migration.

- **Import sans découpage** — le site propose un morceau pour chaque fichier, seul ou
  en lot. Écoutez les prises et corrigez les titres avant validation. Les fichiers
  audio du groupe conservent leurs silences de début et de fin.
- **Enregistrement au micro** — activez la reconnaissance pour une prise ou une série
  si vous souhaitez les envoyer pour analyse avant validation.

## [3.14.0] — 2026-12-21

Aucune migration.

- **Publications** — une publication s'ouvre sur un bandeau à son image : la cassette
  d'un enregistrement, la vignette d'une vidéo, ou la pochette du morceau suggéré.
  « Supprimer la publication » est passé en bas de page.
- **Feuille de répétition** — elle prend le bandeau de son morceau, pochette comprise.
  « Pupitre », « Imprimer » et « Modifier » y sont réunis. L'affichage et la
  transposition se règlent juste dessous.
- **Lien d'écoute public** — la page reçoit un bandeau au logo du groupe.

## [3.13.0] — 2026-12-21

Aucune migration.

- **Découpage des répétitions** — le site repère les passages musicaux et propose
  les titres à partir des prises du groupe. Les extraits de moins de 45 secondes
  restent accessibles parmi les passages écartés.
- **Préécoute** — déplacez le curseur dans un extrait et corrigez son titre et ses
  bornes avant de créer les prises. La découpe par volume reste disponible.

## [3.12.0] — 2026-12-21

Aucune migration.

- **Votre espace perso devient une collection de cassettes**, chacune à sa couleur. Ses bobines
  tournent pendant l’écoute. « Ajouter » ouvre le formulaire quand vous en avez besoin.
- **Le fil d’actualité montre de quoi il parle** : la date d’une session, la pochette d’un morceau
  ou d’une playlist, l’affiche d’une setlist.
- **Tout se lit et se touche mieux** : textes plus contrastés, petits boutons plus faciles à viser
  au téléphone. La qualité « Référence » ressort maintenant en vert plein.
- **La page « Enregistrer » n’affiche plus par erreur**, le temps de charger, que votre navigateur ne
  permet pas d’enregistrer.

## [3.11.0] — 2026-12-21

Aucune migration.

- **Votre groupe a sa vitrine.** « Infos du groupe » s’ouvre sur sa photo, son répertoire en
  chiffres, sa prochaine date et la galerie de ses membres. Les réglages passent dans l’onglet
  « Gestion », pour ses admins.
- **Chaque membre a sa page**, avec son portrait, ce qu’il joue et ses prises à écouter d’affilée.
- **Votre profil montre ce que les autres voient de vous**, et range ses réglages en rubriques.

## [3.10.0] — 2026-12-21

Aucune migration.

- **La file d’attente se voit.** Un bouton du lecteur montre ce qui va suivre ; touchez une prise
  pour y passer.
- **Au téléphone, le lecteur s’ouvre en grand** : pochette, forme d’onde où se déplacer, et la suite.
- **La page d’une prise prend les couleurs de son morceau.** Sur la forme d’onde, chaque repère porte
  l’initiale de qui a commenté.
- **La fenêtre « Ajouter à une setlist » s’affiche de nouveau correctement** depuis la page d’un
  morceau.

## [3.9.0] — 2026-12-21

Aucune migration.

- **Écoutez un morceau depuis la liste.** ▶ lance sa prise de référence, sinon la dernière. La
  liste dit aussi quand vous l’avez joué pour la dernière fois, et peut se trier par là.
- **Vos morceaux en pochettes.** Une bascule passe la page Morceaux en grille.
- **Les sessions à venir se voient mieux.** La prochaine en grand, et qui vient à chacune.

## [3.8.0] — 2026-12-21

Aucune migration.

- **Vos setlists s’affichent comme des concerts.** Une affiche par setlist, avec ses premiers
  titres, et une scène en tête de sa page.
- **Le programme dit où l’on en est.** Après chaque morceau, la durée déjà jouée ; à côté, la
  feuille de répétition et les partitions quand le morceau en a. Un temps précédé de « ≈ » est un
  minimum : il manque la durée d’un morceau, et l’onglet « Infos » dit lequel.
- **Les commentaires d’une setlist ont leur onglet.**

## [3.7.0] — 2026-12-21

Aucune migration.

- **Vos playlists ont leur pochette.** Une mosaïque des morceaux qu’elles contiennent les fait
  reconnaître d’un coup d’œil. La page Playlists devient une grille, à écouter directement sans
  ouvrir la playlist ; une bascule permet de revenir à une liste.
- **Une playlist prend l’allure d’une session.** Bandeau, formes d’onde, paroles du morceau en
  cours dans leur onglet, et des prises à ajouter depuis la dernière ligne.
- **L’ordre d’une playlist se change enfin au téléphone**, avec des flèches.

## [3.6.1] — 2026-12-21

Aucune migration.

- **▶ fait entendre ce que montre la ligne.** Sur une session ou un morceau replié, ▶ joue la
  prise de référence, sinon la dernière : celle dont la forme d’onde est affichée. Sur la
  page d’un morceau, on passe ainsi d’une répétition à l’autre en écoutant la meilleure
  version de chacune. Pour enchaîner toutes les prises, dépliez la ligne : « Écouter les
  N prises ».

## [3.6.0] — 2026-12-21

Aucune migration.

- **La page d’un morceau prend l’allure d’une session.** Un grand bandeau, la prise de
  référence (ou la dernière) prête à écouter, et les prises rangées par session, repliées :
  touchez une session pour en déplier les prises. Paroles, partitions et fiche passent dans
  leurs onglets.

## [3.5.0] — 2026-12-21

Aucune migration.

- **Une session se lit d’un écran.** Chaque morceau tient sur une ligne, avec sa forme d’onde
  et son nombre de prises : touchez-la pour en déplier les prises. Le bandeau dit quel
  morceau vous écoutez, et la carte des présents compte « 4 sur 6 présents ».
- **Ajouter une prise depuis sa session.** La dernière ligne de la liste ajoute une prise à
  la session, et sur cette page « + Ajouter » y envoie directement votre fichier. Le choix
  entre « Par morceau » et « Ordre de dépôt » passe dans un menu, au-dessus de la liste.

## [3.4.0] — 2026-12-20

Appliquer les migrations `062_group_photos.sql` et `063_busy_days.sql` avant de démarrer la nouvelle version.

- **Une photo pour votre groupe.** L’admin du groupe la dépose dans « Infos du groupe », et elle
  habille la prochaine activité sur l’accueil. Une session qui a sa propre photo garde la sienne,
  et l’annonce ne reprend plus l’image d’une répétition passée.
- **Pris avec un autre groupe ? Ça se voit.** Quand tu réponds « Présent » dans un groupe, tes
  autres groupes te voient « pris ce jour-là », sans savoir où ni pour quoi. Si tu restes
  disponible, touche ce jour dans l’agenda puis « Je suis disponible ».

## [3.3.0] — 2026-12-20

Aucune migration.

- **La prochaine activité en grand sur l’accueil.** Une photo de vos sessions en fond, qui
  vient, ce qui est au programme, et ta réponse en un geste.
- **Le bon bouton au bon moment.** Préparer avant une répétition, consulter la setlist avant
  un concert, enregistrer le jour même, réécouter ensuite. Si rien n’a été déposé après une
  date, l’accueil propose d’ajouter les enregistrements.

## [3.2.0] — 2026-12-20

Appliquer la migration `059_announcement_dismissals.sql` avant de démarrer la nouvelle version.

- **Des annonces adaptées à ton compte.** Tu peux fermer un conseil sur ton téléphone
  sans le revoir sur ton ordinateur. Suivre le lien du bandeau le ferme aussi.
- **Compléter ton profil en un clic.** Si ton prénom ou ton nom manque, le bandeau
  t’amène directement au premier champ à remplir. Ces informations restent facultatives
  et tu gardes le choix du nom affiché dans tes groupes.
- **Des sessions plus compactes.** Tous les morceaux sont dépliés d’office, et la forme
  d’onde n’apparaît que sous la prise que tu écoutes. La date de dépôt se lit à côté du
  nom du fichier.

## [3.1.0] — 2026-12-20

Aucune migration.

- **Une nouvelle pochette pour chaque session.** Ta photo ou un vinyle habille la fiche.
  Retrouve les prises, les participants, le programme et les infos dans quatre onglets.
- **Réécoute les prises par morceau ou dans l’ordre de dépôt.** Déplie un morceau,
  repère les prises de référence grâce à l’étoile et avance dans l’audio en touchant
  la forme d’onde. « Tout écouter » enchaîne les prises audio de la session.
- **Qui était là ?** Dans l’onglet Participants, compare les réponses aux présences
  réelles. Dès le jour de la session, reprends les réponses positives, corrige les
  absences et ajoute tes invités.

## [3.0.0] — 2026-12-20

Migration `061_activity_participants.sql`. Sauvegarder la base avant la mise à jour et
arrêter l’ancienne application pendant la migration.

- **Qui était là ?** Dès le jour de la session, tu peux reprendre les réponses positives,
  préciser les absences et ajouter des invités. Les réponses données dans l’agenda restent
  visibles, même si les participants ont changé.
- **Historique des participations** — la fiche de chaque membre regroupe les sessions
  auxquelles il a participé dans ce groupe, même s’il change de pseudo.

## [2.0.0] — 2026-12-20

Migrations `058_song_attachments.sql`, `060_activity_sessions.sql`.

- **Agenda et sessions** partagent les horaires, le lieu, les notes et le programme. Pour
  ajouter une prise, tu peux choisir une activité déjà prévue, y compris un concert. La
  fiche session affiche les réponses de présence et permet de reprendre les présents annoncés.
- **Partitions en PDF sur la page d'un morceau** : dépose la partition, la grille ou la
  tablature du morceau (un ou plusieurs PDF d'un coup), et tout le groupe la retrouve au même
  endroit, à ouvrir ou télécharger.

## [1.27.0] — 2026-12-01

Aucune migration.

- **Le lecteur réduit d'une prise ne cache plus rien** : quand il te gêne, place-le en bas de
  l'écran, ou replie-le en petite pastille (lecture et position seules). Ton choix est gardé
  pour toutes les prises.
- **Pas de session pour ce que tu viens d'enregistrer ?** Sous le choix de la session, à
  l'enregistrement comme à l'envoi d'un fichier, « Publier dans le groupe » le partage tel
  quel : il rejoint ton espace perso et le groupe peut l'écouter et le commenter, sans
  session inventée pour l'occasion.
- **Publier depuis « + Ajouter »** : la fenêtre de publication se referme bien après l'envoi,
  au lieu de se rouvrir aussitôt.

## [1.26.0] — 2026-11-29

Migration à appliquer : `057_notification_recording_ids.sql`.

- **Notifications plus calmes** : plusieurs prises ajoutées d'affilée à une session ne font plus
  qu'une notification, « Marc a ajouté 6 prises », qui mène à la session. Une découpe ou un envoi
  de dix fichiers ne remplit plus la cloche. Si tu as déjà ouvert la notification, les prises
  suivantes t'arrivent dans une nouvelle.

## [1.25.0] — 2026-11-29

Aucune migration.

- **Chargement plus léger** : chaque page télécharge environ 13 kB de moins, et la page d'une
  prise près d'un cinquième de moins. La fenêtre « Améliorer le son » ne se télécharge plus
  qu'à sa première ouverture, et la forme d'onde d'une prise pèse trois fois moins.
- **Sessions plus faciles à parcourir** : les sessions passées tiennent chacune sur une ligne,
  avec les morceaux qu'on y a joués, et se rangent par mois. Une barre des mois reste en haut
  de l'écran pendant qu'on fait défiler la liste : elle montre où l'on en est et mène d'un
  geste à n'importe quel mois.

## [1.24.1] — 2026-11-29

Aucune migration.

- **Changer de morceau** : ouvert depuis le menu ⋮ d'une prise, le choix du morceau est
  directement prêt à la saisie au clavier.

## [1.24.0] — 2026-11-28

Aucune migration.

- **Page d'une prise** : une barre en haut de page ramène à la session ou au morceau, selon
  celle d'où l'on vient, et donne accès à l'autre. « Précédente » et « suivante » parcourent
  la session dans son ordre, ou le morceau quand on l'a ouvert depuis sa page. Sous les
  commentaires, on revient en arrière ou on passe à la prise suivante d'un geste.
- **Page d'une prise, plus compacte** : l'en-tête tient en une ligne d'informations, et
  « Changer de morceau » passe dans le menu ⋮. Le son amélioré, les paroles et les accords
  se retrouvent en bas de la carte du lecteur : les commentaires remontent d'autant.
- **Lecteur réduit en lisant les commentaires** : une fois le lecteur d'une prise sorti de
  l'écran, une barre fine reste en haut, avec lecture / pause, la position et les repères
  des commentaires. Elle remplace le lecteur entier qui restait collé et mangeait près de la
  moitié de l'écran. Elle vaut aussi pour une vidéo.
- **Liens** : tous les liens ont la même couleur, et « Voir la suite », « Tout le fil »,
  « Agenda »… se lisent partout de la même façon.
- **Listes vides** : une session sans prise, une setlist ou une playlist vide disent à quoi
  elles servent et proposent l'action sur place (« Ajouter une prise », « Enregistrer »,
  « Ajouter des morceaux ») au lieu d'une phrase en italique.
- **Morceaux en disque** : un morceau sans pochette se dessine en vinyle, l'étiquette à sa
  couleur, et une pochette déposée laisse dépasser son disque, comme un album. Il ne se
  confond plus avec le feuillet carré d'une session, sur la page d'une prise notamment.
- **Écoutes des prises** (admins du groupe) : la page se lit mieux — pochette, session,
  photos des auditeurs, noms regroupés par jour et total par prise.

## [1.23.1] — 2026-11-18

Aucune migration.

- **Prises au téléphone** : une prise annotée prend moins de hauteur dans les listes. La note
  se lit sur sa ligne, marquée d'un trait à gauche, et se déplie en la touchant ; le crayon
  qui la doublait a disparu. Les pastilles des commentaires sont plus petites, sans être plus
  difficiles à toucher.

## [1.23.0] — 2026-11-16

Migration à appliquer : `056_deletion_request.sql`.

- **Prises** : un membre qui ne peut pas supprimer une prise peut demander qu'on la supprime,
  avec un motif s'il le veut. La personne qui l'a déposée et les admins du groupe sont prévenus
  dans leurs notifications.
- **Prises** : « Supprimer la prise » se trouve aussi en bas de la page de la prise, pour qui en
  a le droit, avec les demandes reçues juste au-dessus.

## [1.22.0] — 2026-11-15

Aucune migration.

- **Améliorer le son** : un « Mode expert » dans la fenêtre d'amélioration. Il ajoute un
  débruitage, pour le souffle d'une prise faible, et un curseur pour chaque réglage :
  coupe-bas, grave, chaque bande de l'égalisation, taux et seuil de la compression, volume
  visé. Deux graphiques montrent l'effet des curseurs avant d'écouter : le spectre de la
  prise avec la correction appliquée, et la courbe de la compression. Sans le mode expert,
  rien ne change.
- **Agenda** : au téléphone, il s'ouvre d'un toucher depuis l'icône de la barre du haut, à côté
  de la cloche, et n'est plus dans « Plus ».
- **Enregistrer** : au téléphone, l'écran dit en toutes lettres si le micro est prêt, si
  l'enregistrement tourne ou s'il est en pause, avec un grand chrono. La barre d'onglets
  s'efface pendant la prise, et quitter la page demande confirmation.
- **Enregistrer** : une fois la prise terminée, deux choix clairs, « Prise suivante » ou
  « Classer et envoyer », puis un formulaire plus court, avec le bouton d'envoi toujours visible.
  La session se reconnaît à son feuillet de calendrier, le morceau à sa pochette.

## [1.21.0] — 2026-11-08

Aucune migration.

- **Agenda** : sur grand écran, le détail d'un jour s'ouvre dans une colonne à droite du mois,
  qui liste les dates du mois quand aucun jour n'est choisi. Chaque événement se lit en fiche,
  avec son programme et ses présences à part, et le formulaire d'ajout ne s'ouvre qu'à la demande.
- **Agenda** : « Modifier » sur un événement permet de corriger sa date, son titre, son type, son
  heure, son programme, son lieu et ses notes sans le supprimer. Les présences déjà données
  restent, sauf si la date change : on redemande alors au groupe qui vient.
- **Agenda** : un titre long ne pousse plus les jours du mois hors de la grille, et les boutons
  du panneau du jour sont plus faciles à toucher au téléphone.

## [1.20.0] — 2026-11-08

Migration à appliquer : `055_event_program.sql`.

- **Agenda** : une date peut porter un programme de travail, la liste des morceaux à travailler,
  à la création ou après coup, choisis un par un ou repris d'une setlist. Il se lit dans
  l'agenda, sur la page de la session et sur la carte de la prochaine date.
- **Playlists** : « Créer une setlist » fait d'une playlist un programme, un morceau par morceau,
  dans le même ordre. La playlist ne change pas.

## [1.19.0] — 2026-11-08

Aucune migration.

- **Prises** : seul le nombre d'auditeurs d'une prise reste affiché, plus leurs noms. Le détail
  est réservé aux admins du groupe (« Écoutes des prises », sur la page du groupe).

## [1.18.1] — 2026-11-08

Aucune migration.

- **Prises** : les écoutes de celui qui a déposé la prise comptent maintenant comme les autres.

## [1.18.0] — 2026-11-08

Migration à appliquer : `054_recording_listens.sql`.

- **Prises** : on voit maintenant qui a écouté une prise. Sur sa page, « Écoutée par Marc, Julie
  et 2 autres » (le jour de la dernière écoute de chacun au survol) ; dans les listes d'une session
  ou d'un morceau, le nombre d'auditeurs à côté du déposant. Une écoute compte à partir de 30 s
  (ou de la moitié d'une prise courte), une fois par jour, et celles du déposant ne comptent pas.
  Les écoutes ne sont comptées qu'à partir de cette version.

## [1.17.0] — 2026-11-07

Aucune migration.

- **Commentaires** : on peut maintenant supprimer un commentaire — l'auteur, ou un admin du groupe.
  Un lien « Supprimer » apparaît à côté de « Modifier », avec une confirmation.
- **Commentaires** : le repère se règle plus facilement à la modification — boutons Général / Ancré,
  −5 s / −1 s / +1 s / +5 s, et « Prendre la position du lecteur ». La saisie à la main se fait
  en minutes et secondes au pavé numérique : sur téléphone, le clavier n'avait pas de « : ».

## [1.16.2] — 2026-11-02

Aucune migration.

- **Setlists** : monter, descendre ou retirer un morceau ne referme plus l'édition à chaque clic.
  On fait tous ses changements, puis « Enregistrer » les valide d'un coup, ou « Annuler » les abandonne.

## [1.16.1] — 2026-11-01

Aucune migration.

- **Écoute du recadrage** : « Écouter la sélection » part toujours du début de la sélection.
  Sous Firefox, elle repartait parfois du tout début de l'enregistrement.

## [1.16.0] — 2026-11-01

Migration à appliquer : `053_trim_keeps_whole_file.sql`.

- **Recadrage d'un enregistrement** : l'outil se déplie maintenant à la demande (« Recadrer… »)
  et un enregistrement part entier par défaut. Toucher la forme d'onde ou faire défiler la
  page par-dessus ne coupe plus rien : seules les poignées se déplacent. Un avertissement
  au-dessus du bouton d'envoi dit ce qui sera gardé.
- **Un recadrage se défait** : « Rétablir l'enregistrement entier », sous le lecteur, rend le
  passage écarté, et les repères des commentaires restent sur les mêmes notes. Réservé à qui
  a déposé la prise et aux admins du groupe. Vaut pour ce qui est recadré à partir de
  maintenant : les enregistrements déjà recadrés n'ont pas gardé le passage écarté.
- **Recadrer puis découper** : ce que tu as écarté en recadrant reste proposé sur l'écran de
  découpe, marqué « Écarté au recadrage », et se reprend d'un clic, pendant 7 jours au plus.

## [1.15.1] — 2026-10-30

Aucune migration.

- **Chargement visible** : quand le réseau tarde à ouvrir une page, une barre orange défile
  en haut de l'écran pour montrer que le changement est en cours.
- **Commentaires** : un petit anneau qui tourne signale le chargement des commentaires d'une
  prise et l'envoi d'un commentaire, quand le réseau est lent.
- **Notifications** : la pastille de la cloche se met à jour dès qu'on revient dans
  l'onglet, au lieu d'afficher jusqu'à une minute un compte périmé.

## [1.15.0] — 2026-10-28

Aucune migration.

- **Nouveautés** : une page `/nouveautes` raconte l'évolution de BandStash, version après
  version, et un bandeau annonce ce qui est sorti depuis la dernière visite
- **Mon espace perso dans le sélecteur de groupe** : il se choisit depuis le même menu que
  les groupes, en haut à gauche, et s'y reconnaît quand on y est. Le groupe actif ne change
  pas pour autant
- **Écoute des enregistrements perso dans la barre du bas** : un ▶ par ligne dans l'espace
  perso, « Tout écouter » pour les enchaîner, et la lecture continue quand on change de page

## [1.14.0] — 2026-10-26

Aucune migration.

- **Feuille de répétition sur 1 à 4 colonnes**, en lecture, au pupitre et sur papier. Au
  pupitre, la feuille se lit alors de gauche à droite : chaque colonne prend la hauteur de
  l'écran, « Défiler » avance d'une colonne à la fois, une pastille « Col. 3–4 / 7 » dit où
  l'on en est, et le tourne-page avance d'un écran moins une colonne
- **Accès à la feuille plus visible sur téléphone** : une ligne pleine largeur sous l'en-tête
  du morceau, avec l'état de la feuille (« Modifiée hier à 14:05 par Julie »)
- **Pochette d'un morceau gérée depuis le mode édition** de la page du morceau, plus depuis
  l'en-tête

## [1.13.1] — 2026-10-26

Aucune migration.

- **Agenda au téléphone** : choisir un jour replie le mois sur sa semaine, avec le panneau du
  jour juste dessous ; ‹ › changent de semaine

## [1.13.0] — 2026-10-26

Migration à appliquer : `052_event_attendance.sql`.

- **Heure et durée d'un événement** d'agenda (heure de début, heure de fin), visibles dans
  l'agenda, le tableau de bord et la demande de présence
- **Présences (« tu viens ? »)** : Présent / Peut-être / Absent, avec un mot facultatif, sur tout
  événement de groupe à venir. Notification `attendance` non désactivable, réponse depuis la
  cloche ou le tableau de bord (« À toi »), relance des sans-réponse, décompte dans le panneau
  du jour et sur la carte de la prochaine date
- Les bandeaux d'information (mise à jour, bascule de groupe) restent collés sous la barre du
  haut

## [1.12.0] — 2026-10-23

Migration à appliquer : `051_share_link_download.sql`. **Variables d'environnement** : `ORIGIN` est retirée du `.env` ;
`PUBLIC_SHARE_ORIGIN` s'ajoute (voir `deploy.md`).

- **Liens d'écoute publics : écoute seule par défaut, téléchargement en option**. Case à
  cocher à la création du lien ; la page publique affiche un rappel de droits (droit
  d'auteur, droits voisins, écoute personnelle) et le fichier ne se télécharge que si le
  lien l'autorise. Les liens existants passent en écoute seule
- **Domaine dédié aux liens d'écoute publics** : les liens copiés portent `PUBLIC_SHARE_ORIGIN`,
  d'où que le membre les copie. L'application répond sous plusieurs domaines (origine lue
  des en-têtes de Caddy, plus d'`ORIGIN` figé)
- Mentions légales : le directeur de publication y figure
- **Découpe : les discussions entre morceaux sont écartées**, par un seuil relatif au niveau de
  jeu du fichier (réglage « Discussion entre morceaux », 0 = désactivé)
- **Parcours d'enregistrement guidé** : fil d'étapes, motif du blocage de l'envoi, « Même
  morceau que… » proposé ; « Prise suivante » rouvre le micro sans lancer l'enregistrement

## [1.11.0] — 2026-10-21

Aucune migration.

- **Notifications des autres groupes** : avec plusieurs groupes, un point sur le sélecteur
  de groupe signale des non lues ailleurs, et son menu affiche leur nombre en face de
  chaque groupe non ouvert. Rafraîchi toutes les 60 s
- **Commentaires en direct** : sur une prise, une setlist ou une publication, les
  commentaires des autres arrivent seuls (toutes les 30 s, onglet visible), sans toucher
  au commentaire en cours d'écriture

## [1.10.0] — 2026-10-21

Migration à appliquer : `050_song_tempo.sql`.

- **Clic au tempo du morceau** sur la feuille de répétition, en lecture et au pupitre :
  un tempo de référence (20 à 300 BPM) sur la fiche du morceau, un bouton « Clic 96 BPM »
  avec un témoin qui s'allume à chaque battement, − / + pour s'en écarter sans toucher la
  fiche
- **Annuler un enregistrement** sur `/record` est plus clair : le micro reste ouvert pour
  repartir, une confirmation nomme la durée perdue au-delà de 5 s, et l'écran dit que
  l'enregistrement est annulé
- **Fermer un panneau d'un geste** au téléphone : les notifications se referment en les
  faisant glisser vers le haut, le menu « + Ajouter » vers le bas

## [1.9.1] — 2026-10-07

Aucune migration.

- **Version imprimée d'une feuille de répétition** plus lisible : une section (couplet,
  refrain) n'est plus coupée entre deux pages quand elle tient sur une, et son titre ne
  reste plus seul en bas de page ; une ligne sans accord ne garde plus sa rangée d'accords
  vide ; accords et paroles en points (10 et 12 pt). La transposition et la vue choisies
  (« Transposée de +2 demi-tons · Paroles seules ») sont écrites sous le titre
- **Ni date, ni URL, ni titre d'onglet** en tête et en pied de la feuille imprimée : la
  page n'a plus de marge où le navigateur les imprimait, la feuille porte la sienne

## [1.9.0] — 2026-10-07

Migration à appliquer : `049_score_document_editor.sql`.

- **Paroles seules ou accords seuls** sur une feuille de répétition : « Afficher : Tout /
  Paroles / Accords », en lecture comme au pupitre, et l'impression suit. En paroles, les
  accords et les mini-partitions disparaissent ; en accords, une rangée d'accords par
  ligne, alignés en colonnes, les rangées répétées regroupées (« ×2 »). Le choix est gardé
  dans le navigateur
- **Dernière modification** d'une feuille de répétition, sous son titre et sur la version
  imprimée : « Modifiée aujourd'hui à 14:05 par Julie ». L'auteur de la modification est
  enregistré à partir de cette version (migration 049) : les feuilles plus anciennes
  n'affichent que la date jusqu'à leur prochain enregistrement
- **Raccourcis de saisie ChordPro** dans l'éditeur d'une feuille : Couplet, Refrain, Pont,
  Rappel du refrain, Titre de section et [Accord] insèrent la directive, ou entourent les
  lignes sélectionnées. Ctrl+Z les défait

## [1.8.0] — 2026-10-07

Aucune migration.

- **Pupitre pour la feuille de répétition** : « Pupitre », sur `/songs/[id]/partition`,
  affiche la feuille seule en plein écran, avec l'écran gardé allumé. Le texte s'agrandit
  (A− / A+) pour se lire de loin, la feuille défile seule (Espace pour lancer ou arrêter),
  et les flèches ou une pédale de tourne-page Bluetooth tournent la page. Si le morceau a
  une durée de référence, le défilement s'y cale par défaut : la feuille arrive en bas
  quand le morceau finit ; − / + l'ajustent. Un thème sombre, pour la scène, suit le
  réglage du système tant qu'on ne l'a pas choisi. Taille, vitesse manuelle et thème sont
  gardés dans le navigateur

## [1.7.2] — 2026-10-07

Aucune migration.

- **Un seul mode édition sur la page d'une session** : « Modifier », dans l'en-tête, ouvre
  la fiche de la session et donne en même temps aux prises leur bouton de suppression.
  « Modifier les prises », en pied de page, disparaît. « Supprimer la session » passe au
  bout des boutons du formulaire, comme « Supprimer le morceau » sur la page d'un morceau
- **« + Ajouter une prise » au-dessus de la liste**, sur la page d'une session comme sur
  celle d'un morceau (avec « Ajouter à une setlist ») : en pied de page, il fallait faire
  défiler toutes les prises pour le trouver

## [1.7.1] — 2026-10-07

Aucune migration.

- **Tri des morceaux** sur `/songs` : par année de composition (ou de sortie pour une
  reprise), en plus du titre, du nombre de prises et du statut. Une flèche à côté du
  sélecteur inverse le sens, quel que soit le critère ; un morceau sans année reste en fin
  de liste. Le sélecteur est aussi proposé en mode édition, dont le tableau n'a pas de
  colonne pour l'année

## [1.7.0] — 2026-10-06

Migration à appliquer : `048_recording_quality_unset.sql`.

- **Prises en série** sur `/record` : une prise terminée propose « Prise suivante », qui la
  garde et lance aussitôt la suivante, micro resté ouvert sur la même entrée. Les prises
  de la série se nomment pendant qu'on enregistre (chacune propose le morceau de la
  précédente), puis partent d'un coup dans la même session, comme un envoi par lots. Une
  série interrompue se récupère d'un bloc depuis la copie de secours
- **Une prise neuve n'a plus de qualité** : elle naissait « À revoir », sans que personne
  l'ait choisi. Pas de pastille tant qu'elle n'est pas évaluée, « + Qualité » pour en
  donner une, « Sans qualité » pour la retirer. Les « À revoir » existants sont vidés par
  la migration : rien ne distinguait les rares choisis exprès

## [1.6.0] — 2026-10-06

Migrations à appliquer, dans l'ordre : `046_user_profile.sql`, `047_notification_prefs.sql`.

- **Photo de profil** : déposée depuis `/profile`, recadrée en carré. Elle remplace les
  initiales dans la barre du haut, la barre latérale, le fil, les commentaires et la liste
  des membres. Visible des seuls membres de ses groupes (et des admins)
- **Instruments par groupe** : chacun dit, depuis son profil, ce qu'il joue dans chacun de
  ses groupes (liste usuelle proposée, saisie libre). Ils s'affichent sous son nom dans
  `/group`
- **Page d'un membre** (`/members/[id]`) : photo, instruments, et ce qu'il a fait dans le
  groupe — dernières prises, commentaires, publications, indisponibilités à venir. On y
  arrive par son nom dans `/group`, le fil et les commentaires
- **Préférences de notification**, par groupe, depuis le profil (ou la roue dentée de la
  cloche) : commentaires « tous » / « ce qui me concerne » / « aucun », et un interrupteur
  par autre type. Tout reste activé par défaut ; les mentions parviennent toujours
- **Envoi par lots** : `/upload` accepte plusieurs fichiers d'un coup, chacun devenant une
  prise de la session avec son propre morceau (deviné d'après le nom du fichier, ou
  « Nommer plus tard »). Envoyés un par un dans l'ordre d'enregistrement ; un échec se
  réessaie seul, un doublon est signalé

## [1.5.4] — 2026-10-05

Aucune migration à appliquer.

- Notification d'un commentaire : l'ouvrir mène au commentaire lui-même, mis en évidence,
  et recharge la page même si elle est déjà ouverte — le commentaire annoncé y paraît
  sans avoir à actualiser. La lecture et la saisie en cours ne sont pas interrompues.
  Les notifications antérieures mènent toujours à la page, sans viser le commentaire

## [1.5.3] — 2026-10-03

Aucune migration à appliquer.

- Tableau de bord : « Activité récente » se bascule entre **Nouveautés** et
  **Commentaires** (les 5 derniers, seuls). Le choix est gardé dans le navigateur. Un
  commentaire mène désormais au commentaire lui-même, à son repère s'il en a un
- Fil d'actualité : vues **Tout**, **Nouveautés** et **Commentaires** (`/fil?vue=…`). Les
  commentaires y entrent, regroupés par cible et par jour en une carte qui cite les 5
  derniers et propose « Répondre »
- Commentaire d'une prise ou d'une publication : **général par défaut**, l'ancrage se
  choisit entre « ⏱ À 1:23 » et « Général » sous la zone de saisie. Le repère se fige à la
  première frappe — « Épingler à … » le recale si la lecture s'en éloigne — et se montre
  en pointillé sur la forme d'onde ou la barre vidéo pendant l'écriture

## [1.5.2] — 2026-10-03

Aucune migration à appliquer.

- Après un déploiement, un bandeau discret propose d'actualiser la page aux onglets restés
  ouverts sur l'ancienne version (vérifiée toutes les 5 min et au retour dans l'onglet)

## [1.5.1] — 2026-10-03

Aucune migration à appliquer.

- Amélioration du son, moins de calcul : une prise déjà améliorée ne se mesure plus à
  l'ouverture du lecteur (« Son amélioré » s'affiche aussitôt, la mesure attend
  « Comparer »), et une même mesure ou une même forme d'onde demandée deux fois à la fois
  ne se calcule qu'une fois
- Un aperçu par réglage essayé : revenir à des réglages déjà écoutés, rouvrir la fenêtre
  ou garder la version écoutée ne refait aucun rendu, et l'écoute reprend au même endroit.
  6 aperçus au plus par prise, balayés au bout d'un jour. Revenir à l'original garde la
  version améliorée parmi les aperçus si elle date du démarrage en cours du serveur
- Au démarrage, le serveur mesure d'avance, en priorité basse, les prises non améliorées
  sans mesure à jour : plus d'attente à leur première ouverture. Le premier déploiement
  mesure toutes les prises existantes une fois
- « Télécharger le fichier audio » (MP3) dans le menu « Partager » d'une prise, sur sa page
  comme sur sa ligne : le fichier est nommé d'après le morceau et la prise
  (`/audio/{id}.mp3?download`)
- Lecteur : un flux audio interrompu (réseau coupé, lecture qui cale) se reprend seul, à la
  même position, sans relancer une pause voulue (`src/lib/audio-reconnect.ts`)

## [1.5.0] — 2026-10-03

Migration à appliquer : `045_recording_enhancement.sql`.

- Amélioration du son d'une prise : coupe-bas léger, égalisation, compression douce,
  grave allégé, normalisation à −14 LUFS et limiteur, réglés sur la mesure de l'original.
  Proposée sous le lecteur quand la mesure le justifie (son faible, très fort, étouffé,
  grave trop présent, grands écarts de volume), écoutée en comparaison avant d'être
  gardée. Égalisation (aucune, douce, franche), grave et compression se choisissent prise
  par prise, le module proposant les siens ; les réglages d'une prise se reprennent sur
  les autres prises de la session. Réversible : l'original reste à côté
  (`{id}.original.mp3`), compte dans le volume du groupe et figure au manifeste de
  l'archive d'un groupe

## [1.4.0] — 2026-10-02

Aucune migration à appliquer. `schema.sql` ne change que par ses commentaires.
`scripts/fix-single-channel.mjs` est facultatif : il corrige les fichiers déjà stockés
dont un seul canal porte le son (voir `deploy.md`).

- Un enregistrement dont un seul canal porte le son (micro branché sur une seule entrée
  de la carte son) est recopié sur les deux canaux à la conversion : upload, espace perso,
  enregistrement en direct et découpe. `scripts/fix-single-channel.mjs` corrige les
  fichiers déjà stockés (voir `deploy.md`). Aucune migration
- Débit relevé de 128 à 192 kbit/s, pour l'enregistrement en direct comme pour les mp3
  stockés (dépôt, espace perso, découpe). Les fichiers existants restent à 128 kbit/s ;
  un enregistrement en direct s'arrête désormais vers 2 h 20 (limite de 200 Mo)
- Feuille de répétition : la page s'ouvre en lecture (feuille seule, transposable et
  imprimable) ; « Modifier » ouvre l'atelier, « Enregistrer » ou « Annuler » y ramènent.
  Une feuille neuve part des paroles et accords déjà saisis dans la fiche du morceau, et
  « Reprendre la fiche du morceau » les réinsère dans une feuille commencée. Un lien vers la
  feuille d'un autre de ses groupes bascule le groupe actif. Aucune migration
- Page d'un morceau : « Modifier » ouvre sa fiche sous l'en-tête (titre, statut, tonalité,
  reprise, paroles et accords, recherche Deezer), comme sur une session, sans repasser par
  le tableau de `/songs`. Un morceau sans prise s'y supprime aussi
- Fiche d'un morceau : « Composition du groupe » ou « Reprise » se choisit en tête du
  formulaire. Une composition demande seulement qui l'a écrite (facultatif : vide, c'est le
  groupe) ; une reprise exige l'artiste original et propose la recherche Deezer. L'en-tête
  du morceau crédite le groupe d'abord, comme un album (« The Lambda · écrit par … »,
  « The Lambda · reprise de … »). Dans une session, chaque morceau porte de même le nom
  du groupe au-dessus de son titre, plutôt que son compositeur.
  Aucune migration : une reprise reste un morceau qui a un artiste original
- Tableau de bord repensé autour de ce qui attend le membre : « À réécouter » (la dernière
  session avec du son, jouable d'un geste, ses morceaux en lien), « À venir » (la
  prochaine date en carte, avec les absents ce jour-là, puis les deux suivantes), « À toi »
  (enregistrement non envoyé, découpes en attente, morceaux « À nommer »), les 3 dernières
  lignes d'activité et « En préparation » (setlists et playlists récentes). Les compteurs
  et le filtre de l'activité disparaissent : le fil d'actualité montre le reste
- Page **Plus** (téléphone) : une section au nom du groupe actif (fil en tête, agenda,
  playlists, setlists, membres, lieux et réseaux), puis les autres groupes seulement, puis
  le compte. Le fil d'actualité se rejoint aussi depuis le pied du menu des notifications
- Notifications au téléphone : le panneau descend de la barre du haut sur toute la
  largeur de l'écran, voile et fige la page derrière lui ; toucher le voile le referme
  sans activer ce qui est dessous. Même comportement pour le panneau de « + Ajouter »

## [1.3.0] — 2026-10-02

Migrations à appliquer, dans l'ordre : `040_song_titles_per_group.sql`,
`041_score_documents.sql`, `042_share_link_token_sealed.sql`,
`043_score_documents_keep_on_account_delete.sql`, puis
`044_audio_imports_keep_on_session_delete.sql`. La première remplace l'unicité globale
des titres par une unicité dans chaque groupe, sans modifier les morceaux existants. La
deuxième ajoute les tables des feuilles de répétition et de leurs fichiers MusicXML/MXL
originaux. La troisième ajoute le jeton chiffré des liens d'écoute. Les deux dernières ne
font qu'assouplir des clés étrangères (`ON DELETE SET NULL` au lieu d'une cascade) : aucune
donnée n'est modifiée.

- Navigation repensée selon la largeur d'écran. Sur ordinateur, la barre latérale est
  rangée en sections « Groupe » et « Moi », avec en tête le groupe actif et le bouton
  **+ Ajouter** (enregistrer, envoyer un fichier, nouvelle session, publier), qui rend
  l'enregistrement accessible depuis l'ordinateur. Sur tablette, elle devient un rail
  d'icônes. Sur téléphone, une barre d'onglets (Accueil, Sessions, +, Morceaux, Plus)
  remplace le menu latéral, et la page **Plus** rassemble le reste : changement de groupe,
  fil, agenda, playlists, setlists, espace perso, profil, déconnexion
- Changer de groupe garde la section en cours (une liste se recharge pour le nouveau
  groupe, une page de détail ramène à sa liste) au lieu de revenir au tableau de bord.
  Un onglet resté ouvert se recharge quand le groupe actif a changé dans un autre
- Sur ordinateur, c'est la page qui défile : le retour arrière retrouve la position dans
  une liste, une nouvelle page s'ouvre en haut, et la barre du haut, la barre latérale et
  le mini-lecteur restent à l'écran. Une fenêtre ouverte fige la page derrière elle
- Fils d'Ariane : un seul chemin par page, réduit à la page parente (« ‹ Sessions ») sur
  téléphone. L'envoi d'un fichier et l'enregistrement nomment la page d'où l'on vient et
  y ramènent. Une publication renvoie au fil d'actualité
- Boutons de création harmonisés (icône +, même taille, même couleur) et en-têtes de page
  identiques d'un écran à l'autre. Le tableau de bord perd ses boutons en double avec
  « + Ajouter », et « Ajouter une date » ouvre l'agenda sur le jour même
- Accessibilité de la navigation : lien de la page en cours annoncé aux lecteurs d'écran,
  cibles tactiles d'au moins 44 px dans les barres du haut et du bas
- Enregistrement en direct : l'audio se recadre avant l'envoi (poignées de début et de
  fin, préécoute de la sélection). La copie de secours enregistre ses blocs dans l'ordre,
  pour qu'un enregistrement annulé ne réapparaisse pas
- Partager une prise : un seul bouton « Partager », qui copie le lien pour le groupe à la
  position du lecteur ou ouvre la gestion des liens d'écoute publics. Révoquer un lien
  demande confirmation
- Sessions : « À venir » et « Passées » (par année), recherche dans les morceaux joués,
  le lieu, les présents et la date. Un fichier déposé ou un enregistrement propose la
  session tenue le jour où il a été enregistré
- Playlists : suppression par leur auteur ou un admin du groupe ; retirer une piste qui
  porte une note de playlist demande confirmation
- La feuille de répétition d'un morceau reste au groupe quand le compte de son auteur
  est supprimé. **Migration `043_score_documents_keep_on_account_delete.sql`**
- Supprimer une session ne supprime plus les fichiers en attente de découpe qui lui
  étaient proposés : la découpe en fait choisir une autre.
  **Migration `044_audio_imports_keep_on_session_delete.sql`**

- Correction : un morceau créé dans un groupe n'empêche plus de créer ou de renommer
  un morceau du même titre dans un autre groupe. Les doublons restent refusés au sein
  d'un même groupe. **Migration `040_song_titles_per_group.sql`**
- Feuilles de répétition : sauvegarde des blocs et de leurs contenus, conservation des
  fichiers MusicXML/MXL originaux. **Migration `041_score_documents.sql`**
- Liens d'écoute publics : chaque lien actif se recopie (« Copier »), au lieu d'en créer
  un nouveau à chaque partage. Le jeton est gardé chiffré par une clé dérivée
  d'`AUTH_SECRET`, jamais en clair. Les liens créés avant la migration fonctionnent
  toujours, mais ne se recopient pas. **Migration `042_share_link_token_sealed.sql`**
- Correction : « Annuler » dans une confirmation n'empêchait pas l'action quand il s'agissait de
  retirer un membre ou le logo du groupe, supprimer un compte ou un morceau. Toutes les
  confirmations passent désormais par la fenêtre de l'application et disent ce qui sera
  perdu
- Interface harmonisée : police système, anneau de focus clavier commun, trois largeurs
  de page (marges mobiles comprises partout), et pages de groupe, de profil et
  d'administration remises sur les boutons, champs et couleurs du reste de l'application
- Menus (partage, ⋮ d'une prise, notifications) : même comportement partout, Échap rend
  le focus au bouton. Couleurs des types de session unifiées entre badges, agenda,
  tableau de bord et feuillet ; les indisponibilités prennent le rouge de la palette
- Tailles de texte ramenées à sept paliers (11 à 24 px) : tous les titres de page à la
  même taille, tableau de bord compris, et plus de tailles intermédiaires d'un écran à
  l'autre
- Dernières couleurs hors palette remplacées : repères horodatés des commentaires dans
  l'orange de l'application, piste en cours d'une playlist en édition comme en lecture,
  jour sélectionné de l'agenda sur fond neutre
- En-têtes du référentiel et des playlists sur un bandeau encre, visuel orange ; les
  sessions « Autre » passent du beige à un gris clair
- Lisibilité : le gris des indications et des dates, l'orange des liens d'action et le
  rouge des erreurs et du statut « Abandonné » atteignent le contraste minimal de 4,5:1
- Palette : le violet du type « Studio » et du statut « Proposition de travail » devient
  un prune, les pastilles de tonalité et de commentaires passent du rose au gris, et les
  fonds d'alerte rejoignent les tons chauds de l'application

## [1.2.1] — 2026-09-29

Aucune migration à appliquer.

- En-tête de session : un lieu du groupe n'affiche que son étiquette, l'adresse complète
  passe au survol (le lien vers la carte reste)
- Liste des sessions : chaque carte reprend le bandeau de l'en-tête d'une session,
  avec le feuillet daté, la couleur du type ou la photo et son voile, le lieu, les
  participants et le résumé des morceaux, prises et durée
- Correction : le numéro de version du header suit les modifications de `package.json`
  en développement, sans nécessiter de redémarrage manuel du serveur
- Mobile : le numéro de version apparaît aussi en bas du menu, sous les liens légaux

## [1.2.0] — 2026-09-27

Migration à appliquer : `039_group_places.sql`. Additive (une table, deux colonnes sur
`sessions` et `calendar_events`) : l'ancienne version tourne encore sur le schéma migré,
donc migrer d'abord, reconstruire l'app ensuite.

- Lieux du groupe : une étiquette (« Chez Élise ») et son adresse, gérés dans `/group` par
  l'admin du groupe. Le lieu d'une session ou d'un événement se choisit parmi eux, ou comme
  une adresse réelle proposée par la Base Adresse Nationale. L'adresse s'affiche sous le
  lieu d'une session et dans l'agenda, avec un lien vers la carte. Les lieux déjà employés
  deux fois deviennent des lieux du groupe. **Migration `039_group_places.sql`**
- En-tête de session : la date n'est plus réécrite sous le titre, le feuillet daté la
  porte seul (avec l'année hors de l'année en cours) ; une icône précède le lieu
- Correction : sur petit écran, l'en-tête des pages session, morceau, playlist et
  référentiel écrasait le texte à côté des commandes (titre coupé au milieu des mots).
  Détails sur toute la largeur, commandes sur leur propre rangée

## [1.1.0] — 2026-09-27

Migrations à appliquer, dans l'ordre : `036_song_covers.sql`, `037_session_photos.sql`,
`038_session_photo_veil.sql`. Toutes additives : l'ancienne version tourne encore sur le
schéma migré, donc migrer d'abord, reconstruire l'app ensuite.

- Prises en tracklist dans les vues session et morceau : numéro qui devient ▶ au survol
  (souris seulement), égaliseur et titre orange sur la prise en cours, durée à droite
- Morceaux en en-tête façon album : pochette générée, durée cumulée, « tout écouter »
  qui enchaîne les prises dans le mini-lecteur (⏭ pour passer à la suivante)
- En-tête commun aux pages session, morceau et playlist : visuel carré (feuillet daté
  pour une session, pochette pour un morceau, icône pour une playlist), chiffres et ▶
- Playlist en tracklist, lue par le mini-lecteur (paroles du morceau en cours affichées) ;
  réordonner, retirer et ajouter passent en mode édition. La forme d'onde de la page
  disparaît, et avec elle le calcul des pics au chargement
- Référentiel de morceaux en liste à pochettes ; le tableau (édition, suppression) devient
  le mode édition
- Lecteurs restylés : forme d'onde lue en orange, ▶ rond orange au centre, commandes
  communes aux lecteurs audio et vidéo ; mini-lecteur avec la pochette du morceau
- Pochette d'un morceau : tout membre peut en déposer une depuis la page du morceau
  (recadrée en carré). **Migration `036_song_covers.sql`**
- Recherche d'une reprise dans le catalogue Deezer : remplit artiste, année et durée,
  importe la pochette de l'album
- Photo de bandeau d'une session : tout membre peut en poser une (recadrée au centre au
  format du bandeau, métadonnées EXIF retirées), sous un voile sombre dont l'intensité se
  règle en mode édition, avec aperçu du bandeau en direct. Une photo posée ne se change
  qu'en édition. **Migrations `037_session_photos.sql` et `038_session_photo_veil.sql`**
- Vue session : les paroles et notes musicales ne s'affichent plus sous les morceaux
- Version affichée sous le nom du site, en haut à gauche
- Correction : sur téléphone, le bas du menu latéral (compte, liens légaux) passait sous
  la barre d'actions

## [1.0.0] — 2026-09-25

Première version numérotée : tout ce qui existait jusque-là. Schéma à jour jusqu'à la
migration `035_personal_imports.sql` incluse.

- Comptes individuels, groupes multiples avec groupe actif, rôles globaux et rôles de groupe
- Sessions, référentiel de morceaux, prises (fichier audio et/ou vidéo YouTube) numérotées
  automatiquement, lecteur waveform
- Enregistrement en direct depuis le navigateur, découpe automatique sur les blancs
  (vers le groupe ou l'espace perso)
- Commentaires ancrés, mentions, réactions, édition ; notifications d'activité
- Playlists, setlists, agenda partagé
- Espace perso, publications dans le groupe, fil d'actualité
- Liens d'écoute publics à jeton
- Logo et réseaux du groupe, suppression de groupe avec sauvegarde préalable
