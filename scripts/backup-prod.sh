#!/usr/bin/env bash
# Sauvegarde de la prod sur cette machine : la base et tous les enregistrements.
#
# Usage : scripts/backup-prod.sh               une sauvegarde, maintenant
#         scripts/backup-prod.sh --etat        ce qui est gardé, et la prochaine exécution
#         scripts/backup-prod.sh --tester      restaure la dernière dans une base jetable, et la vérifie
#         scripts/backup-prod.sh --activer     une sauvegarde par jour (minuterie systemd du compte)
#         scripts/backup-prod.sh --desactiver
#
# Configuration, dans le .env de dev (ou l'environnement) :
#   PROD_SSH=utilisateur@hote      accès ssh au VPS, par clé
#   PROD_DIR=music-band-site       dossier de l'app sur le VPS (défaut)
#   BACKUP_DIR=…                   où ranger les sauvegardes (défaut : ~/Sauvegardes/bandstash)
#
# C'est cette machine qui vient chercher : le VPS n'a aucun accès aux sauvegardes, et qui s'en
# emparerait ne pourrait pas les effacer. Sur le VPS, rien n'est écrit : pg_dump, stat et tar -c.
#
# Chaque sauvegarde est un dossier complet, daté. Un enregistrement inchangé n'y est pas
# recopié : c'est un lien dur vers celui de la veille, qui ne prend pas de place.
set -euo pipefail

cd "$(dirname "$0")/.."
umask 077 # données des membres : à soi seul

KEEP_DAYS=30   # annoncé dans la politique de confidentialité
KEEP_MIN=3     # gardées même plus vieilles, si la machine est restée longtemps éteinte
ALERT_DAYS=3   # sans sauvegarde depuis ce délai, le dire à l'écran
UNIT=bandstash-backup

# Une clé absente vaut vide, sans échec : sous `set -e`, un grep vide arrêterait le script muet.
env_value() { { grep -E "^$1=" .env 2>/dev/null || true; } | tail -1 | cut -d= -f2- | sed -E "s/^[\"']|[\"']$//g"; }
PROD_SSH=${PROD_SSH:-$(env_value PROD_SSH)}
PROD_DIR=${PROD_DIR:-$(env_value PROD_DIR)}
PROD_DIR=${PROD_DIR:-music-band-site}
BACKUP_DIR=${BACKUP_DIR:-$(env_value BACKUP_DIR)}
BACKUP_DIR=${BACKUP_DIR:-$HOME/Sauvegardes/bandstash}

