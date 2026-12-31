# Déploiement sur le VPS

> Prérequis : Caddy et Docker installés sur le VPS, `vps-rockandmore` déployé (voir `../deploy.md`).

## Première mise en prod

```bash
# Sur le VPS
git clone <url-repo> ~/music-band-site
cd ~/music-band-site

cp .env.example .env
nano .env   # remplir AUTH_SECRET, POSTGRES_PASSWORD, PUBLIC_SHARE_ORIGIN
chmod 600 .env

docker compose up -d --build
```

Générer la valeur de `AUTH_SECRET` avec `openssl rand -hex 32`. L'application
refuse les valeurs modèle ou les secrets de moins de 32 caractères.

## Mises à jour

```bash
# Sur le VPS
cd ~/music-band-site
git pull
docker compose up -d --build app
```

## Publier une version

La version vit dans `package.json` (affichée sous le nom du site, en haut à gauche). Choisir le
niveau selon les règles en tête de `CHANGELOG.md`.

1. Dans `CHANGELOG.md`, renommer « [Non publié] » en « [X.Y.Z] — AAAA-MM-JJ », avec les
   migrations apportées, et rouvrir une section « [Non publié] » vide
2. Changer `"version"` dans `package.json`
3. Commiter et pousser comme d'habitude

Sur le VPS, la mise à jour reste celle ci-dessus.

## Appliquer une migration

```bash
docker compose exec -T db psql -U band -d bandapp < migrations/XXX_nom.sql
```

## Commandes utiles

```bash
docker compose logs -f app          # logs de l'app
docker compose logs -f db           # logs postgres
docker ps                           # état des containers
docker compose exec db psql -U band -d bandapp   # accès BDD

# Fichiers audio dont un seul canal porte le son : lister, puis corriger.
# La sauvegarde est hors volume : la rapatrier sur l'hôte avant de recréer le conteneur.
docker compose exec app node scripts/fix-single-channel.mjs
docker compose exec app node scripts/fix-single-channel.mjs --apply --backup=/tmp/mono-backup
docker compose cp app:/tmp/mono-backup ./mono-backup
```

## Envoi des e-mails

L'application écrit depuis `no-reply@bandstash.app`, une boîte Zimbra d'OVH (environ 200 envois par heure).
Dans le `.env` du VPS :

```bash
SMTP_HOST=smtp.mail.ovh.net
SMTP_PORT=465
SMTP_USER=no-reply@bandstash.app
SMTP_PASSWORD='…'   # entre apostrophes : un $ ou un # y serait sinon interprété
```

Puis `docker compose up -d app`. Tant qu'il en manque une, rien ne part et le profil ne propose pas
d'ajouter une adresse. Un échec d'envoi se lit dans les journaux : `docker compose logs app | grep '\[mail\]'`.
Zone DNS du domaine : SPF, DKIM (posé par OVH) et DMARC (`_dmarc`, `p=none`).

## Mode admin : téléphone et codes de secours perdus

```bash
docker compose exec app node scripts/reset-admin-code.mjs --nickname=PSEUDO
```

L'application est déliée ; la suivante se relie depuis `/mode-admin`, avec le mot de passe du compte.
Le faire aussitôt : d'ici là, ce mot de passe suffit à en relier une. Même commande si `AUTH_SECRET`
a changé, la clé enregistrée étant devenue illisible.

## Sauvegardes

`scripts/backup-prod.sh`, lancé depuis la machine de dev, vient chercher la base et tous les
enregistrements : le VPS n'a pas accès aux sauvegardes. Une par jour, gardées 30 jours dans
`~/Sauvegardes/bandstash/` (`BACKUP_DIR` dans le `.env` pour changer), un dossier complet par date ;
un enregistrement inchangé n'y prend pas de place.

```bash
scripts/backup-prod.sh --activer      # une par jour, rattrapée si la machine était éteinte
scripts/backup-prod.sh --etat         # ce qui est gardé, prochaine exécution
scripts/backup-prod.sh --tester       # restaure la dernière dans une base jetable et la vérifie
scripts/backup-prod.sh                # une de plus, maintenant (avant une migration)
```

Le `.env` du VPS n'est pas sauvegardé : garder `AUTH_SECRET` ailleurs. Sans lui, les liens
d'écoute marchent encore mais ne se recopient plus, et tout le monde doit se reconnecter.

Restaurer sur un VPS neuf, application arrêtée et base vide (`docker compose up -d db`, puis
supprimer et recréer `bandapp`, que les migrations ont remplie) :

```bash
S=~/Sauvegardes/bandstash/AAAA-MM-JJ-HHMM
zcat $S/base.sql.gz | ssh utilisateur@hote 'cd music-band-site && docker compose exec -T db psql -U band -d bandapp -v ON_ERROR_STOP=1 -q'
ssh utilisateur@hote 'cd music-band-site && docker compose up -d app'
tar -C $S/audio -cf - . | ssh utilisateur@hote 'cd music-band-site && docker compose exec -T app tar -C /data/audio -xf -'
```

