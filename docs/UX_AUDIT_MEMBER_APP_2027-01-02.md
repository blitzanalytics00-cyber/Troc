# TROC — audit UX de l'application membre

Date de l'audit : 2 janvier 2027  
Base examinée : `main` avant intégration des brouillons — `5af79b9699b22b937305beff7fa622cfd0d0886d` ; `main` actuel après fusion — `fd30037d27f54222c1ca3e907dfbcb9612cc92e9`  
Périmètre : lecture du code Flutter existant, sans modification de l'application.

## 1. Navigation générale

### Acquis constatés
La navigation principale utilise bien cinq espaces :
1. Découvrir
2. Favoris
3. Publier
4. Activité
5. Profil

Le troisième espace ouvre directement le parcours de publication. Activité regroupe plusieurs sous-parcours par des boutons de type ChoiceChip : échanges, prêts contre service, prêts gratuits, dons, notifications et suggestions SWAP.

### Frictions observées dans le code
- Les six sous-parcours d'Activité sont présentés sous forme de pastilles horizontales qui peuvent devenir encombrantes sur un petit écran.
- Le libellé principal « Profil » ouvre actuellement la vue « Mes annonces » (sélection de `_tab = 2`) ; l'écran ne présente donc pas encore clairement un véritable espace profil dans le code examiné.
- Les notifications sont regroupées avec les recherches sauvegardées, ce qui est fonctionnel mais peut rendre les deux notions moins faciles à distinguer.

### Piste
Garder les cinq destinations principales, mais clarifier Activité avec des sous-sections mieux hiérarchisées et donner à Profil un vrai contenu de compte (identité publique, paramètres, sécurité), sans retirer « Mes annonces ».

## 2. Découvrir et rechercher

### Acquis constatés
- Recherche par ville et catégorie.
- Filtre par mode : échange, don gratuit, prêt contre service, prêt gratuit.
- Bouton explicite pour lancer la recherche.
- Enregistrement de la recherche avec alertes.
- Accès à la création d'un échange circulaire de 3 à 4 participants.
- Les favoris peuvent être ajoutés depuis les résultats.

### Frictions observées
- Ville et catégorie occupent deux champs séparés ; la recherche est donc plus longue qu'une entrée unifiée.
- Le filtre de mode est toujours visible, même lorsqu'il n'est pas utilisé.
- Les résultats sont actuellement des cartes textuelles avec une icône générique : le code de `_listingResults()` ne met pas en avant de photo d'annonce.
- Le résumé d'une annonce peut prendre plusieurs lignes, mais la hiérarchie titre / besoin recherché / localisation / mode reste limitée.

### Pistes inspirées du benchmark
- Vinted : rendre le fil et les critères actifs plus faciles à parcourir.
- Wallapop : renforcer la dimension locale et les alertes, déjà amorcées par ville et recherches sauvegardées.
- Depop : donner plus de place à la photo principale et à l'identité visuelle des annonces.
- Airbnb : envisager une carte en complément des résultats, sans l'imposer.
- Etsy : afficher des attributs adaptés à la catégorie plutôt qu'une fiche identique pour tout.

### Priorité
**Très haute** : améliorer les cartes de résultats pour qu'elles présentent d'abord la photo (si les métadonnées photo sont disponibles dans la réponse), le titre, le mode, la ville et le besoin recherché. Vérifier le contrat API et les routes photo avant d'implémenter ; ne pas lancer une requête photo indépendante pour chaque carte sans stratégie de chargement/pagination.

## 3. Fiche d'annonce

### Acquis constatés
La fiche présente titre, mode, type, catégorie, ville, valeur indicative éventuelle, description, besoin recherché pour un échange, service attendu pour un prêt contre service et explication des règles propres au don/prêt gratuit.

Les actions proposées dépendent du mode : proposer un échange, demander un don, demander un prêt gratuit ou un prêt contre service.

### Frictions observées
- Le contenu est présenté dans une feuille modale textuelle ; aucune galerie photo n'est affichée dans le code de `_showListing()` examiné.
- Les informations sur le membre propriétaire et un accès direct à son profil ne sont pas visibles dans ce parcours.
- Le besoin recherché mérite une mise en évidence visuelle, car c'est une donnée centrale pour juger la pertinence d'un troc.

### Pistes
Créer une fiche plus visuelle avec galerie, bloc « Ce que je propose », bloc « Ce que je recherche », localisation et accès au profil public. Préserver les actions distinctes selon le mode de l'annonce.

## 4. Publication et gestion des annonces

### Acquis constatés
Le formulaire distingue quatre modes : échange, don gratuit, prêt contre service, prêt gratuit. Il adapte certains champs au mode choisi et valide les informations avant envoi.

