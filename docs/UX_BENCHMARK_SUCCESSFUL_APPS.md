# TROC — benchmark UX des applications de référence

> Document de travail durable. Le benchmark porte sur la maniabilité, le design, la navigation, la découverte, la recherche, la qualité des fiches et la publication. Il ne porte ni sur le modèle économique ni sur l'identité métier des applications étudiées.

## Références retenues

Cette liste constitue la base de travail validée dans la reprise du 2 janvier 2027. Les trois premières références étaient déjà identifiées dans l'étude précédente ; Airbnb et Etsy ont été ajoutées comme références complémentaires. Elle ne prétend pas reconstituer mot pour mot une liste historique dont les cinq noms n'ont pas tous pu être retrouvés.

| Application | Force UX à étudier | Adaptation possible à TROC |
|---|---|---|
| Vinted | Fil de découverte visuel, cartes photo, filtres et favoris immédiatement accessibles | Cartes d'annonces plus lisibles, photos prioritaires, filtres compréhensibles et accueil qui reprend la recherche de l'utilisateur |
| Wallapop | Recherche locale, proximité, alertes et recherche visuelle | Recherche par ville/distance, alertes de recherches enregistrées, étude d'une recherche par photo |
| Depop | Identité visuelle cohérente, expérience photo/sociale et publication simple | Direction artistique reconnaissable, annonces illustrées, parcours de publication court et micro-interactions discrètes |
| Airbnb | Découverte guidée, filtres progressifs, carte et fiches très structurées | Carte facultative des annonces, fiche structurée, localisation claire, favoris organisés et comparaison de propositions |
| Etsy | Fiches riches, attributs adaptés aux catégories et création d'annonce guidée | Formulaire par étapes, champs propres à chaque catégorie, conseils photo et sauvegarde/reprise de publication |

## Principes de conception à appliquer

1. **Découvrir sans se perdre** : une entrée de recherche visible, des catégories compréhensibles et un fil éditorial aéré. Éviter une accumulation de bandeaux et de filtres sur le premier écran.
2. **Chercher sans effort** : recherche tolérante aux accents et aux variantes, filtres actifs visibles sous forme de pastilles, possibilité d'effacer un filtre sans recommencer.
3. **Voir avant de lire** : photos de bonne taille, ratio cohérent, galerie fluide, état de chargement et image de remplacement propres.
4. **Comprendre une annonce immédiatement** : titre, catégorie, ville, état/description, ce que le membre recherche, et accès évident au profil et au contact.
5. **Publier progressivement** : étapes courtes, aide contextuelle, aperçu avant publication, brouillon récupérable. Ne pas demander toutes les informations d'un coup si elles ne sont pas nécessaires à l'étape en cours.
6. **Garder le contrôle** : favoris, recherches enregistrées, alertes réglables, historique/reprise de navigation.
7. **Rendre SWAP compréhensible** : distinguer visuellement échange direct à deux et chaîne circulaire à trois ou quatre participants, initiateur compris. Toujours montrer clairement qui donne quoi et qui reçoit quoi.
8. **Soigner les détails** : zones tactiles confortables, libellés avec icônes (pas des icônes seules pour les destinations principales), états vides utiles, animations courtes désactivables et sons discrets désactivables.

## Garde-fous d'identité TROC

- Conserver l'identité premium marocaine contemporaine déjà engagée : vert profond et terre cuite/rouge nuancé, fond minéral chaud, texte brun profond #352A24.
- Pas de clichés décoratifs, mosquées, monuments ou zellige.
- Ne pas copier l'interface d'une application : extraire un principe, le redessiner dans le système visuel TROC.
- Préserver les fonctions métier : troc sans argent ni jetons internes ; échange direct à deux ; échange circulaire à trois ou quatre participants maximum ; prêts contre service distincts.

## État existant à ne pas refaire

État relevé dans le dépôt au 2 janvier 2027 ; chaque point doit être revérifié dans le code avant toute modification fonctionnelle.

- Le thème Flutter centralisé existe déjà dans `mobile/lib/src/troc_theme.dart` : palette minérale, brun #352A24, vert profond, terre cuite, cartes et navigation Material 3.
- La marque et les sons sont déjà séparés dans `troc_mark.dart` et `troc_sound.dart`.
- Le dépôt contient un écran de démonstration distinct `mobile/lib/src/demo_screen.dart`, avec données fictives, recherche accent-insensitive, catégories, quatre destinations de démo et micro-interactions photo.
- Les favoris persistants et les recherches enregistrées/alertes ont déjà été développés dans les lots précédents ; ne pas les réimplémenter. Vérifier leur intégration réelle avant de retoucher leur présentation.
- Les brouillons sont dans la PR #11, pas encore fusionnée au moment de la rédaction. Le workflow associé a été contrôlé avec succès le 2 janvier 2027 (tests serveur, intégration PostgreSQL isolée, analyse/tests Flutter, APK de démo et image Docker). La PR doit encore être examinée pour son état de fusion et sa compatibilité avec le `main` actuel.
- La recherche par photo n'est pas établie comme fonctionnalité disponible : la traiter comme une étude/évolution, pas comme un acquis.

## Ordre de travail recommandé

### Lot A — Audit écran par écran (sans changer le code)
Comparer l'application membre et la démo aux cinq références sur : accueil, navigation, recherche, résultats, fiche annonce, galerie photo, publication, favoris, alertes, profil et SWAP. Pour chaque écran, noter : acquis, friction observée, amélioration proposée, coût/risque et test d'acceptation.

### Lot B — Corrections UX à faible risque
Après audit : hiérarchie de l'accueil, libellés et accès, lisibilité des cartes, filtres actifs, états vides/chargement/erreur, cohérence des boutons et tailles tactiles. Ne pas refaire les fonctions déjà opérationnelles.

### Lot C — Publication et découverte avancées
Finaliser les brouillons après revue de la PR #11 ; améliorer le formulaire de publication ; étudier recherche par photo et carte sans imposer ces fonctions à tous les utilisateurs.

### Lot D — SWAP et qualité de parcours
Rendre le parcours direct/circulaire plus explicite, avec visualisation de la chaîne, récapitulatif des engagements et confirmation claire de chaque participant. Ne pas changer les règles métier.

## Critères de validation de chaque lot

- Aucun acquis supprimé ou dupliqué.
- Parcours testé sur Android en conditions de petit écran.
- Analyse Flutter, tests Flutter et tests serveur verts.
- APK de démonstration produite et vérifiée quand l'interface mobile change.
- Aucun changement direct de `main`, aucune migration ni aucun déploiement de production sans validation explicite.
