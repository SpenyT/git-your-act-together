<!-- Traduction française de privacy.en.svelte; garder les deux versions alignées. -->
<h1>Politique de confidentialité</h1>
<p class="meta">Dernière mise à jour : 29 novembre 2026</p>

<p>
	Git your act together est un planificateur d’études. Cette page explique ce que l’application conserve à votre sujet,
	qui aide à la faire fonctionner et comment tout supprimer. En bref : elle ne garde que ce dont elle a besoin pour
	planifier vos études, elle ne vend ni ne partage jamais vos données à des fins publicitaires, et vous pouvez supprimer
	votre compte en tout temps.
</p>

<h2>Ce que nous conservons</h2>
<ul>
	<li>
		<b>Votre compte :</b> votre adresse courriel. Si vous vous connectez avec Google, aussi le nom et la photo de profil que
		Google partage.
	</li>
	<li>
		<b>Ce que vous ajoutez :</b> vos cours, vos échéances et leurs notes, le temps que vous avez étudié, vos heures
		hebdomadaires et vos congés, les séances que vous avez déplacées et les réglages de votre minuteur.
	</li>
	<li>
		<b>Calendriers et horaires de cours importés :</b> seulement le nombre de minutes occupées chaque jour, le nom du
		calendrier et, pour un abonnement, son adresse, stockée chiffrée. Les titres, heures, lieux et détails des événements ne
		sont jamais conservés.
	</li>
	<li>
		<b>Un journal de sécurité :</b> la création ou la suppression d’un compte, et l’ajout ou le retrait d’un calendrier.
		Chaque entrée désigne le compte uniquement par un code à sens unique, jamais par votre courriel ou l’identifiant de votre
		compte. Les entrées sont supprimées après 90 jours.
	</li>
</ul>
<p>
	L’importation de plans de cours et d’horaires passe par l’assistant IA de votre choix (comme ChatGPT ou Claude). Vous
	partagez vous-même votre plan de cours ou votre horaire avec ce service, selon ses propres conditions de confidentialité.
	Cette application ne reçoit que la réponse que vous recollez et n’enregistre que ce que vous choisissez d’ajouter.
</p>

<h2>Ce que nous ne faisons pas</h2>
<ul>
	<li>Aucune publicité, aucune vente ni location de vos données.</li>
	<li>
		Aucun témoin (cookie) de suivi. Les visites sont comptées avec Cloudflare Web Analytics, qui n’utilise aucun témoin et ne
		vous identifie pas. Votre navigateur conserve votre connexion, votre choix de thème clair ou sombre et votre langue, rien
		d’autre.
	</li>
	<li>
		Les journaux d’erreurs indiquent ce qui a échoué et quand, jamais qui vous êtes, votre courriel ou les adresses de vos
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
		puisse envoyer des courriels de connexion en masse.
	</li>
	<li><b>Resend</b> envoie les courriels de connexion; il reçoit donc votre adresse courriel quand vous demandez un lien.</li>
	<li><b>Google</b> gère la connexion si vous choisissez « Continuer avec Google ».</li>
</ul>

<h2>Conservation et suppression de vos données</h2>
<p>
	Vos données restent jusqu’à ce que vous les supprimiez. Pour supprimer votre compte et tout ce qu’il contient, allez dans
	<b>Paramètres → Supprimer le compte</b>. Elles sont retirées de la base de données immédiatement; toute copie dans les
	sauvegardes de l’hébergeur expire selon son propre calendrier. Le journal de sécurité garde ses entrées codées jusqu’à leur
	expiration après 90 jours. Vous pouvez aussi supprimer un cours, un élément, un calendrier ou du temps d’étude en tout temps.
</p>

<h2>Vos droits</h2>
<p>
	Vous pouvez consulter et corriger vos données dans l’application, et les supprimer comme indiqué ci-dessus. Pour toute autre
	demande, comme une copie de vos données ou une question sur cette politique, écrivez à
	<a href="mailto:privacy@gityouracttogether.com">privacy@gityouracttogether.com</a>.
</p>

<h2>Modifications</h2>
<p>
	Si cette politique change, la date en haut de la page change aussi. Les changements importants seront annoncés dans
	l’application.
</p>
<p>Voir aussi les <a href="/terms">conditions d’utilisation</a>.</p>