La PR #11 ajoute le statut brouillon, la reprise et la publication explicite. Au contrôle du 2 janvier 2027, le workflow GitHub associé au commit `b6ff80f4c7d2133763024ba61122edac8fe6f66c` est terminé avec succès sur ses trois jobs : analyse/tests Flutter et APK démo ; tests serveur, intégration PostgreSQL isolée et manifeste ; build du conteneur. La PR #11 a ensuite été marquée prête à être examinée puis fusionnée dans `main` le 2 janvier 2027 : merge commit `fd30037d27f54222c1ca3e907dfbcb9612cc92e9`. Les brouillons sont désormais intégrés à `main`. La limite reste : les champs obligatoires doivent être remplis avant l'enregistrement du brouillon.

### Frictions observées
- Le formulaire est un long formulaire vertical dans une seule boîte de dialogue.
- L'utilisateur doit remplir les champs obligatoires avant d'enregistrer un brouillon dans cette première version.
- La liste « Mes annonces » est textuelle et les actions de gestion sont regroupées dans un menu.

### Pistes
S'inspirer d'Etsy : étapes courtes et progression claire (mode, photos, détails, recherche souhaitée, aperçu). S'inspirer de Depop : publier rapidement sans surcharger. Conserver les validations métier et la limite documentée des brouillons jusqu'à une évolution distincte.

## 5. Favoris et recherches sauvegardées

### Acquis constatés
- Favoris persistants disponibles via API et interface.
- Ajout/retrait depuis les résultats.
- Recherches sauvegardées avec activation/désactivation des alertes et suppression.
- Notifications pour les nouvelles annonces correspondant aux recherches sauvegardées.

### Frictions observées
- Le panneau Favoris affiche une liste textuelle avec icône générique, sans photo visible dans le code examiné.
- Les recherches sauvegardées apparaissent sous les notifications dans le même espace ; elles gagneraient à être séparées visuellement.

### Pistes
Adopter des miniatures cohérentes avec les cartes de découverte et séparer nettement « Notifications » et « Recherches suivies ». Ne pas réimplémenter le backend ni les fonctions déjà présentes.

## 6. SWAP et activité

### Acquis constatés
- Les suggestions distinguent échanges directs et chaînes circulaires.
- Le détail d'une suggestion affiche annonces, score et raisons de correspondance.
- La création circulaire limite le choix à 3 ou 4 participants, initiateur inclus.
- Le parcours d'échange expose consentement des participants, disponibilité collective, remise, confirmation de réception, contestation et confirmation finale.
- Les échanges à plus de deux participants disposent d'une représentation textuelle de la chaîne et des destinataires.

### Frictions observées
- Les cartes de suggestion utilisent une icône générique et un résumé textuel ; elles ne rendent pas encore la chaîne visuellement évidente au premier coup d'œil.
- Les participants sont représentés par des identifiants raccourcis dans la chaîne ; une identité de profil lisible serait préférable si les données publiques correspondantes sont accessibles.
- Les états successifs sont riches en informations et actions ; leur hiérarchie doit être testée sur petit écran pour éviter une carte trop longue.

### Pistes
Créer une visualisation de chaîne en étapes, avec pour chaque participant : annonce donnée, destinataire, statut d'accord et statut de remise. Utiliser les photos d'annonce si disponibles. Ne jamais modifier les règles de SWAP ni suggérer qu'une chaîne de plus de quatre personnes est possible.

## 7. Ordre d'exécution recommandé

| Priorité | Travail | Risque | Dépendances |
|---|---|---|---|
| P0 | Vérifier les contrats des photos et identifier la meilleure source de miniature | Faible à moyen | API et routes photo |
| P1 | Cartes de résultats avec photo, titre, ville, mode et besoin recherché | Moyen | P0 |
| P1 | Fiche d'annonce visuelle avec galerie et profil public | Moyen | API photos et profil |
| P1 | Véritable espace Profil, en conservant Mes annonces | Moyen | Routes profil existantes |
| P2 | Clarifier les sous-sections Activité et séparer alertes/recherches | Faible | État de navigation |
| P2 | Formulaire de publication guidé en étapes | Moyen | Fonction brouillon maintenant fusionnée ; amélioration UX indépendante |
| P2 | Vue graphique des chaînes SWAP | Moyen | Données de correspondance et contrats existants |

## 8. Règles de réalisation

- Travailler dans une branche isolée ; ne pas modifier directement `main`.
- Vérifier les réponses API et les métadonnées photo avant tout changement de widgets.
- Préserver les favoris, recherches sauvegardées, alertes, messagerie et parcours de prêts/dons.
- Aucun argent ni jeton interne dans les échanges.
- Échange direct à deux ; échange circulaire de trois ou quatre participants maximum, initiateur inclus.
- Pas de migration, accès ou déploiement Neon en production.
- Pour chaque lot mobile : tests Flutter, analyse Flutter, APK démo et vérification visuelle sur petit écran.
