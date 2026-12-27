<script lang="ts">
	import { LEGAL } from '$lib/legal'

	const { publisher, host } = LEGAL
</script>

<svelte:head>
	<title>Confidentialité — BandStash</title>
</svelte:head>

<h1>Politique de confidentialité</h1>
<p class="legal-updated">Dernière mise à jour : {LEGAL.lastUpdated}</p>

<p>
	Cette page décrit les données personnelles traitées par {LEGAL.siteName}, conformément au
	règlement général sur la protection des données (RGPD) et à la loi Informatique et Libertés.
</p>

<h2>Responsable du traitement</h2>
<p>
	{publisher.name} ({publisher.legalForm}), {publisher.address}. Contact pour toute question
	ou demande relative à vos données : <a href="mailto:{publisher.email}">{publisher.email}</a>.
</p>

<h2>Données traitées</h2>
<ul>
	<li>
		<strong>Compte</strong> : pseudo, prénom et nom (facultatifs), adresse e-mail (facultative, reliée au
		compte une fois confirmée par un lien reçu à cette adresse), format d'affichage du nom,
		photo de profil et instruments joués dans chaque groupe (facultatifs), préférences de
		notification, annonces de l'application que vous avez fermées (et quand), mot de passe (conservé uniquement sous forme d'empreinte chiffrée, jamais en clair), rôle
		(et, pour les administrateurs de la plateforme, la clé chiffrée de leur application d'authentification),
		groupes dont vous êtes membre. Les comptes sont créés sur invitation ou par un administrateur : il n'y a pas
		d'inscription libre.
	</li>
	<li>
		<strong>Invitations</strong> : l'adresse e-mail d'une personne invitée dans un groupe, le nom de
		celle qui l'invite et la date. Seuls les administrateurs du groupe et de la plateforme la voient. Elle est effacée si
		l'invitation est retirée, et au plus tard 15 jours après le dernier envoi ; une fois l'invitation
		acceptée, elle devient l'adresse du compte créé.
	</li>
	<li>
		<strong>Contenus que vous déposez</strong> : enregistrements audio (et nom du fichier
		d'origine), liens vers des vidéos YouTube, commentaires, réactions, publications, notes,
		sessions (présences et absences renseignées, noms des invités), morceaux, playlists, setlists, images
		(logo et photo du groupe, pochettes de morceaux, photos de session et de setlist). Pochettes, photos de groupe, de session, de setlist
		et de profil sont réencodées à l'envoi : leurs métadonnées (EXIF, dont la position GPS d'une photo) ne
		sont pas conservées. Un enregistrement recadré à l'envoi garde son passage écarté, pour que
		le recadrage puisse être défait : ce passage n'est pas écoutable
		par les autres membres tant que son déposant ou un administrateur du groupe ne l'a pas rétabli.
	</li>
	<li>
		<strong>Agenda</strong> : événements du groupe et indisponibilités personnelles que vous
		y indiquez, réponses de présence et notes associées. Répondre
		« Présent » dans un groupe vous signale « pris ce jour-là » dans vos autres groupes, sans
		leur dire ni quel groupe ni quel événement ; vous pouvez lever ce signal depuis l'agenda. Les membres du groupe peuvent
		consulter les participations renseignées sur votre fiche dans ce groupe.
	</li>
	<li>
		<strong>Espace personnel</strong> : enregistrements que vous gardez pour vous. Ils ne
		sont visibles que par vous, tant que vous ne les publiez pas dans un groupe.
	</li>
	<li>
		<strong>Écoutes des prises</strong> : quand vous écoutez au moins 30 secondes d'une prise
		d'un groupe (ou la moitié d'une prise plus courte), le jour de cette écoute est enregistré,
		avec le nombre de fois où vous avez écouté la prise ce jour-là. Ni l'heure, ni la durée
		écoutée, ni les écoutes de votre espace personnel ou d'un lien d'écoute public.
	</li>
	<li>
		<strong>Notifications</strong> générées par l'activité de vos groupes.
	</li>
	<li>
		<strong>Journaux techniques</strong> : les visites ne sont pas journalisées. En cas
		d'erreur, le serveur web peut enregistrer l'adresse IP, la date, la page demandée et le
		navigateur. À la connexion, l'adresse IP est gardée 15 minutes en mémoire, pour bloquer
		les essais répétés de mots de passe.
	</li>
</ul>
<p>
	Aucune donnée n'est utilisée à des fins publicitaires, de profilage ou de mesure
	d'audience, ni vendue ou cédée.
</p>

<h2>Finalités et base légale</h2>
<p>
	Ces données servent uniquement à faire fonctionner l'outil : vous authentifier, partager
	les contenus avec les membres de vos groupes, vous notifier de leur activité et assurer la
	sécurité du service (journaux techniques). Votre adresse e-mail ne sert qu'à la gestion de votre
	compte : la confirmer, vous prévenir si elle change ou si votre mot de passe change, et vous rendre
	l'accès en cas de mot de passe oublié. Aucune lettre d'information ni publicité. Le traitement repose sur l'intérêt légitime de
	l'association à fournir à ses membres un outil de travail commun (article 6.1.f du RGPD).