## Architecture

```
Internet → Caddy système (80/443) → localhost:3000 → container app → container db
```

- Caddy gère le HTTPS et proxifie vers le port 3000
- L'app et la DB communiquent sur le réseau Docker interne
- Les fichiers audio sont dans le volume Docker `audio_data` et sont servis par
  l'application après contrôle de la session et du groupe actif. Caddy doit proxyfier
  `/audio/*` vers l'application, sans règle `file_server` publique pour ce chemin.
- `/ecoute/*` (liens d'écoute publics) est proxyfié comme le reste : le jeton y est
  vérifié par l'application. Il figure dans l'URL, donc dans les erreurs que journalise Caddy.
  Ces journaux sont gardés 90 jours au plus (`roll_interval` et `roll_keep_for` du Caddyfile,
  `accessLogRetentionDays` dans `src/lib/legal.ts`). Pas de journal d'accès : en activer un
  (`log` dans un site) oblige à revoir la politique de confidentialité

## Domaine dédié aux liens publics

Les membres utilisent `bandstash.app` ; les liens d'écoute diffusés au grand public
vivent sur un second domaine, qui ne sert **que** le public.

- `PUBLIC_SHARE_ORIGIN` (`.env`, ex. `https://ecoute.bandstash.app`) : domaine inscrit dans les
  liens copiés, quel que soit le domaine d'où le membre les copie. Lu au démarrage, sans
  rebuild : `docker compose up -d` suffit. Vide, le lien reprend le domaine courant
- Pas de variable `ORIGIN` : elle forcerait `url.origin` sur un seul domaine, et l'aperçu
  du lien (Open Graph) pointerait vers le mauvais. L'origine vient de `x-forwarded-proto` et
  `x-forwarded-host`, posés par Caddy ; le port 3000 n'est ouvert qu'en local, donc ces
  en-têtes ne viennent que de lui. `ADDRESS_HEADER: x-forwarded-for` donne de même l'adresse du
  visiteur, dont dépend la limite des essais de connexion
- Caddy (`vps-rockandmore/Caddyfile`) n'ouvre sur le domaine public que `/ecoute/*`
  (page et fichier audio), `/_app/*`, `/brand/*`, `/robots.txt` et le logo du groupe
  (`/api/groups/*/logo`, image d'aperçu). Tout le reste répond `404` : ni connexion, ni API
- Les liens déjà envoyés sur l'ancien domaine restent valables : le jeton ne dépend pas du domaine
- Les cookies de session restent propres au domaine des membres ; le domaine public n'en pose aucun

### Anciennes adresses

L'application était sur `music.maximenguyen.fr`, les liens d'écoute sur `music.rockandmore.org`.
Caddy redirige les deux, chemin compris.

- Tout ce que garde le navigateur est attaché à l'adresse : les membres se reconnectent une fois,
  et retrouvent leurs réglages d'affichage par défaut
- **Un enregistrement pas encore envoyé** (copie de secours de `/record`, IndexedDB) reste sur
  l'ancienne adresse. `music.maximenguyen.fr/record` y est donc encore servi, pour le récupérer
- Une fois ces copies récupérées, le bloc `music.maximenguyen.fr` du Caddyfile peut se réduire à
  `redir https://bandstash.app{uri} permanent`. Garder `music.rockandmore.org` tant que des liens
  créés avant la bascule sont valables (6 mois au plus)

## Reconnaissance musicale

Reconstruire l’image de l’application avec `docker compose up -d --build app`.
Aucune migration SQL. La construction récupère YAMNet et vérifie son SHA-256.
L’analyse ne contacte aucun service externe. Le conteneur utilise Debian Bookworm
pour les bibliothèques Python et conserve pg_dump 16 pour les sauvegardes.

Hors Docker, exécuter `sh scripts/music/install.sh` à la racine du dépôt sous Linux
avec curl, FFmpeg et uv ou Python 3.11 avec venv. Tester avec
`scripts/music/.venv/bin/python -m unittest discover -s scripts/music`.
Le modèle et l’environnement Python sont ignorés par Git.

Le premier import calcule les empreintes des prises du groupe. Elles sont mises
en cache sous le répertoire temporaire du serveur dans `band-music-v1`, séparées
par groupe et invalidées par changement de date ou de taille du MP3. Recréer le
conteneur vide ce cache. Un calcul dure au maximum 15 minutes. Si le moteur ne
démarre pas, consulter les journaux de l’application (préfixe `[music]`).
La détection par volume reste accessible.

Pour les prises entières, le dépôt temporaire et sa validation passent par le
même processus Node. Garder une seule instance ou prévoir une affinité de session.
Les fichiers non validés expirent après 30 minutes, avec un plafond de 1 Gio par
membre. Une validation après expiration renvoie le fichier depuis le navigateur.

## Complétude des prises (3.16.0)

Avant le redémarrage de l’application, en développement et en production, appliquer
une fois la migration avec PostgreSQL 16.

```bash
docker compose exec -T db psql -U band -d bandapp -v ON_ERROR_STOP=1 < migrations/064_take_completeness.sql
```

En production, toutes les 30 secondes le serveur vérifie les prises en attente.
Le traitement utilise la même file que l’analyse des imports. Une seule instance
du classement peut écrire à la fois (verrou consultatif PostgreSQL).
Pour simuler le reclassement du catalogue puis l’appliquer, sans toucher aux choix
manuels ni au son, utiliser les commandes ci-dessous.

```bash
docker compose exec -T app node scripts/music/classify.mjs --all --dry-run
docker compose exec -T app node scripts/music/classify.mjs --all
```

En développement hors Docker, lancer `node --env-file=.env scripts/music/classify.mjs`
pour traiter les prises en attente. Le lancement périodique est désactivé en mode dev.

## Tempo des prises

Appliquer la migration, puis reconstruire l'image de l'application.

```bash
docker compose exec -T db psql -U band -d bandapp -v ON_ERROR_STOP=1 < migrations/073_tempo.sql
docker compose up --build -d app
```

Les prises existantes se mesurent ensuite d'elles-mêmes, cinq morceaux toutes les 30 secondes. Pour simuler une
nouvelle mesure de tout le catalogue, puis l'appliquer :

```bash
docker compose exec -T app node scripts/music/tempo.mjs --all --dry-run
docker compose exec -T app node scripts/music/tempo.mjs --all
```

En développement, `node --env-file=.env scripts/music/tempo.mjs` traite cinq morceaux par lancement.

## Accords des prises

Appliquer la migration, puis reconstruire l'image. `install.sh` y ajoute le modèle Basic Pitch (200 Ko, vérifié par
empreinte) ; il ne sert que sur le serveur, et aucun son n'en sort.

```bash
docker compose exec -T db psql -U band -d bandapp -v ON_ERROR_STOP=1 < migrations/074_recording_chords.sql
docker compose up --build -d app
```

Les prises existantes s'analysent ensuite d'elles-mêmes, une toutes les 30 secondes au plus, les plus récentes d'abord.
Une prise de 5 minutes demande une quinzaine de secondes sur un ordinateur portable récent, davantage sur un petit VPS :
tout un catalogue prend donc quelques heures. Après un changement du calcul, tout le catalogue se relit depuis `/admin/analyses`,
où le lancement se suit et reprend après un redémarrage (migration 081). En ligne de commande, pour quelques prises ou toutes :

```bash
docker compose exec -T app node scripts/music/chords.mjs --dry-run 71 267
docker compose exec -T app nice -n 19 node scripts/music/chords.mjs --all
```

En développement, relancer `sh scripts/music/install.sh` une fois pour obtenir le modèle, puis
`node --env-file=.env scripts/music/chords.mjs`, qui traite une prise par lancement.

## Grille des prises

Appliquer la migration, puis reconstruire l'image. `install.sh` y ajoute Librosa et prépare son cache de compilation : la
première analyse n'attend pas, et deux processus ne le remplissent jamais en même temps.

```bash
docker compose exec -T db psql -U band -d bandapp -v ON_ERROR_STOP=1 < migrations/075_recording_grids.sql
docker compose up --build -d app
```

Librosa ajoute une cinquantaine de Mo à l'image (environ 1,4 Go en tout). Rien ne se calcule d'avance : un membre demande l'analyse d'une prise, dans la même file
que les autres, avec environ 400 Mo de mémoire le temps du calcul. En développement, relancer `sh scripts/music/install.sh`.

## Pistes séparées des prises

Appliquer la migration, puis reconstruire l'image. `install.sh` y ajoute ONNX Runtime et le modèle HTDemucs (170 Mo, vérifié par
son empreinte), soit près de 300 Mo de plus (1,7 Go en tout).

```bash
docker compose exec -T db psql -U band -d bandapp -v ON_ERROR_STOP=1 < migrations/077_recording_stems.sql
docker compose exec -T db psql -U band -d bandapp -v ON_ERROR_STOP=1 < migrations/082_missing_stems.sql
docker compose up --build -d app
```

Rien ne se calcule d'avance. Une séparation occupe **2,8 Go de mémoire** et quatre cœurs au plus, en priorité basse, une à la fois. Une
autre analyse peut tourner en même temps (400 Mo environ pour une grille) : vérifier `free -h` avant de déployer. Compter à peu près la
moitié de la durée de la prise sur un ordinateur portable récent, davantage sur le VPS. Redémarrer l'application interrompt le calcul
en cours, qui se redemande.

Les pistes sont dans `AUDIO_DIR` (`{id}.stem-….mp3`, 4,8 Mo par minute de musique), hors des sauvegardes : elles se recalculent. En
développement, relancer `sh scripts/music/install.sh`.
