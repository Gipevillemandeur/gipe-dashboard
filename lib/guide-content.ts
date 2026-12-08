/*
 * Guide de passation — contenu d'origine.
 *
 * Chaque section peut être modifiée par le Président depuis
 * la page « Guide de passation » : le texte modifié est alors
 * enregistré dans Supabase (table gipe_guide_sections) et
 * remplace celui-ci. « Revenir au texte d'origine » efface
 * la version modifiée et réaffiche ce texte.
 *
 * Mise en forme possible dans les textes :
 *   ## Sous-titre
 *   - élément de liste
 *   1. étape numérotée
 *   **texte en gras**
 *   > encadré « bon à savoir »
 *   ! encadré « attention »
 *   (ligne vide = nouveau paragraphe)
 */

export type GuideSectionDefinition = {
  slug: string;
  title: string;
  summary: string;
  presidentOnly: boolean;
  body: string;
};

export const GUIDE_SECTIONS: GuideSectionDefinition[] = [
  {
    slug: 'bienvenue',
    title: 'Bienvenue',
    summary: 'À quoi sert ce dashboard et comment lire ce guide.',
    presidentOnly: false,
    body: `Bienvenue dans le centre de gestion du **GIPE Villemandeur** (Groupement Indépendant de Parents d’Élèves du collège Lucie Aubrac).

Ce dashboard réunit tout ce dont le bureau a besoin au quotidien : les classes et les conseils de classe, les réunions, les adhérents, la trésorerie, l’agenda, le site internet et les documents du Google Drive.

## Qui voit quoi ?
- Chaque membre du bureau a un **poste** (Président, Trésorier, Secrétaire…) et chaque poste donne accès à certaines rubriques du menu.
- Pour chaque rubrique, le poste a un niveau : **Aucun** (la rubrique n’apparaît pas), **Voir** (consultation seulement, badge « Lecture seule ») ou **Modifier**.
- Le **Président** a accès à tout, et il est le seul à pouvoir clôturer l’année et modifier ce guide.
- Les droits se règlent dans **Configuration → Membres du bureau**.

## Comment utiliser ce guide
- Le **calendrier de l’année** dit quoi faire et quand.
- Une **fiche par rubrique** explique les gestes courants et les pièges à éviter.
- La section **Le jour de la passation** sert au moment de transmettre le bureau.
- En cas de souci, regarde d’abord la section **Dépannage**.

> Ce guide est vivant : le Président peut modifier chaque section avec le bouton « Modifier ». N’hésite pas à le compléter avec ton expérience pour le bureau suivant.`,
  },
  {
    slug: 'calendrier',
    title: 'Le calendrier de l’année',
    summary: 'Ce qu’il faut faire, mois par mois.',
    presidentOnly: false,
    body: `## Septembre — rentrée
1. Vérifier en haut du tableau de bord que la bonne **année scolaire** est active (elle est créée au moment de la clôture de l’année précédente).
2. Récupérer auprès du collège le **listing des élèves** (fichier Excel) et l’importer : **Configuration → Importer le listing collège**.
3. Vérifier la **direction du collège** : Configuration → Direction (l’import n’y touche jamais).
4. Lancer la campagne d’**adhésions** : chaque cotisation payée s’enregistre dans Adhérents.
5. Mettre à jour le **site internet** (actualités de rentrée, agenda, documents).

## Avant chaque trimestre — conseils de classe
1. Créer les réunions des conseils de classe dans l’**Agenda** en cochant « Instances ».
2. **Générer les codes** des classes : Configuration → Préparation conseil de classe → Génération des codes.
3. Transmettre à chaque parent délégué le code de sa classe.
4. Après les conseils, **effacer les codes** pour que l’app ne soit plus accessible jusqu’au trimestre suivant.

## Toute l’année
- Saisir les **recettes et dépenses** dans la Trésorerie au fil de l’eau.
- Après chaque réunion, ouvrir la réunion dans **Scolarité → Instances** pour écrire le compte rendu et joindre les documents.
- Ranger les documents de l’association dans **Docs Drive**.

## Fin d’année (juin / juillet)
1. Vérifier que toutes les adhésions et toutes les opérations de trésorerie sont saisies.
2. Rédiger le **bilan moral** et les perspectives.
3. **Clôturer l’année** (Président) : voir la section « La clôture d’année ».
4. Vérifier dans Docs Drive que le dossier **Archives → année** contient bien le bilan, les listes et les instances.`,
  },
  {
    slug: 'scolarite',
    title: 'Scolarité : classes, conseils et instances',
    summary: 'Vue des classes, codes des conseils, réunions et comptes rendus.',
    presidentOnly: false,
    body: `## Vue des classes
- **Scolarité → Vue des classes** montre les classes de l’année, avec leurs élèves et leurs professeurs, tels qu’ils viennent du dernier import du collège.
- Si aucune classe n’apparaît, c’est que le listing n’a pas encore été importé pour l’année.

## L’app des conseils de classe
- Les parents délégués préparent le conseil depuis **l’app des conseils de classe** : ils choisissent leur classe et tapent le **code** fourni par le GIPE.
- Le compte rendu qu’ils remplissent est envoyé en PDF à **contact@gipevillemandeur.com**.
- Sécurité : après **3 codes faux**, l’appareil est bloqué pour cette classe. Il se débloque dès que le GIPE **change le code** de la classe (Configuration → Préparation conseil de classe → Génération des codes → régénérer le code de cette classe).
- La **classe TEST** (code 1234) sert à faire des essais ; elle n’est jamais bloquée.

## Le questionnaire des parents (avant les conseils)
- **Scolarité → Questionnaire parents** remplace le Google Form « Préparation conseil de classe ».
- **Créer** : choisir le point de départ (**modèle « conseil de classe »**, **questionnaire vierge** pour un autre sujet comme la cantine, ou **copie** d’un questionnaire existant), un titre, une **date de début** et, si on veut, une **date de fin**. Il est d’abord en **brouillon** (les parents ne le voient pas).
- **Dupliquer** (sur chaque questionnaire) : prépare un nouveau questionnaire avec les mêmes questions ; il reste à changer le titre et les dates. **Les réponses ne sont jamais copiées.**
- Les questions « Nom de l’élève » et « Classe » peuvent être supprimées (ex. sondage anonyme), mais sans « Classe » les réponses ne peuvent pas être envoyées aux parents du conseil.
- **Questions** : modifier les intitulés, ajouter, supprimer, monter/descendre une question. « Afficher seulement si » permet de faire comme dans Google Form (ex. « Souhaitez-vous adhérer ? » seulement si le parent n’est pas adhérent).
- **Ouvrir** puis **Copier le lien** : coller le lien dans un message aux parents (e-mail, Pronote, WhatsApp…). Les parents répondent **sans compte**, depuis leur téléphone.
- **Bilan** : pour chaque question à choix, les pourcentages de **tout le collège** puis **classe par classe**, sans nom d’élève (pratique pour le conseil d’administration ou la direction). **Tableur du bilan** le télécharge pour Excel.
- **Réponses** : nombre de réponses par classe, synthèse (pourcentages et remarques) et réponses une par une. Une réponse en double se supprime. **Tableur** télécharge toutes les réponses (s’ouvre dans Excel).
- Les parents peuvent répondre **du jour de début au jour de fin inclus** : avant, ils voient « ouvrira le … » ; après, le questionnaire se ferme tout seul (« Terminé »). On peut aussi le **Fermer** à la main.
- **Supprimer** : une fois les remarques envoyées aux parents du conseil, supprimer le questionnaire. Tout est effacé (questions, réponses, historique des envois) : **rien n’est gardé en archive**. Un message prévient s’il reste des classes pas encore envoyées.
- À la clôture de l’année, les questionnaires restants sont supprimés aussi.
- Les noms des élèves sont réservés aux parents délégués : en séance, tout reste anonyme.

## Envoyer le code et les remarques aux parents du conseil
- **Configuration → Préparation conseil de classe → Parents délégués**.
- **Date et parents** : pour chaque classe, noter la **date et l’heure du conseil** (elles apparaissent dans l’e-mail aux parents et dans la liste envoyée au collège), puis choisir 1 ou 2 parents dans la liste des volontaires (adhérents qui ont coché les conseils de classe) ou les saisir à la main (nom, e-mail, téléphone).
- Choisir le questionnaire dont il faut joindre les remarques, puis **« Envoyer remarques + code »** (une classe) ou **« Envoyer à toutes les classes »**.
- Chaque parent reçoit : le **code** de la classe, le **lien de l’app des conseils**, la **synthèse** (pourcentages de la classe, avec entre parenthèses ceux de **tout le collège** pour comparer), les **remarques avec le nom de l’élève** et la liste des **parents à rappeler**.
- Penser à **générer les codes avant** l’envoi (un triangle orange signale une classe sans code ou un parent sans e-mail).
- Le dernier envoi s’affiche sous chaque classe. Les e-mails comptent dans la limite de 90 par jour.
- **Envoyer la liste au collège** : un seul e-mail au collège (secrétariat, direction…) avec le tableau « classe → parents qui viennent au conseil ». Les classes sans parent sont signalées. On peut ajouter les e-mails et téléphones des parents (case à cocher) et recevoir une copie. Les adresses du collège sont mémorisées pour la fois suivante.

## Instances (réunions)
- Une réunion se crée depuis l’**Agenda** en cochant la case « Instances » : elle apparaît alors dans **Scolarité → Instances**.
- En ouvrant une réunion, on peut écrire le **résumé / compte rendu** et joindre des **documents** (50 Mo maximum par fichier).
- Les réunions des **années clôturées** sont archivées dans le Drive et ne sont plus modifiables.

> Le tableau de bord affiche les prochaines réunions et dates de l’agenda dans « Événements à venir » : un clic sur une réunion l’ouvre directement.`,
  },
  {
    slug: 'adherents',
    title: 'Adhérents',
    summary: 'Enregistrer les adhésions et les cotisations.',
    presidentOnly: false,
    body: `## Principe
- On n’enregistre **que les adhésions payées**.
- Une adhésion = un parent adhérent + ses enfants (avec leur classe) + le paiement.

## Enregistrer une adhésion
1. Cocher **« Renouvellement »** en haut si la famille était déjà adhérente : la recherche par nom pré-remplit alors la famille.
2. Vérifier ou compléter le parent et les enfants.
3. Indiquer le paiement (montant, date, moyen de paiement, n° de chèque le cas échéant).
4. Enregistrer.

## Ce que le dashboard fait tout seul
- La cotisation reçue crée automatiquement une **recette « Adhésions »** dans la Trésorerie (et la met à jour si on modifie l’adhésion). Inutile de la saisir deux fois.
- Il refuse les **doublons** : un même parent ne peut pas adhérer deux fois la même année.
- Il prévient si un enfant est **déjà rattaché à une autre adhésion** (l’autre parent, par exemple) : on peut alors confirmer.

## Les tableaux en bas de page
- **Parents volontaires pour les conseils de classe** : classe par classe, qui peut y aller. Vert = un parent de la classe, orange = seulement un volontaire « toutes classes », rouge = personne.
- **Conseil d’administration** : les membres du CA, ceux du bureau en premier et surlignés en rose.

## Les e-mails (bouton « E-mails »)
- **Message** : un message à tous les adhérents, au CA, au bureau, aux volontaires des conseils ou aux parents d’une classe. « Bonjour Prénom, » est ajouté tout seul. Toujours faire « M’envoyer un test » avant.
- **Reçus** : le reçu d’adhésion, à cocher adhérent par adhérent. Rien ne part sans un clic, et la date d’envoi est notée.
- **Historique** : ce qui a été envoyé, et le bouton « Reprendre l’envoi » si le quota du jour a coupé un envoi.

> L’envoi gratuit est limité à 90 e-mails par jour. Au-delà, le reste attend le lendemain dans l’Historique.

## Les contacts Gmail (bouton « Contacts Gmail »)
- Chaque adhérent enregistré (à la main ou par l’import HelloAsso) est ajouté **tout seul** aux contacts Gmail du compte du GIPE (contact@gipevillemandeur.com).
- Il est rangé dans le groupe **« Adhérents GIPE »** et dans le groupe de la classe de **chacun** de ses enfants (« GIPE – 6A », « GIPE – 4C »…).
- **Jamais de doublon** : un contact déjà présent (même e-mail, ou déjà relié l’an dernier) est réutilisé et mis à jour.
- Dans Gmail, taper « Adhérents GIPE » ou « GIPE – 6A » dans **Cci** pour écrire à tout le groupe (en Cci, les familles ne voient pas les adresses des autres).
- Le bouton **« Contacts Gmail »** montre combien d’adhérents sont dans Gmail ; **« Envoyer vers Gmail »** rattrape ceux qui manquent, **« Tout renvoyer »** remet tout à jour (après un changement de classes, par exemple).
- À la **clôture**, les groupes de l’année sont supprimés ; les **contacts restent** dans Gmail.`,
  },
  {
    slug: 'tresorerie',
    title: 'Trésorerie',
    summary: 'Compte bancaire, caisse, recettes, dépenses et justificatifs.',
    presidentOnly: false,
    body: `## Deux comptes : la banque et la caisse
- Chaque opération est rattachée au **compte bancaire** ou à la **caisse** (les espèces).
- Le compte se choisit tout seul selon le mode de paiement (espèces → caisse, chèque reçu → chèques à remettre, paiement en ligne → HelloAsso à recevoir), et reste modifiable.
- En haut de la page : les **soldes de départ**, les recettes, les dépenses et le **solde actuel**, avec le détail banque / caisse.
- Trois onglets : **Toutes les opérations**, **Compte bancaire** et **Journal de caisse**. Les deux derniers montrent le solde après chaque ligne, comme un relevé.

## Saisir une opération
- **Recette** ou **Dépense** : date, montant, catégorie, mode de paiement, compte, libellé. Le type n’est jamais pré-sélectionné, pour éviter les erreurs.
- **Caisse ↔ banque** : pour un dépôt d’espèces à la banque, ou un retrait d’espèces pour la caisse. Ce n’est **ni une recette ni une dépense** : l’argent change seulement de place, le résultat de l’année ne bouge pas.
- Les cotisations des adhérents arrivent **automatiquement** (catégorie « Adhésions ») : en espèces dans la caisse, sinon à la banque.

## Les chèques à remettre
- Une recette payée **par chèque** (y compris une cotisation saisie dans Adhérents) arrive d’abord dans **Chèques à remettre** : elle ne compte pas encore sur le compte bancaire.
- Le jour du dépôt à la banque : onglet **Chèques à remettre**, cocher les chèques déposés, indiquer la **date de remise**, puis **« Remis en banque »**. Ils passent alors sur le compte bancaire à cette date.
- **Remises effectuées** : chaque remise (date, nombre de chèques, total) pour pointer avec le relevé bancaire. Une remise faite par erreur peut être annulée.
- **Chèque impayé** : supprimer l’opération (ou, pour une cotisation, modifier l’adhésion dans Adhérents).

! L’année ne peut pas être clôturée tant qu’il reste des chèques à remettre.

## HelloAsso
- Le bouton **HelloAsso** (en haut de la Trésorerie) lit les paiements faits sur HelloAsso et les classe :
  - **Nouveaux** : l’adhésion est créée dans Adhérents (parent, enfants, classes, conseils) et la cotisation arrive en trésorerie ;
  - **Déjà saisis** : la famille est déjà dans le dashboard, le paiement y est simplement **relié** (aucun doublon) ;
  - **À vérifier** : classe non reconnue, famille déjà payée par chèque, recette saisie à la main… Choisir quoi faire ; sans choix, la ligne revient au prochain import.
- Rien n’est enregistré avant **« Importer »**, et chaque paiement HelloAsso n’est importé **qu’une seule fois**, même si on clique chaque semaine.
- Un **don** ou un billet HelloAsso devient une simple recette.

## HelloAsso à recevoir
- Comme les chèques : un paiement HelloAsso n’est sur le compte bancaire qu’une fois **versé par HelloAsso** (quelques jours plus tard).
- Onglet **HelloAsso à recevoir** : quand HelloAsso a déjà versé l’argent, le dashboard le dit (« HelloAsso a versé l’argent le … ») ; vérifier sur le relevé puis cliquer **« Versement reçu »**.
- Pour les autres : les cocher, indiquer la date du virement HelloAsso, puis **« Versement reçu »**.

! L’année ne peut pas être clôturée tant qu’il reste des paiements HelloAsso à recevoir.

! Ne jamais saisir en recette le **virement groupé** de HelloAsso : les paiements sont déjà comptés un par un. Cliquer seulement « Versement reçu ».

## Les justificatifs
- Le **trombone 📎** sur la ligne d’une opération permet de joindre la photo du ticket ou la facture (PDF ou photo, 30 Mo maximum).
- Le fichier est rangé directement dans le Google Drive : **Justificatifs → année**, avec un nom clair (date – type – libellé – montant). Il ne prend aucune place dans Supabase.
- L’icône verte ouvre le justificatif ; la croix le retire (il part dans la corbeille du Drive).
- À la clôture, le dossier de l’année rejoint **Archives → année → Trésorerie → Justificatifs**. Les justificatifs n’apparaissent pas dans le bilan.

## Fin d’année
- Le solde de la banque et celui de la caisse deviennent les **soldes de départ** de l’année suivante.
- Le bilan et l’Excel indiquent la répartition banque / caisse ; l’Excel contient aussi le journal de chaque compte.

> Astuce : saisir les opérations au fil de l’eau, avec le relevé bancaire et le journal de caisse à côté.`,
  },
  {
    slug: 'agenda-site',
    title: 'Agenda et site internet',
    summary: 'L’agenda interne du bureau et le site public.',
    presidentOnly: false,
    body: `## Agenda interne
- L’**Agenda** sert au bureau : réunions, permanences, événements.
- Cocher **« Instances »** crée en plus la réunion dans Scolarité → Instances (pour le compte rendu et les documents).
- Un événement peut aussi être **publié sur le site internet**.
- Chaque nuit, les **événements passés sont supprimés** de l’agenda (et du site) : les réunions, elles, restent dans Instances.

## Site internet
Dans **Site internet**, on gère ce que voient les parents sur le site du GIPE :
- **Actualités** : les nouvelles de l’association.
- **Agenda** : les dates à venir.
- **Documents** : les documents à télécharger.
- **Alerte** : un bandeau d’information important.
- **Paramètres** : les informations générales du site.`,
  },
  {
    slug: 'drive',
    title: 'Docs Drive',
    summary: 'Les documents de l’association dans Google Drive.',
    presidentOnly: false,
    body: `- **Docs Drive** affiche le Google Drive de l’association : on peut ouvrir, télécharger, importer des fichiers et créer des dossiers.
- Les Google Docs / Sheets / Slides se téléchargent convertis en Word / Excel / PowerPoint.
- **Supprimer** envoie l’élément dans la **corbeille** de Google Drive : il reste récupérable pendant 30 jours depuis drive.google.com.
- Le dossier **Archives** reçoit chaque année, à la clôture, un sous-dossier (par exemple « 2026-2027 ») avec le bilan, les listes et les instances.

! Ne jamais supprimer ni renommer le dossier « Script ne pas toucher » : il contient le script d’archivage de fin d’année. Le dossier « Archives » peut être déplacé ou renommé, mais pas supprimé.

> En haut de la page, la ligne « Relié au compte… » indique quel compte Google est utilisé. Seul le Président peut le changer ou le reconnecter.`,
  },
  {
    slug: 'facebook',
    title: 'Facebook',
    summary: 'Publier et programmer sur la Page Facebook du GIPE.',
    presidentOnly: false,
    body: `La rubrique **Facebook** publie directement sur la **Page Facebook** du GIPE, sans ouvrir Facebook.

## Publier
- Écrire le texte, ajouter **une photo** si besoin (elle est réduite automatiquement), puis **« Publier sur Facebook »**.
- Pour plus tard : choisir **« Programmer »**, la date et l’heure (au moins 10 minutes après maintenant, au plus 6 mois).
- Les publications programmées apparaissent dans **« Programmées »** : le bouton **Annuler** les supprime avant leur départ.
- **« Dernières publications »** montre les 10 dernières, avec les réactions, commentaires et partages.

## Depuis l’Agenda et les Actualités
- Dans l’**Agenda**, le bouton **Facebook** d’un événement prépare une publication (titre, date, heure, lieu, description, photo) : on la relit puis on publie ou on programme.
- Dans **Site internet → Actualités**, après avoir publié une **nouvelle** actualité, la question **« Publier aussi sur Facebook ? »** s’affiche : **Non** (site seulement), **Oui** (publiée tout de suite) ou **Programmer…**.

! Facebook ne permet plus de créer de vrais « Événements Facebook » depuis un autre site : un événement de l’agenda part comme une publication.

> Un album de plusieurs photos se fait directement sur Facebook.`,
  },
  {
    slug: 'configuration',
    title: 'Configuration',
    summary: 'Import du collège, classes et codes, direction, membres du bureau.',
    presidentOnly: false,
    body: `## Importer le listing du collège
- Le collège fournit chaque année un fichier Excel des élèves (et parfois des équipes pédagogiques).
- Le dashboard affiche d’abord un **aperçu** : vérifier les classes et le nombre d’élèves avant de valider.
- L’import remplace les élèves, les classes et les équipes de l’année active. Il ne touche **jamais** aux codes ni à la direction.

## Préparation conseil de classe : les codes
- **Générer les codes** : crée un code pour chaque classe (avant les conseils).
- **Régénérer** le code d’une seule classe : en cas de code perdu ou d’appareil bloqué.
- **Effacer tous les codes** : après les conseils du trimestre.
- La classe **TEST** garde toujours le code 1234.

## Historique des modifications
- **Configuration → Historique** montre **toutes** les modifications faites par les membres du bureau (pas seulement les 4 du tableau de bord), jour par jour.
- Filtres : **Personne** (ex. Trésorier), **Rubrique** (ex. Trésorerie) et **Rechercher** (un nom, un mot…). « Voir les plus anciennes » remonte plus loin.
- Le journal garde **6 mois** ; chacun n’y voit que les rubriques auxquelles il a accès.

## Direction
- La liste de la direction (nom + fonction) apparaît sur les comptes rendus des conseils.
- Elle se gère **uniquement ici**, et se trie toute seule : principal(e), adjoint(e), CPE, puis les autres.

## Membres du bureau
- Chaque poste a ses **droits**. Pour chaque rubrique (Trésorerie, Adhérents, Scolarité, Agenda, Site internet, Docs Drive, Facebook), choisir **Aucun · Voir · Modifier**, puis **Enregistrer**.
- **Voir** = la personne consulte tout (opérations, justificatifs, fiches…) mais ne peut rien ajouter, modifier ni supprimer.
- Le bouton **« Tout en lecture »** met « Voir » partout où il y avait « Aucun » (les « Modifier » sont gardés) et coche le tableau de bord.
- Tableau de bord, Configuration et Membres du bureau restent de simples cases à cocher.
- Pour donner accès à quelqu’un : l’ajouter sur son poste avec son adresse e-mail, puis cliquer sur **« Inviter / Envoyer l’accès »** ; il reçoit un e-mail pour créer son mot de passe.
- Le compte **SUPER ADMIN** est un accès de secours : il ne peut pas être modifié ni supprimé.`,
  },
  {
    slug: 'cloture',
    title: 'La clôture d’année',
    summary: 'Fermer l’année, produire le bilan et tout archiver.',
    presidentOnly: false,
    body: `La clôture se fait en fin d’année scolaire, par le **Président** uniquement, depuis **Configuration**.

## Avant de clôturer
- Toutes les adhésions et toutes les opérations de trésorerie sont saisies.
- Les comptes rendus des réunions de l’année sont écrits.

## Pendant la clôture
1. Le dashboard affiche un **aperçu** : adhésions, finances, instances de l’année.
2. Écrire le **bilan moral**, les **perspectives** et les notes. Laissés vides, le PDF contiendra des lignes pour écrire à la main.
3. Indiquer la **nouvelle année scolaire** (par exemple 2027-2028).
4. Cocher la confirmation et valider.

## Ce qui est produit
- Un **bilan annuel en PDF** et un **fichier Excel** des listes.
- Un dossier **Archives → année** dans le Drive : bilan, Adhérents, Trésorerie, Instances (fiches et documents des réunions).
- Les **groupes de contacts Gmail** de l’année (« Adhérents GIPE », « GIPE – 6A »…) sont supprimés ; les contacts restent dans Gmail.
- La nouvelle année démarre avec le **solde** de l’année clôturée.

## Le ménage automatique
Une fois l’archivage terminé, le dashboard fait le ménage dans Supabase (la base gratuite a une place limitée) :
- les **documents des réunions** de l’année clôturée sont retirés de Supabase : ils sont dans le Drive ;
- on garde l’année en cours et les **2 dernières années clôturées** ; les années plus anciennes (adhérents, enfants, trésorerie, réunions, classes) sont retirées de Supabase.
- Tout reste consultable dans **Docs Drive → Archives**.

! Action définitive : une année clôturée ne peut plus être modifiée.`,
  },
  {
    slug: 'passation',
    title: 'Le jour de la passation',
    summary: 'Transmettre le bureau au suivant, étape par étape.',
    presidentOnly: false,
    body: `## Pour le bureau qui part
1. Faire la **clôture d’année** si ce n’est pas déjà fait (ou s’assurer que le prochain bureau sait la faire).
2. Dans **Configuration → Membres du bureau**, ajouter les nouveaux membres sur leurs postes et les **inviter**.
3. Vérifier avec chaque nouveau membre qu’il arrive à se connecter et voit les bonnes rubriques.
4. Retirer les accès des membres qui quittent le bureau.
5. Transmettre au nouveau Président les **accès techniques** (voir la partie technique de ce guide, visible par le Président).
6. **Facebook** : nommer le nouveau Président **administrateur de la Page** Facebook et de l’**application Meta** (developers.facebook.com → l’application → Rôles de l’application). Il clique ensuite sur **« Reconnecter Facebook »** dans la rubrique Facebook. L’ancien Président peut alors être retiré.

## Pour le nouveau bureau
1. Accepter l’invitation reçue par e-mail et créer son mot de passe.
2. Lire ce guide, en particulier le **calendrier de l’année**.
3. Faire un essai dans la **classe TEST** (code 1234) pour comprendre l’app des conseils.

> Conseil : faire la passation ensemble, devant le dashboard, en reprenant ce guide section par section.`,
  },
  {
    slug: 'depannage',
    title: 'Dépannage',
    summary: 'Les problèmes courants et leurs solutions.',
    presidentOnly: false,
    body: `## « Le lien d’invitation ne marche pas »
- Les liens d’invitation expirent. Renvoyer l’accès avec le bouton « Inviter / Envoyer l’accès » dans Configuration → Membres du bureau.
- Vérifier aussi les courriers indésirables.

## « Un parent est bloqué dans l’app des conseils »
- Après 3 codes faux, l’appareil est bloqué pour la classe. **Régénérer le code** de la classe (Configuration → Préparation conseil de classe → Génération des codes) et lui transmettre le nouveau code.

## « Questionnaire : Lance d’abord migration_questionnaire_v1.sql »
- Le fichier SQL n’a pas été lancé : l’ouvrir dans Supabase → SQL Editor, coller, **Run**.

## « Un parent dit que le lien du questionnaire ne marche pas »
- Vérifier que le questionnaire est **ouvert** (Scolarité → Questionnaire parents). En brouillon ou fermé, le parent voit « Ce questionnaire est fermé ».

## « Docs Drive affiche : Google Drive n’est pas connecté »
- Le Président clique sur **« Connecter Google Drive »** et se connecte avec le compte Google de l’association.

## « Contacts Gmail : le dashboard n’a pas le droit de gérer les contacts »
- Le Président clique sur **« Reconnecter Google »** dans Docs Drive et accepte **toutes** les autorisations (Drive **et** Contacts).

## « Je ne vois pas une rubrique du menu »
- Ton poste n’a pas ce droit : demander au Président de le régler dans Configuration → Membres du bureau.

## « Je vois la rubrique mais il n’y a aucun bouton pour ajouter ou modifier »
- Le badge **« Lecture seule »** est affiché : ton poste est réglé sur « Voir ». Demander au Président de passer la rubrique sur « Modifier ».

## « Aucune classe n’apparaît »
- Le listing du collège n’a pas encore été importé pour l’année active.

## « La page affiche une erreur »
- Recharger la page. Si l’erreur continue, faire une capture d’écran et prévenir le Président.`,
  },
  {
    slug: 'technique',
    title: 'Partie technique',
    summary: 'Comment le dashboard fonctionne et comment le mettre à jour.',
    presidentOnly: true,
    body: `Cette section n’est visible que par le Président.

## Les briques du dashboard
- **GitHub** : le code du dashboard (dépôt gipe-dashboard) et celui de l’app des conseils (dépôt appconseils).
- **Vercel** : héberge le dashboard sur **admin.gipevillemandeur.com**. Chaque modification envoyée sur GitHub est mise en ligne automatiquement en quelques minutes.
- **Supabase** : la base de données (classes, adhérents, trésorerie…), les comptes de connexion, les e-mails d’invitation et les fichiers des réunions.
- **Google** : le Drive de l’association, la connexion Google (projet Google Cloud) et le **script d’archivage** (Apps Script « script dashboard », dans le dossier « Script ne pas toucher »).
- **Resend** : envoie par e-mail les PDF des comptes rendus des conseils de classe.

## Réglages de Vercel (Settings → Environment Variables)
Ne jamais les montrer ni les copier dans un document partagé :
- NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY : accès à Supabase.
- GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET : connexion Google (Drive et contacts Gmail). Dans Google Cloud, les API **Google Drive** et **People API** doivent être activées.
- GOOGLE_DRIVE_APPS_SCRIPT_URL, GOOGLE_DRIVE_APPS_SCRIPT_TOKEN : script d’archivage.
- RESEND_API_KEY, CONSEILS_FROM_EMAIL, CONSEILS_ALLOWED_ORIGIN : app des conseils.
- CRON_SECRET : nettoyage automatique de l’agenda chaque nuit.
- FACEBOOK_APP_ID, FACEBOOK_APP_SECRET (et FACEBOOK_CONFIG_ID si l’application en a une) : publication sur la Page Facebook.
- HELLOASSO_CLIENT_ID, HELLOASSO_CLIENT_SECRET : import des paiements HelloAsso (HelloAsso → Intégrations et API). HELLOASSO_ORGANIZATION_SLUG seulement si l’adresse HelloAsso de l’association change.

## Facebook
- L’**application Meta** « GIPE Dashboard » se gère sur **developers.facebook.com** (compte Facebook du Président).
- Adresse de retour déclarée dans l’application : **https://admin.gipevillemandeur.com/api/facebook/callback**
- La connexion à la Page dépend du compte Facebook de la personne qui a cliqué sur « Connecter Facebook » : si elle change son mot de passe ou n’est plus administratrice de la Page, il faut **reconnecter**.

## Réglages du script d’archivage (Apps Script → Paramètres du projet → Propriétés du script)
- GIPE_ARCHIVES_FOLDER_ID : identifiant du dossier « Archives » du Drive.
- GIPE_DRIVE_TOKEN : doit être identique à GOOGLE_DRIVE_APPS_SCRIPT_TOKEN dans Vercel.

## Installer une mise à jour du code
1. S’il y a un fichier **.sql**, le lancer d’abord dans **Supabase → SQL Editor** (Run, puis vérifier « Success »).
2. Faire **clic droit → Extraire tout** sur le zip (ne jamais déposer les fichiers depuis le zip ouvert).
3. Sur GitHub : **Add file → Upload files**, glisser les **dossiers** (app, lib, supabase…), puis **Commit changes**.
4. Attendre que Vercel affiche « Ready », puis tester.

! Si des fichiers « page (1).tsx », « route (2).ts »… apparaissent à la racine du dépôt GitHub, c’est qu’ils ont été envoyés hors de leurs dossiers : les supprimer et renvoyer les dossiers.`,
  },
  {
    slug: 'comptes',
    title: 'Comptes et accès à transmettre',
    summary: 'La liste des comptes à transmettre au prochain Président.',
    presidentOnly: true,
    body: `Cette section n’est visible que par le Président. **Ne jamais y écrire de mot de passe** : seulement où et comment trouver les accès.

## À transmettre au prochain Président
- **Compte Google de l’association** (Drive, script d’archivage, projet Google Cloud) : adresse : à compléter.
- **GitHub** (organisation Gipevillemandeur) : propriétaire actuel : à compléter.
- **Vercel** (hébergement) : propriétaire actuel : à compléter.
- **Supabase** (base de données) : propriétaire actuel : à compléter.
- **Resend** (envoi d’e-mails) : propriétaire actuel : à compléter.
- **Page Facebook** et **application Meta** (developers.facebook.com) : administrateurs actuels : à compléter.
- **HelloAsso** (adhésions en ligne) : comptes administrateurs : à compléter.
- **Nom de domaine gipevillemandeur.com** : chez quel hébergeur, date de renouvellement : à compléter.
- **Boîte e-mail contact@gipevillemandeur.com** : à compléter.

## Bonnes pratiques
- Utiliser autant que possible des comptes **au nom de l’association** (et pas des comptes personnels), pour que la passation se résume à changer un mot de passe.
- Ajouter le nouveau Président comme **propriétaire** sur GitHub, Vercel et Supabase **avant** de retirer l’ancien.
- Changer les mots de passe partagés après la passation.

> Clique sur « Modifier » pour remplacer les « à compléter » par les vraies informations.`,
  },
];

export function getGuideSection(slug: string) {
  return GUIDE_SECTIONS.find((section) => section.slug === slug) || null;
}
