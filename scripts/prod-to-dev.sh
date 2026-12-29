#!/usr/bin/env bash
# Remplace les données de dev par celles de prod : la base, puis l'audio.
#
# Usage : scripts/prod-to-dev.sh [--yes] [--no-audio]
#   --yes       ne pas demander confirmation avant de remplacer la base de dev
#   --no-audio  la base seulement
#
# Configuration, dans le .env de dev (ou l'environnement) :
#   PROD_SSH=utilisateur@hote      accès ssh au VPS, par clé
#   PROD_DIR=music-band-site       dossier de l'app sur le VPS, relatif au home (défaut)
#
# Sur le VPS, rien n'est écrit : pg_dump, stat et tar -c seulement. Tout ce qui écrase se
# fait ici, et la base de dev est sauvegardée avant.
#
# L'audio va dans data/audio-prod/, jamais dans data/audio/ : ce dernier porte des fichiers
# suivis par git, qu'une copie de la prod écraserait — et un commit publierait les prises
# du groupe. data/audio-prod/ et data/backups/ sont ignorés par git.
set -euo pipefail

cd "$(dirname "$0")/.."

YES=false
AUDIO=true
for arg in "$@"; do
	case "$arg" in
		--yes) YES=true ;;
		--no-audio) AUDIO=false ;;
		*) echo "Option inconnue : $arg" >&2; exit 1 ;;
	esac
done

AUDIO_COPY=data/audio-prod
BACKUPS=data/backups
KEEP_BACKUPS=5 # les dumps portent les données des membres : on n'en accumule pas

# Une clé absente vaut vide, sans échec : sous `set -e`, un grep vide arrêterait le script muet.
env_value() { { grep -E "^$1=" .env 2>/dev/null || true; } | tail -1 | cut -d= -f2- | sed -E "s/^[\"']|[\"']$//g"; }

PROD_SSH=${PROD_SSH:-$(env_value PROD_SSH)}
PROD_DIR=${PROD_DIR:-$(env_value PROD_DIR)}
PROD_DIR=${PROD_DIR:-music-band-site}
if [ -z "$PROD_SSH" ]; then
	echo "PROD_SSH manquant : ajouter PROD_SSH=utilisateur@hote au .env de dev." >&2
	exit 1
fi

# Garde-fous : ce script écrase une base. Il ne doit tourner que sur une machine de dev,
# jamais sur le VPS lui-même, dont le .env vise la base de prod.
if [ "$(env_value NODE_ENV)" = production ]; then
	echo "NODE_ENV=production dans .env : refus, ce script ne tourne qu'en dev." >&2
	exit 1
fi
if ! grep -qE '@(localhost|127\.0\.0\.1)(:|/)' <<< "$(env_value DATABASE_URL)"; then
	echo "DATABASE_URL ne vise pas localhost : refus d'écraser cette base." >&2
	exit 1
fi
DB=$(docker compose ps -q db)
if [ -z "$DB" ] || [ "$(docker inspect -f '{{.State.Running}}' "$DB")" != true ]; then
	echo "La base de dev ne tourne pas : docker compose up -d db" >&2
	exit 1
fi

remote() { ssh -o BatchMode=yes -o ConnectTimeout=10 "$PROD_SSH" "cd $PROD_DIR && $1"; }

echo "→ VPS : $PROD_SSH:$PROD_DIR"
REMOTE_MIGRATION=$(remote 'ls migrations | tail -1')
LOCAL_MIGRATION=$(ls migrations | tail -1)
if [ "$REMOTE_MIGRATION" != "$LOCAL_MIGRATION" ]; then
	echo "  Attention : la prod est à $REMOTE_MIGRATION, ce code à $LOCAL_MIGRATION."
	echo "  Après l'import, appliquer les migrations manquantes à la base de dev, dans l'ordre."
fi

STAMP=$(date +%Y-%m-%d-%H%M%S)
mkdir -p "$BACKUPS" && chmod 700 "$BACKUPS"
umask 077

echo "→ Sauvegarde de la base de dev"
docker exec "$DB" pg_dump -U band -d bandapp > "$BACKUPS/dev-$STAMP.sql"