remote() { ssh -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 "$PROD_SSH" "cd $PROD_DIR && $1"; }
notify() { notify-send -u critical "Sauvegarde BandStash" "$1" 2>/dev/null || true; }
# Les sauvegardes terminées, de la plus ancienne à la plus récente. Rien d'autre n'est jamais supprimé.
snapshots() { { ls -1 "$BACKUP_DIR" 2>/dev/null || true; } | { grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}$' || true; }; }
latest() { snapshots | tail -1; }
age_days() { echo $(( ($(date +%s) - $(date -d "${1:0:10}" +%s)) / 86400 )); }

status() {
	local last; last=$(latest)
	if [ -z "$last" ]; then echo "Aucune sauvegarde dans $BACKUP_DIR"; else
		echo "$(snapshots | wc -l) sauvegarde(s) dans $BACKUP_DIR, de $(snapshots | head -1) à $last"
		echo "Place occupée : $(du -sh "$BACKUP_DIR" | cut -f1) ; dernière : $(cat "$BACKUP_DIR/$last/resume.txt")"
	fi
	if systemctl --user is-enabled -q "$UNIT.timer" 2>/dev/null; then
		systemctl --user list-timers --no-pager "$UNIT.timer" | sed -n 1,2p
	else echo "Sauvegarde automatique : désactivée"; fi
}

activate() {
	local units="$HOME/.config/systemd/user" script; script="$(pwd)/scripts/backup-prod.sh"
	mkdir -p "$units"
	cat > "$units/$UNIT.service" <<UNIT_FILE
[Unit]
Description=Sauvegarde de BandStash
# Pas de réseau au réveil de la machine : on réessaie, sans insister toute la journée.
StartLimitIntervalSec=6h
StartLimitBurst=5

[Service]
Type=oneshot
ExecStart="$script"
Nice=10
Restart=on-failure
RestartSec=15min
UNIT_FILE
	cat > "$units/$UNIT.timer" <<UNIT_FILE
[Unit]
Description=Sauvegarde quotidienne de BandStash

[Timer]
OnCalendar=*-*-* 03:30
# Machine éteinte à cette heure : la sauvegarde part à la prochaine ouverture de session.
Persistent=true

[Install]
WantedBy=timers.target
UNIT_FILE
	systemctl --user daemon-reload
	systemctl --user enable --now "$UNIT.timer"
	status
}

deactivate() {
	systemctl --user disable --now "$UNIT.timer"
	rm -f -- "$HOME/.config/systemd/user/$UNIT.service" "$HOME/.config/systemd/user/$UNIT.timer"
	systemctl --user daemon-reload
	echo "Sauvegarde automatique arrêtée. Les sauvegardes déjà faites restent dans $BACKUP_DIR"
}

# Une sauvegarde jamais restaurée n'est qu'une supposition.
check_restore() {
	local last dir name counts missing; last=$(latest)
	[ -n "$last" ] || { echo "Aucune sauvegarde à tester." >&2; exit 1; }
	dir="$BACKUP_DIR/$last"; name="bandstash-restauration-$$"
	echo "→ Restauration de $last dans une base jetable"
	docker run -d --rm --name "$name" -e POSTGRES_PASSWORD=jetable -e POSTGRES_USER=band -e POSTGRES_DB=bandapp postgres:16-alpine > /dev/null
	trap "docker stop -t 1 $name > /dev/null" EXIT
	# Par TCP : pendant l'initialisation, l'image ouvre une base provisoire sur le seul socket.
	for _ in $(seq 60); do docker exec "$name" pg_isready -q -h 127.0.0.1 -U band -d bandapp && break; sleep 1; done
	zcat "$dir/base.sql.gz" | docker exec -i "$name" psql -U band -d bandapp -v ON_ERROR_STOP=1 -q > /dev/null
	counts=$(docker exec "$name" psql -U band -d bandapp -At -F ' ' -c "
		SELECT (SELECT count(*) FROM users) || ' comptes, ' || (SELECT count(*) FROM groups) || ' groupes, '
		    || (SELECT count(*) FROM sessions) || ' sessions, ' || (SELECT count(*) FROM recordings) || ' prises, '
		    || (SELECT count(*) FROM comments) || ' commentaires'")
	echo "  $counts"
	missing=$(docker exec "$name" psql -U band -d bandapp -At -c "
		SELECT file_path FROM recordings WHERE file_path IS NOT NULL
		UNION ALL SELECT file_path FROM personal_recordings WHERE file_path IS NOT NULL" \
		| while read -r f; do [ -s "$dir/audio/$f" ] || echo "$f"; done)
	if [ -n "$missing" ]; then echo "  Fichiers audio manquants :"; echo "$missing" | sed 's/^/    /'; exit 1; fi
	echo "✓ Base restaurée, et chaque enregistrement a son fichier audio"
}

case "${1:-}" in
	'') ;;
	--etat) status; exit ;;
	--tester) check_restore; exit ;;
	--activer) activate; exit ;;
	--desactiver) deactivate; exit ;;
	*) echo "Option inconnue : $1" >&2; exit 1 ;;
esac

[ -n "$PROD_SSH" ] || { echo "PROD_SSH manquant : ajouter PROD_SSH=utilisateur@hote au .env." >&2; exit 1; }
mkdir -p "$BACKUP_DIR"
exec 9> "$BACKUP_DIR/.verrou"
flock -n 9 || { echo "Une sauvegarde est déjà en cours."; exit 0; }

PREVIOUS=$(latest)
if ! remote true 2>/dev/null; then
	echo "VPS injoignable." >&2
	if [ -n "$PREVIOUS" ] && [ "$(age_days "$PREVIOUS")" -ge "$ALERT_DAYS" ]; then
		notify "Serveur injoignable. Dernière sauvegarde il y a $(age_days "$PREVIOUS") jours."
	fi
	exit 75
fi
trap 'notify "La sauvegarde a échoué. Détail : journalctl --user -u $UNIT"' ERR

WORK="$BACKUP_DIR/.en-cours"
# Laissé par une sauvegarde interrompue, il est repris : ce qui y est complet n'est pas recopié.
if [ ! -d "$WORK/audio" ]; then
	mkdir -p "$WORK"
	if [ -n "$PREVIOUS" ]; then cp -al "$BACKUP_DIR/$PREVIOUS/audio" "$WORK/audio"; else mkdir "$WORK/audio"; fi