</p>

<h2>Qui y a accès</h2>
<ul>
	<li>
		Les <strong>membres de chacun de vos groupes</strong> voient ce que vous y déposez, ainsi
		que votre nom affiché. Les membres des groupes auxquels vous appartenez voient vos
		indisponibilités d'agenda, les jours où un autre groupe vous prend et votre photo de profil ; ceux d'un groupe voient les
		instruments que vous y avez indiqués. Ils voient combien de membres ont écouté une prise,
		sans leurs noms.
	</li>
	<li>
		Les <strong>administrateurs</strong> de la plateforme gèrent les comptes et les groupes.
		Avec les administrateurs d'un groupe, ils voient qui a écouté les prises de ce groupe
		(avec le jour de la dernière écoute) et combien de fois chaque prise a été lue. Ils n'ont pas accès aux espaces personnels, et l'application
		leur dit si un compte a une adresse e-mail, sans la montrer. Aucun autre membre ne la voit.
	</li>
	<li>
		<strong>Toute personne qui détient un lien d'écoute public</strong>, si un membre du
		groupe (ou vous, pour votre espace personnel) en a créé un : elle peut écouter ce
		seul enregistrement en ligne, sans compte, et le télécharger uniquement si le membre qui
		a créé le lien l'a autorisé, jusqu'à l'expiration ou la révocation du lien. Ces liens
		s'ouvrent sur {LEGAL.publicListenUrl.replace('https://', '')}, et la page rappelle que
		le contenu est protégé par le droit d'auteur et les droits voisins. Elle voit le titre, la date et le nom du groupe, jamais les commentaires, les
		notes ni les noms des participants. Les membres du groupe voient qu'une prise est
		écoutable en public et peuvent révoquer son lien.
	</li>
	<li>
		<strong>{host.name}</strong>, hébergeur du serveur, situé en {host.serverLocation}, en qualité de
		sous-traitant technique.
	</li>
	<li>
		<strong>OVHcloud</strong>, qui héberge notre messagerie, et <strong>Proton</strong>, qui en
		reçoit une copie : les messages que vous envoyez à {publisher.email}, avec votre adresse
		e-mail. Proton est une société suisse ; la Commission européenne reconnaît à la Suisse un
		niveau de protection des données adéquat. OVHcloud achemine aussi les messages que {LEGAL.siteName}
		envoie à votre adresse e-mail.
	</li>
</ul>

<h2>Services tiers : YouTube</h2>
<p>
	Les vidéos YouTube ne sont jamais copiées sur nos serveurs. Tant que vous ne lancez pas une
	vidéo, seule son image est affichée : elle vient des serveurs de Google (YouTube), qui
	reçoivent alors votre adresse IP. Le lecteur n'est chargé que lorsque vous lancez la vidéo.
	Nous utilisons le mode de confidentialité renforcée (<code>youtube-nocookie.com</code>), mais
	Google peut alors déposer des cookies et d'autres traceurs dans votre navigateur. Si vous ne
	le souhaitez pas, ne lancez pas la vidéo. En la lançant, vous êtes soumis à la
	<a href="https://policies.google.com/privacy" rel="noopener noreferrer" target="_blank">politique de confidentialité de Google</a>.
</p>

<h2>Services tiers : Deezer</h2>
<p>
	Pour compléter la fiche d'une reprise, un membre peut chercher un titre dans le catalogue
	public de Deezer. La recherche passe par notre serveur : seul le texte saisi est transmis
	à Deezer, jamais votre identité ni votre compte. Les vignettes des résultats, elles, sont
	affichées depuis les serveurs d'images de Deezer : votre navigateur les contacte alors, et
	Deezer reçoit votre adresse IP. Rien n'est chargé tant que vous ne lancez pas de
	recherche. Quand un membre choisit un titre, sa pochette est copiée sur nos serveurs et
	n'est plus demandée à Deezer ensuite. Voir la
	<a href="https://www.deezer.com/legal/personal-datas" rel="noopener noreferrer" target="_blank">politique de confidentialité de Deezer</a>.
</p>

<h2>Services tiers : Base Adresse Nationale et OpenStreetMap</h2>
<p>
	Pour indiquer le lieu d'une session ou l'adresse d'un lieu du groupe, un membre peut
	chercher une adresse dans la Base Adresse Nationale, service public de l'IGN. La recherche
	passe par notre serveur : seul le texte saisi est transmis à l'IGN, jamais votre identité
	ni votre compte. L'adresse choisie est enregistrée avec la session ou le lieu, dans le
	groupe. Un lien « carte » ouvre ensuite ce lieu sur
	OpenStreetMap, dans un nouvel onglet et seulement si vous le suivez : votre navigateur
	contacte alors les serveurs d'OpenStreetMap. Voir la
	<a href="https://osmfoundation.org/wiki/Privacy_Policy" rel="noopener noreferrer" target="_blank">politique de confidentialité d'OpenStreetMap</a>.