echo "→ Dump de la base de prod"
remote 'docker compose exec -T db pg_dump -U band -d bandapp --no-owner --no-privileges' > "$BACKUPS/prod-$STAMP.sql"
# Un dump interrompu se termine sans sa dernière ligne : ne rien écraser avec.
if ! grep -q 'PostgreSQL database dump complete' <(tail -10 "$BACKUPS/prod-$STAMP.sql"); then
	echo "Dump de prod incomplet, base de dev inchangée." >&2
	exit 1
fi

if ! $YES; then
	read -r -p "Remplacer la base de dev par la prod ? (sauvegarde : $BACKUPS/dev-$STAMP.sql) [o/N] " answer
	case "$answer" in o|O|oui) ;; *) echo "Abandon, rien n'a changé."; exit 0 ;; esac
fi

echo "→ Remplacement de la base de dev"
docker exec "$DB" psql -U band -d postgres -v ON_ERROR_STOP=1 -q \
	-c "DROP DATABASE bandapp WITH (FORCE)" -c "CREATE DATABASE bandapp OWNER band"
docker exec -i "$DB" psql -U band -d bandapp -v ON_ERROR_STOP=1 -q < "$BACKUPS/prod-$STAMP.sql" > /dev/null
docker exec "$DB" psql -U band -d bandapp -At -F ' ' -c "
	SELECT (SELECT count(*) FROM users) || ' comptes, ' || (SELECT count(*) FROM groups) || ' groupes, '
	    || (SELECT count(*) FROM sessions) || ' sessions, ' || (SELECT count(*) FROM recordings) || ' prises'" \
	| sed 's/^/  /'

# Ne garder que les derniers dumps de chaque sorte.
for kind in dev prod; do
	{ ls -t "$BACKUPS"/"$kind"-*.sql 2>/dev/null || true; } | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm --
done

if $AUDIO; then
	echo "→ Audio vers $AUDIO_COPY/"
	mkdir -p "$AUDIO_COPY"
	# Taille et date de chaque fichier, des deux côtés : seuls les fichiers absents ou
	# changés sont copiés (tar garde les dates), au lieu de 1,8 Go à chaque fois.
	listing='find . -type f ! -name "*.stem-*" -exec stat -c "%s %Y %n" {} +'
	REMOTE_LIST=$(mktemp) LOCAL_LIST=$(mktemp)
	trap 'rm -f "$REMOTE_LIST" "$LOCAL_LIST"' EXIT
	remote "docker compose exec -T app sh -c 'cd /data/audio && $listing'" | LC_ALL=C sort > "$REMOTE_LIST"
	(cd "$AUDIO_COPY" && eval "$listing") | LC_ALL=C sort > "$LOCAL_LIST"

	TO_COPY=$(LC_ALL=C comm -23 "$REMOTE_LIST" "$LOCAL_LIST" | cut -d' ' -f3-)
	# Absents de la prod : supprimés ou réécrits là-bas, ou formes d'onde refaites en dev.
	TO_DELETE=$(LC_ALL=C comm -13 <(cut -d' ' -f3- "$REMOTE_LIST" | LC_ALL=C sort) <(cut -d' ' -f3- "$LOCAL_LIST" | LC_ALL=C sort))

	if [ -n "$TO_COPY" ]; then
		echo "  $(echo "$TO_COPY" | wc -l) fichier(s) à copier"
		echo "$TO_COPY" | remote 'docker compose exec -T app tar -C /data/audio -cf - -T -' | tar -C "$AUDIO_COPY" -xf -
	fi
	if [ -n "$TO_DELETE" ]; then
		echo "  $(echo "$TO_DELETE" | wc -l) fichier(s) absent(s) de la prod, retiré(s) de la copie"
		(cd "$AUDIO_COPY" && echo "$TO_DELETE" | tr '\n' '\0' | xargs -0 rm -f --)
	fi
	[ -z "$TO_COPY$TO_DELETE" ] && echo "  déjà à jour"
	# tar remet les droits du dossier de prod : la copie reste à soi seul.
	chmod 700 "$AUDIO_COPY"

	EXPECTED="$(pwd)/$AUDIO_COPY"
	if [ "$(env_value AUDIO_DIR)" != "$EXPECTED" ]; then
		echo "  Attention : AUDIO_DIR du .env ne vise pas la copie. Pour l'utiliser :"
		echo "  AUDIO_DIR=$EXPECTED"
	fi
fi

echo "✓ Dev à jour avec la prod. Redémarrer pnpm dev s'il tournait."
