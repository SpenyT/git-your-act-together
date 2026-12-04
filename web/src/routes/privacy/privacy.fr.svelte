<!-- Traduction française de privacy.en.svelte; garder les deux versions alignées. -->
<h1>Politique de confidentialité</h1>
<p class="meta">Dernière mise à jour&nbsp;: 3 décembre 2026</p>

<p>
	Git your act together est un planificateur d’échéances et de temps, pour les étudiants comme pour toute autre personne qui a du travail à planifier. Cette page explique ce que l’application conserve à votre sujet,
	qui aide à la faire fonctionner et comment tout supprimer. En bref&nbsp;: elle ne garde que ce dont elle a besoin pour
	planifier votre travail, elle ne vend ni ne partage jamais vos données à des fins publicitaires, et vous pouvez supprimer
	votre compte en tout temps.
</p>

<h2>Ce que nous conservons</h2>
<ul>
	<li>
		<b>Votre compte&nbsp;:</b> votre adresse e-mail. Si vous vous connectez avec Google, aussi le nom et la photo de profil que
		Google partage.
	</li>
	<li>
		<b>Ce que vous ajoutez&nbsp;:</b> vos cours, vos échéances et leurs notes, le temps que vous avez étudié, vos heures
		hebdomadaires et vos congés, les séances que vous avez déplacées et les réglages de votre minuteur.
	</li>
	<li>
		<b>Calendriers et horaires de cours importés&nbsp;:</b> seulement le nombre de minutes occupées chaque jour, le nom du
		calendrier et, pour un abonnement, son adresse, stockée chiffrée. Les titres, heures, lieux et détails des événements ne
		sont jamais conservés.
	</li>
	<li>
		<b>Un journal de sécurité&nbsp;:</b> la création ou la suppression d’un compte, et l’ajout ou le retrait d’un calendrier.
		Chaque entrée désigne le compte uniquement par un code à sens unique, jamais par votre e-mail ou l’identifiant de votre
		compte. Les entrées sont supprimées après 90 jours.
	</li>
</ul>
<p>
	L’importation de plans de cours et d’horaires passe par l’assistant IA de votre choix (comme ChatGPT ou Claude). Vous
	partagez vous-même votre syllabus ou votre horaire avec ce service, selon ses propres conditions de confidentialité.
	Cette application ne reçoit que la réponse que vous recollez et n’enregistre que ce que vous choisissez d’ajouter.
</p>

<h2>Google Agenda</h2>
<p>
	Si vous choisissez <b>Connecter Google Agenda</b>, Google vous demande d’autoriser cette application à voir deux choses&nbsp;:
	les moments où vous êtes occupé dans vos agendas (pas le contenu des événements) et le nom de vos agendas.
	L’application enregistre le nom de chaque agenda et ses minutes occupées par jour, comme pour tout calendrier importé.
	Elle ne voit ni ne conserve jamais les titres, descriptions, invités ou lieux des événements.
</p>
<p>
	Pour garder votre temps occupé à jour, l’application conserve, chiffré, l’accès que Google accorde, de sorte que seul le
	serveur de l’application peut l’utiliser. Il ne sert à rien d’autre. Retirer votre dernier agenda Google dans
	l’application, ou supprimer votre compte, rend l’accès à Google. Vous pouvez aussi le retirer vous-même en tout temps
	dans votre compte Google, sous <b>Sécurité → Vos connexions à des applications tierces</b>.
</p>
<p>
	L’utilisation et le transfert par Git your act together des informations reçues des API de Google respectent la
	<a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>,
	y compris les exigences d’utilisation limitée (Limited Use).
</p>

<h2>Chiffrement (facultatif)</h2>
<p>
	Vos données sont déjà protégées&nbsp;: elles transitent en HTTPS et sont stockées derrière des règles d’accès qui ne
	laissent que votre compte les lire. Pour ceux qui en veulent plus, il existe une couche supplémentaire. À votre première
	connexion, vous pouvez choisir d’ajouter une phrase secrète. Si vous le faites, les codes et noms de vos cours, les titres et notes de vos éléments, les noms de vos voies et de vos
	calendriers ainsi que les messages du journal des changements sont chiffrés sur votre appareil avant d’être
	enregistrés, de sorte que l’hébergeur de la base de données et les personnes qui font fonctionner cette application ne
	peuvent pas les lire. Chacun peut l’activer ou le désactiver en tout temps dans <b>Réglages → Chiffrement</b>.
</p>
<p>
	Les dates, les heures, les couleurs, la difficulté et les minutes occupées ne sont pas chiffrées, car la planification
	en a besoin. Les adresses d’abonnement aux calendriers et l’accès à Google Agenda sont conservés chiffrés avec une clé
	détenue par le serveur de l’application, et non par vous, parce que le serveur doit s’en servir pour récupérer votre
	calendrier.
</p>
<p>
	Lorsque vous l’activez, vous recevez une clé de récupération. Si vous perdez à la fois votre phrase secrète et votre clé
	de récupération, personne ne peut récupérer vos données chiffrées, nous non plus. Vous pouvez alors les supprimer et
	repartir à zéro, et votre compte reste.
</p>