</p>

<h2>Durées de conservation</h2>
<ul>
	<li>Compte : jusqu'à sa suppression, à votre demande ou à votre départ de l'association.</li>
	<li>
		Contenus : tant qu'ils ne sont pas supprimés par leur auteur, par un administrateur ou
		avec le groupe auquel ils appartiennent. Votre espace personnel est supprimé avec votre
		compte.
	</li>
	<li>
		Adresse e-mail : jusqu'à ce que vous la retiriez de votre profil, ou à la suppression de votre
		compte. Une adresse saisie et jamais confirmée n'est plus utilisable après 24 heures, et s'efface
		à la demande suivante, si vous l'annulez ou avec votre compte.
	</li>
	<li>Écoutes : tant que la prise existe ; supprimées avec votre compte.</li>
	<li>Fichiers en attente de découpe : 7 jours au plus.</li>
	<li>Journaux techniques du serveur web : {LEGAL.accessLogRetentionDays} jours au plus.</li>
	<li>
		Sauvegardes : une copie quotidienne des données et des enregistrements est gardée hors
		du serveur, par l'éditeur, environ {LEGAL.backupRetentionDays} jours. Un contenu ou un
		compte supprimé disparaît donc des sauvegardes au bout de ce délai.
	</li>
</ul>
<p>
	À la suppression d'un compte, les contenus partagés dans un groupe (prises, commentaires,
	sessions) y restent sous le nom affiché au moment de leur dépôt, car ils font partie du
	travail commun du groupe. Vous pouvez en demander la suppression ou l'anonymisation.
</p>

<h2>Cookies et stockage local</h2>
<p>
	{LEGAL.siteName} ne dépose que des cookies strictement nécessaires à son fonctionnement,
	dispensés de consentement (article 82 de la loi Informatique et Libertés), et aucun cookie de
	mesure d'audience ni de publicité. YouTube peut déposer les siens si vous lancez une vidéo
	(voir plus haut).
</p>
<dl>
	<dt><code>band_session</code></dt>
	<dd>Maintient votre connexion. 30 jours.</dd>
	<dt><code>band_group</code></dt>
	<dd>Mémorise le groupe actif. 1 an.</dd>
	<dt><code>band_group_switched</code></dt>
	<dd>Annonce une fois le changement de groupe actif après l'ouverture d'un lien. 30 secondes.</dd>
	<dt><code>band_admin</code></dt>
	<dd>Pour les administrateurs de la plateforme seulement : maintient le mode admin. 30 minutes.</dd>
	<dt>Stockage local (IndexedDB)</dt>
	<dd>
		Copie de secours d'un enregistrement en cours, dans votre navigateur uniquement, effacée
		dès que le fichier est reçu par le serveur.
	</dd>
	<dt>Réglages d'affichage (stockage local)</dt>
	<dd>
		Vos choix d'écran : grille ou liste, place du lecteur réduit, taille du texte des
		feuilles, dernière version des nouveautés vue… Ils restent dans votre navigateur
		jusqu'à ce que vous les effaciez, et ne nous sont pas envoyés. La période regardée dans le
		calendrier n'est retenue que le temps de l'onglet.
	</dd>
</dl>

<h2>Sécurité</h2>
<p>
	Les échanges sont chiffrés (HTTPS), les mots de passe sont conservés sous forme d'empreinte
	(scrypt) et chaque fichier audio n'est servi qu'après vérification de votre session et de
	votre appartenance au groupe concerné — ou, pour un lien d'écoute public, d'un jeton
	aléatoire, qui expire au plus tard après 6 mois. Ce jeton n'est jamais conservé en clair :
	nous en gardons une empreinte, pour le reconnaître, et une version chiffrée, pour que les
	membres puissent recopier le lien.
</p>

<h2>Vos droits</h2>
<p>
	Vous disposez d'un droit d'accès, de rectification, d'effacement, de limitation,
	d'opposition et de portabilité sur vos données. Vous pouvez modifier vous-même votre pseudo,
	vos nom et prénom, votre adresse e-mail, votre photo, vos instruments et votre mot de passe depuis votre
	<a href="/profile">profil</a>, et
	supprimer vos enregistrements, publications, sessions et setlists depuis l'application.
	Pour toute autre demande (copie de vos données, suppression d'un commentaire ou du
	compte…), écrivez à <a href="mailto:{publisher.email}">{publisher.email}</a> ; une réponse vous sera apportée dans un délai d'un mois.
</p>
<p>
	Si vous estimez que vos droits ne sont pas respectés, vous pouvez adresser une réclamation à
	la CNIL (<a href="https://www.cnil.fr/fr/plaintes" rel="noopener noreferrer" target="_blank">cnil.fr/fr/plaintes</a>).
</p>
