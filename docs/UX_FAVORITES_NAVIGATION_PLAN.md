# TROC — plan de maniabilité mobile

## Base de travail et garde-fous

- Dépôt : `blitzanalytics00-cyber/Troc`.
- Base auditée : `main`, commit `969ccf1c1af5bf42c40d510f70fb5c585e71f054`.
- Branche de travail isolée : `feature/favorites-foundation`.
- Archive de référence conservée dans la bibliothèque ChatGPT : `TROC_MAIN_REFERENCE_2026-12-25.zip`.
- Aucun changement sur `main`, aucune migration exécutée, aucun accès ou déploiement en production.
- Les échanges restent sans argent ni jetons. Échange direct à 2 personnes ; échange circulaire limité à 3 ou 4 participants, initiateur compris. Les prêts contre service, prêts gratuits et dons restent des parcours distincts.

## Constat vérifié sur le client mobile

La navigation actuelle expose huit destinations : Annonces, Mes échanges, Mes annonces, Mes prêts, Prêts gratuits, Mes dons, Alertes et Suggestions. Elle surcharge la barre basse et disperse les parcours liés à l'activité d'un membre.

Le client Flutter contient les appels pour les annonces, échanges, prêts, prêts gratuits, dons, notifications et suggestions. Il contient également le feedback privé sur les suggestions (intéressé, pas intéressé, masquer une annonce).

## Capacités déjà présentes côté serveur

- Messagerie privée par échange, avec lecture, notifications et accusés de lecture : migrations 015 et 016 et routes `/api/v1/exchanges/:id/messages`.
- Profils publics et modification du profil.
- Signalement d'annonces ou de membres, blocage et déblocage.
- Feedback privé sur les suggestions SWAP.

Attention : le serveur possède la messagerie, mais le client mobile `api_client.dart` ne fournit pas encore les méthodes de messagerie. Le feedback SWAP n'est pas une note ou une évaluation publique d'un membre.

## Fonctionnalités non trouvées dans le parcours mobile actuel

- Favoris d'annonces persistants.
- Recherches enregistrées et alertes de nouvelles annonces correspondantes.
- Intégration mobile de la messagerie déjà présente côté serveur.
- Évaluations publiques de membres après un échange.

L'absence a été constatée dans les routes et le client consultés ; elle ne doit pas être extrapolée à d'autres systèmes non inspectés.

## Organisation cible proposée

1. **Découvrir** : annonces, recherche, filtres et suggestions directes/circulaires.
2. **Favoris** : annonces sauvegardées et, dans une étape ultérieure, recherches sauvegardées.
3. **Publier** : accès central à la création d'annonce.
4. **Activité** : échanges et conversations, prêts contre service, prêts gratuits, dons et notifications.
5. **Profil** : profil public/privé, mes annonces, paramètres et sécurité du compte.

Les notifications doivent rester accessibles depuis l'en-tête, avec compteur non lu, même lorsqu'elles sont également visibles dans Activité.

## Ordre d'implémentation

1. Ajouter les favoris persistants de bout en bout (migration additive, repository PostgreSQL et mémoire, routes authentifiées, client Flutter, contrôles d'accès et tests). Ne jamais exécuter la migration sur la base de production pendant cette phase.
2. Ajouter l'accès aux messages dans le client mobile en réutilisant les routes et tables existantes ; ne pas recréer la messagerie serveur.
3. Regrouper les huit destinations en cinq espaces sans retirer les fonctions existantes. Les prêts et dons restent identifiables comme parcours distincts dans Activité.
4. Ajouter les recherches enregistrées et leurs alertes après les favoris.
5. Étudier ensuite les évaluations publiques, en séparant clairement la réputation d'un membre du feedback privé sur les suggestions.

## Critères de validation

- Les fonctions existantes restent accessibles.
- Les favoris sont privés à leur propriétaire, persistants et limités aux annonces visibles et publiées.
- Les contrôles serveur empêchent de sauvegarder ses propres annonces si cette règle est retenue.
- Tests serveur, tests de contrat Flutter, analyse Flutter et build APK réussis avant toute proposition de fusion.
- Aucune fusion dans `main` tant que les vérifications ne sont pas vertes.