fi

echo "→ Base"
# La base avant l'audio : une prise ajoutée entre les deux laisse un fichier en trop, pas un manque.
remote 'docker compose exec -T db pg_dump -U band -d bandapp --no-owner --no-privileges' | gzip > "$WORK/base.sql.gz"
# Un dump interrompu se termine sans sa dernière ligne.
if ! grep -q 'PostgreSQL database dump complete' <(zcat "$WORK/base.sql.gz" | tail -10); then
	echo "Dump incomplet." >&2; false
fi

echo "→ Enregistrements"
# Sans les pistes séparées d’une prise : elles se recalculent.
LIST='find . -type f ! -name "*.stem-*" -exec stat -c "%s %Y %n" {} +'
REMOTE_LIST=$(mktemp) LOCAL_LIST=$(mktemp)
trap 'rm -f "$REMOTE_LIST" "$LOCAL_LIST"' EXIT
COPIED=0 COMPLETE=false
# Comparé de nouveau après la copie : un fichier tronqué, ou changé entre-temps, est repris.
for _ in 1 2 3 4; do
	remote "docker compose exec -T app sh -c 'cd /data/audio && $LIST'" < /dev/null | LC_ALL=C sort > "$REMOTE_LIST"
	(cd "$WORK/audio" && eval "$LIST") | LC_ALL=C sort > "$LOCAL_LIST"
	[ -s "$REMOTE_LIST" ] || { echo "Aucun fichier audio sur le VPS : volume absent ?" >&2; false; }
	if cmp -s "$REMOTE_LIST" "$LOCAL_LIST"; then COMPLETE=true; break; fi
	TO_COPY=$(LC_ALL=C comm -23 "$REMOTE_LIST" "$LOCAL_LIST" | cut -d' ' -f3-)
	GONE=$(LC_ALL=C comm -13 <(cut -d' ' -f3- "$REMOTE_LIST" | LC_ALL=C sort) <(cut -d' ' -f3- "$LOCAL_LIST" | LC_ALL=C sort))
	if [ -n "$TO_COPY" ]; then
		COPIED=$((COPIED + $(wc -l <<< "$TO_COPY")))
		# --unlink-first : écrire dans un lien dur changerait aussi les sauvegardes précédentes.
		remote 'docker compose exec -T app tar -C /data/audio -cf - -T -' <<< "$TO_COPY" \
			| tar -C "$WORK/audio" --unlink-first --no-same-permissions -xf - || true
	fi
	if [ -n "$GONE" ]; then (cd "$WORK/audio" && tr '\n' '\0' <<< "$GONE" | xargs -0 rm -f --); fi
done
$COMPLETE || { echo "La copie des enregistrements ne correspond pas à la prod." >&2; false; }

FILES=$(wc -l < "$REMOTE_LIST")
echo "$FILES fichiers audio ($COPIED copiés), $(du -sh "$WORK/audio" | cut -f1), base $(du -h "$WORK/base.sql.gz" | cut -f1)" > "$WORK/resume.txt"
STAMP=$(date +%Y-%m-%d-%H%M)
mv -T "$WORK" "$BACKUP_DIR/$STAMP"
echo "✓ $STAMP : $(cat "$BACKUP_DIR/$STAMP/resume.txt")"

# Une chute brutale peut être un accident en prod : ne pas effacer les anciennes à ce moment-là.
if [ -n "$PREVIOUS" ]; then
	BEFORE=$(find "$BACKUP_DIR/$PREVIOUS/audio" -type f | wc -l)
	if [ "$FILES" -lt $((BEFORE / 2)) ]; then
		echo "Plus de la moitié des fichiers ont disparu de la prod : anciennes sauvegardes gardées." >&2
		notify "Plus de la moitié des enregistrements ont disparu du serveur. Rien n'a été effacé ici."
		exit 0
	fi
fi
snapshots | head -n -"$KEEP_MIN" | while read -r old; do
	if [ "$(age_days "$old")" -gt "$KEEP_DAYS" ]; then
		rm -rf -- "${BACKUP_DIR:?}/$old"
		echo "  $old effacée (plus de $KEEP_DAYS jours)"
	fi
done
