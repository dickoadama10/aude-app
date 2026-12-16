# AALCGT

Site publié : [https://dickoadama10.github.io/aude-app/](https://dickoadama10.github.io/aude-app/). Un push vers `main` déclenche le déploiement GitHub Pages.

Application de gestion de l’association. L’interface se connecte directement à Supabase depuis le navigateur : aucun serveur Express ni base de données locale n’est nécessaire à l’exécution.

## Configuration Supabase

1. Créez un projet Supabase.
2. Dans **SQL Editor**, exécutez le contenu de [`supabase/schema.sql`](./supabase/schema.sql). Ce schéma crée les profils, les données de l’application et les règles RLS. Exécutez-le sur le projet destiné à cette application.
3. Dans **Project Settings → API**, copiez l’URL du projet et la clé publique **anon/publishable** dans [`supabase-config.js`](./supabase-config.js) :

   ```js
   window.AALCGT_SUPABASE_CONFIG = {
       url: 'https://VOTRE-PROJET.supabase.co',
       anonKey: 'VOTRE-CLE-PUBLIQUE',
       redirectUrl: 'https://dickoadama10.github.io/aude-app/'
   };
   ```

   La clé publique est destinée au navigateur et ne donne accès qu’aux opérations permises par RLS. N’insérez jamais une clé `service_role`, un mot de passe ou une chaîne PostgreSQL dans ce fichier.
4. Dans [`supabase-config.js`](./supabase-config.js), renseignez les URL HTTPS officielles dans `window.AALCGT_SOCIAL_LINKS` (`youtube`, `facebook`, `instagram`, `tiktok`, `whatsapp`) pour activer les icônes du pied de page et des panneaux flottant et d’en-tête. L’en-tête affiche seulement les comptes configurés; les autres icônes restent visibles mais désactivées dans le pied de page et le panneau flottant. Seules les adresses des domaines officiels correspondants sont acceptées.
5. Dans **Authentication → URL Configuration**, définissez la **Site URL** à `https://dickoadama10.github.io/aude-app/` et ajoutez `https://dickoadama10.github.io/aude-app/**` aux **Redirect URLs**. L’ancienne URL AALCGT peut rester autorisée pour préserver les liens de l’ancien site. Les courriels utilisent cette redirection fixe, même si le formulaire est ouvert localement. Si un ancien lien pointe vers `localhost`, corrigez ces URL puis utilisez **Renvoyer le lien** dans l’onglet Inscription; l’ancien courriel restera invalide.
6. Le site est publié automatiquement par GitHub Pages à chaque mise à jour de la branche `main` : [https://dickoadama10.github.io/aude-app/](https://dickoadama10.github.io/aude-app/). La connexion à Supabase requiert Internet; aucun serveur Express n’est nécessaire.

## Hiérarchie des comptes, organes et invitations

Sur une base neuve, le premier profil créé lors d’une inscription devient automatiquement **super-administrateur**; les inscriptions suivantes reçoivent le rôle **membre**. Comme l’inscription est publique, le responsable désigné doit créer son compte avant de partager le site ou le lien d’inscription : le tout premier visiteur pourrait autrement prendre le rôle initial.

Pour mettre à niveau la base Supabase existante, exécutez [`supabase/roles-hierarchy.sql`](./supabase/roles-hierarchy.sql) dans le SQL Editor. Si aucun super-administrateur n’existe, la migration promeut le plus ancien profil actif; si un super-administrateur existe déjà, elle le conserve. Elle installe aussi le déclencheur du premier compte, autorise les gestionnaires de membres à attribuer les mandats associatifs, et active ce droit pour les administrateurs existants. Relancez cette migration lors d’une mise à jour qui modifie les règles SQL; elle est transactionnelle et ne promeut pas un second super-administrateur.

Si vous devez promouvoir un compte précis plutôt que le profil actif le plus ancien, utilisez uniquement la migration ciblée [`supabase/promote-superadmin.sql`](./supabase/promote-superadmin.sql), après avoir vérifié le nom d’utilisateur. Ne lancez pas cette migration ciblée après `roles-hierarchy.sql` si un super-administrateur existe déjà.

Le rôle **super-administrateur** contrôle les accès à l’application : il nomme ou retire les administrateurs et règle leurs autorisations. Un nouvel administrateur reçoit obligatoirement la gestion des membres et des mandats; ses autres droits restent configurables. Un administrateur peut modifier les profils des membres et leur attribuer les mandats associatifs, mais ne peut ni gérer les comptes administrateurs, ni promouvoir un compte, ni modifier leurs autorisations. Les mandats de trésorier et trésorier adjoint donnent accès à la gestion de la caisse; les autres mandats ne confèrent pas automatiquement de droits d’administration.

La page **Gestion des administrateurs** permet de partager un lien d’inscription qui ouvre directement le formulaire. Après création du compte, le super-administrateur peut sélectionner le nouveau membre et lui attribuer le rôle d’administrateur. La page **Membres** permet également aux gestionnaires autorisés de partager le lien et d’attribuer les mandats associatifs. L’application ne crée pas de compte ni de mot de passe à la place du membre.

La page **Bureau** distingue les rôles d’accès numériques de l’organisation associative. L’Assemblée générale regroupe les membres; les membres du Conseil d’administration peuvent être identifiés par un mandat; les postes du Bureau incluent notamment président, vice-président, trésorier et adjoint, secrétaire et adjoint, ainsi que des missions de communication, partenariats et vie associative. La nomination à ces mandats doit respecter les statuts de l’association.

Les administrateurs ayant la permission **Paramètres de l’association** peuvent gérer les événements, les annonces et l’objectif de collecte dans **Administration → Général**. Ces contenus sont enregistrés dans `app_settings` via les politiques RLS existantes. Le tableau de bord présente les prochains rendez-vous, les dernières annonces, l’activité récente et la progression des recettes validées vers l’objectif.

## Sécurité et données

Supabase Auth gère les sessions et les mots de passe. Les tables utilisent les politiques **Row Level Security (RLS)** définies dans [`supabase/schema.sql`](./supabase/schema.sql); les contrôles d’accès ne reposent pas seulement sur l’interface JavaScript. Le répertoire partagé expose seulement les champs prévus pour l’annuaire; les autres profils complets ne sont accessibles qu’à leur propriétaire et aux gestionnaires autorisés. Les messages sont limités à leurs participants et aux rôles autorisés.

La clé anon/publishable est visible par les visiteurs du site : c’est normal. La sécurité dépend des règles RLS. Vérifiez-les avant de modifier le schéma ou de déployer. Ne publiez jamais de sauvegarde contenant des données personnelles ou des messages privés.

Aucun effacement de données distantes n’est lancé automatiquement. Pour réinitialiser un projet, vérifiez d’abord son identité et supprimez les lignes explicitement depuis Supabase. Le lien **Réinitialiser les données** dans l’application efface uniquement le stockage local du navigateur.

Les profils sont recréés lors de l’inscription des membres. Les anciens mots de passe locaux ne sont pas transférés.

## Installation et fonctionnement hors connexion

Ouvrez l’application une première fois avec Internet et connectez-vous. L’interface et ses ressources sont alors mises en cache pour pouvoir la rouvrir sans réseau. Les données déjà chargées et les modifications prises en charge (caisse, messages, groupes, opportunités, mandats et paramètres autorisés) sont conservées sur l’appareil; elles restent signalées comme « à synchroniser » jusqu’au retour d’Internet. Le bouton **Actualiser / Synchroniser** envoie les opérations en attente dans l’ordre puis recharge les données du serveur. Si le serveur refuse une opération (droits modifiés, conflit ou validation), elle reste en attente et l’application affiche l’erreur.

La connexion initiale, l’inscription, le changement de mot de passe, les exports ou restaurations de sauvegarde et le premier chargement des membres nécessitent Internet. Le cache hors ligne est local au navigateur et à l’appareil; il n’est pas chiffré par l’application. Déconnectez-vous sur un appareil partagé et protégez l’accès à celui-ci. Les autorisations sont revérifiées par Supabase à la synchronisation.

Pour installer l’application, utilisez **Installer** dans l’en-tête quand le navigateur le propose. Sur Android/ordinateur, Chrome ou Edge peuvent aussi proposer **Installer l’application** dans leur menu. Sur iPhone/iPad, ouvrez le site avec Safari, touchez **Partager**, puis **Sur l’écran d’accueil**. Une connexion HTTPS et une première visite en ligne sont nécessaires pour l’installation et la mise en cache initiale.