<p>
	Une exception, et seulement si vous la choisissez&nbsp;: vous pouvez connecter un assistant IA (comme Claude) à votre compte dans
	<b>Réglages → Assistants connectés</b>. Il peut alors lire votre plan et, quand vous le lui demandez, modifier vos éléments,
	vos disponibilités et vos réglages. Si vous utilisez le chiffrement, l’écran d’autorisation vous demande si vous voulez
	partager une copie de votre clé avec cet assistant. Dans ce cas, le serveur de l’application conserve cette copie, scellée par une clé secrète, aussi
	longtemps que la connexion dure, et s’en sert uniquement pour lire et écrire votre texte au nom de l’assistant. Déconnecter
	l’assistant, désactiver le chiffrement ou le réinitialiser supprime la copie. Cela n’annule pas ce que l’assistant a déjà lu.
</p>

<h2>Ce que nous ne faisons pas</h2>
<ul>
	<li>Aucune publicité, aucune vente ni location de vos données.</li>
	<li>
		Aucun cookie de suivi. Les visites sont comptées avec Cloudflare Web Analytics, qui n’utilise aucun cookie et ne
		vous identifie pas. Votre navigateur conserve votre connexion, votre choix de thème clair ou sombre et votre langue, rien
		d’autre.
	</li>
	<li>
		Les journaux d’erreurs indiquent ce qui a échoué et quand, jamais qui vous êtes, votre e-mail ou les adresses de vos
		calendriers.
	</li>
	<li>
		Vos données ne sont visibles que par vous. La base de données garantit que chaque compte ne peut lire et modifier que ses
		propres lignes.
	</li>
</ul>

<h2>Qui aide à la faire fonctionner</h2>
<ul>
	<li><b>Supabase</b> stocke les données et gère la connexion. La base de données est au Canada (région de Montréal).</li>
	<li>
		<b>Cloudflare</b> diffuse le site Web. Comme tout hébergeur, il traite votre adresse IP et les détails des requêtes pour
		afficher les pages. Sur la page de connexion, Cloudflare Turnstile vérifie que vous êtes une personne, pour que personne ne
		puisse envoyer des e-mails de connexion en masse.
	</li>
	<li><b>Resend</b> envoie les e-mails de connexion&nbsp;; il reçoit donc votre adresse e-mail quand vous demandez un lien.</li>
	<li><b>Google</b> gère la connexion si vous choisissez «&nbsp;Continuer avec Google&nbsp;».</li>
	<li>
		<b>YouTube et Spotify</b> diffusent les lecteurs de musique, seulement si vous collez un lien de musique sur la page du minuteur. Leurs
		lecteurs se chargent depuis leurs serveurs, qui voient alors votre adresse IP, selon les <a href="https://www.youtube.com/t/terms" rel="noopener noreferrer">conditions d’utilisation de YouTube</a>,
		la <a href="https://policies.google.com/privacy" rel="noopener noreferrer">politique de confidentialité de Google</a> et les conditions de Spotify. Le lien reste sur votre appareil
		(la chanson de la sonnerie du minuteur est enregistrée avec vos réglages du minuteur). Si vous choisissez <b>Connecter YouTube</b>, Google vous demande d’autoriser un accès en lecture seule
		à votre compte YouTube. Votre navigateur lit le nom de vos listes de lecture sur YouTube pour vous les montrer&nbsp;; rien de cela n’arrive à nos serveurs ni n’est conservé, et vous pouvez retirer l’accès à tout moment sur <a href="https://myaccount.google.com/permissions" rel="noopener noreferrer">myaccount.google.com/permissions</a>.
	</li>
</ul>

<h2>Conservation et suppression de vos données</h2>
<p>
	Vos données restent jusqu’à ce que vous les supprimiez. Pour supprimer votre compte et tout ce qu’il contient, allez dans
	<b>Paramètres → Supprimer le compte</b>. Elles sont retirées de la base de données immédiatement&nbsp;; toute copie dans les
	sauvegardes de l’hébergeur expire selon son propre calendrier. Le journal de sécurité garde ses entrées codées jusqu’à leur
	expiration après 90 jours. Vous pouvez aussi supprimer un cours, un élément, un calendrier ou du temps d’étude en tout temps.
</p>

<h2>Vos droits</h2>
<p>
	Vous pouvez consulter et corriger vos données dans l’application, les supprimer comme indiqué ci-dessus et télécharger en
	tout temps une copie de tout ce que votre compte contient depuis <b>Paramètres → Vos données</b>. La copie est un fichier
	JSON déchiffré sur votre appareil&nbsp;: elle est donc lisible même si vous utilisez le chiffrement, et quiconque possède
	le fichier peut la lire. Pour toute autre demande, comme une question sur cette politique, écrivez à
	<a href="mailto:privacy@gityouracttogether.com">privacy@gityouracttogether.com</a>. Nous répondons dans un délai de
	30 jours.
</p>
<p>
	Si notre réponse ne vous satisfait pas, vous pouvez déposer une plainte auprès de la
	<a href="https://www.cai.gouv.qc.ca">Commission d’accès à l’information du Québec</a> ou du
	<a href="https://www.priv.gc.ca">Commissariat à la protection de la vie privée du Canada</a>.
</p>

<h2>Qui est responsable</h2>
<p>
	La personne responsable de la protection des renseignements personnels est l’exploitant de Git your act together,
	joignable à <a href="mailto:privacy@gityouracttogether.com">privacy@gityouracttogether.com</a>. Veuillez signaler les
	problèmes de sécurité à la même adresse&nbsp;; notre fichier <a href="/.well-known/security.txt">security.txt</a>
	explique comment.
</p>

<h2>Modifications</h2>
<p>
	Si cette politique change, la date en haut de la page change aussi. Les changements importants seront annoncés dans
	l’application.
</p>
<p>Voir aussi les <a href="/terms">conditions d’utilisation</a>.</p>
