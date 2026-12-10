<!-- Traduction française de assistants.en.svelte; garder les deux versions alignées. -->
<h1>Connecter un assistant IA</h1>
<p class="meta">Dernière mise à jour&nbsp;: 3 décembre 2026</p>

<p>
	Git your act together peut se connecter à Claude, et à tout autre assistant qui prend en charge les serveurs MCP distants, pour que vous puissiez parler de votre plan dans une conversation et laisser l’assistant le modifier à
	votre place. Vous gardez la main&nbsp;: vous autorisez chaque connexion et vous pouvez la couper en tout temps.
</p>

<h2>À quoi cela sert</h2>
<p>
	Demandez sur quoi travailler aujourd’hui, à quoi ressemblent les deux prochaines semaines, ou ce qui ne tient plus avant son échéance. Demandez-lui d’ajouter les échéances d’un syllabus, de noter le temps travaillé, de
	changer vos heures de la semaine ou vos jours de congé, ou de ranger un cours. Il utilise le même planificateur que l’application&nbsp;: ce qu’il vous dit correspond donc à ce que vous voyez.
</p>

<h2>Le connecter</h2>
<ol class="steps">
	<li>Dans Claude, ouvrez les réglages des connecteurs et ajoutez un connecteur personnalisé.</li>
	<li>Collez cette adresse&nbsp;: <code>https://gityouracttogether.com/mcp</code></li>
	<li>Connectez-vous à Git your act together si on vous le demande, vérifiez le nom et l’adresse sur l’écran d’autorisation, puis choisissez <b>Autoriser</b>.</li>
	<li>Posez une question, par exemple «&nbsp;Sur quoi dois-je travailler aujourd’hui&nbsp;?&nbsp;»</li>
</ol>
<p>Les autres assistants qui se connectent par OAuth utilisent la même adresse.</p>

<h2>Ce qu’il peut faire</h2>
<p>
	<b>Lire&nbsp;:</b> le plan du jour, les jours à venir, vos cours et vos éléments, ainsi que vos réglages de planification (heures de la semaine, jours de congé, minuteur d’étude noms de vos calendriers importés et disposition de votre page Aujourd’hui).
</p>
<p>
	<b>Modifier, quand vous le demandez&nbsp;:</b> ajouter des cours et des éléments, modifier ou archiver un élément (échéance, estimation, notes, terminé), noter du temps travaillé, régler vos heures de la semaine et vos jours de congé
	ponctuels, régler le minuteur d’étude, renommer un cours, changer sa couleur ou l’archiver, et activer ou désactiver le temps occupé d’un calendrier importé, et réorganiser, redimensionner ou masquer les cartes de votre page Aujourd’hui, sur ordinateur et sur téléphone. Après une modification, il vous dit si quelque chose ne tient plus.
</p>
<p>
	<b>Il ne peut pas&nbsp;:</b> rien supprimer, modifier votre compte, votre adresse e-mail ou votre chiffrement, lire les adresses d’abonnement de vos calendriers, ni connecter de nouveaux calendriers. Chaque modification qu’il fait
	est inscrite dans votre journal des changements, avec le nom de l’assistant.
</p>

<h2>À essayer</h2>
<ul class="tries">
	<li>«&nbsp;Sur quoi dois-je travailler aujourd’hui&nbsp;?&nbsp;»</li>
	<li>«&nbsp;Y a-t-il quelque chose qui ne tient pas avant son échéance&nbsp;?&nbsp;»</li>
	<li>«&nbsp;Ajoute ces échéances de mon syllabus&nbsp;: …&nbsp;»</li>
	<li>«&nbsp;J’ai étudié 90 minutes en calcul cet après-midi. Note-les.&nbsp;»</li>
	<li>«&nbsp;Je ne peux travailler qu’une heure vendredi, et je suis en congé le 24.&nbsp;»</li>
	<li>«&nbsp;Reporte le rapport de laboratoire de BIO 201 à mardi prochain, à midi.&nbsp;»</li>
</ul>

<h2>Si vous utilisez le chiffrement</h2>
<p>
	Quand le chiffrement de bout en bout est activé, l’écran d’autorisation vous demande si vous voulez partager une copie de votre clé avec l’assistant. Sinon, il voit encore les dates, les heures et les minutes occupées, mais pas
	vos titres, vos notes ni vos noms. Si vous la partagez, le serveur de l’application conserve cette copie, scellée par une clé secrète, uniquement tant que la connexion dure. Les détails figurent dans la
	<a href="/privacy">politique de confidentialité</a>.
</p>

<h2>Déconnecter</h2>
<p>
	Ouvrez <b>Réglages → Assistants connectés</b> et choisissez <b>Déconnecter</b>. L’assistant cesse aussitôt de fonctionner et toute copie de votre clé est supprimée. Cela n’annule pas ce que l’assistant a déjà lu.
</p>

<h2>Des questions</h2>
<p>Écrivez à <a href="mailto:privacy@gityouracttogether.com">privacy@gityouracttogether.com</a>.</p>

<style>
	/* the document shell resets list markers and paragraph gaps; this page needs them */
	p + p,
	.steps + p {
		margin-top: 12px;
	}
	.steps,
	.tries {
		margin: 0 0 4px;
		padding-left: 22px;
	}
	.steps {
		list-style: decimal;
	}
	.tries {
		list-style: disc;
	}
</style>
