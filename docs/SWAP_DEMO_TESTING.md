# Validation du parcours SWAP de démonstration

Cette validation couvre les parcours circulaires à trois et quatre participants dans l'application Flutter.

## Exécution locale

Depuis le dossier `mobile` :

```bash
flutter pub get
flutter analyze --no-fatal-infos --no-fatal-warnings
flutter test
flutter build apk --debug
```

## Contrôles attendus

- Le parcours à trois participants et celui à quatre participants sont accessibles depuis l'écran SWAP.
- Chaque parcours comporte cinq étapes et atteint l'écran de confirmation finale.
- Les tests désactivent les sons afin de rester déterministes en environnement automatisé.
- La compilation produit l'APK de démonstration Android debug ; elle ne constitue pas une version signée pour publication.

Aucune migration de base de données, aucun déploiement et aucune modification de `main` ne sont requis pour ces contrôles.
