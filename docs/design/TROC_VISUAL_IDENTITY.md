# TROC — identité visuelle mobile

## Intention

Une identité marocaine contemporaine, urbaine et chaleureuse. Elle évoque la rencontre, la circulation et la seconde vie des objets par la matière, la lumière, le rythme et les usages — jamais par une illustration folklorique.

Exclusions non négociables : aucun zellige, aucune mosquée, aucun monument, aucun cliché folklorique.

## Palette officielle — première version

| Rôle | Nom | Hex |
|---|---|---|
| Fond principal | Craie chaude | #F5F1E8 |
| Surface | Papier ivoire | #FFFDFA |
| Surface secondaire | Pierre | #D8CFC1 |
| Texte principal | Encre végétale | #202720 |
| Texte secondaire | Gris minéral assombri | #66645D |
| Couleur de marque principale | Vert profond | #244B3F |
| Accent humain | Argile | #B9654B |
| Accent secondaire | Oxyde profond | #934B3B |
| Surface verte douce | Sauge pâle | #E5EDE7 |
| Traits et séparateurs | Sable minéral | #E6DED2 |

Le vert profond et la terre cuite sont les deux seules couleurs de marque. Le vert porte les actions principales et les repères de marque ; la terre cuite apporte l'accent humain. L'oxyde profond sert uniquement aux accents lisibles et aux états qui le nécessitent. Aucun bleu, cobalt ou bleu pétrole dans l'interface. Les fonds demeurent lumineux et chauds.

## Typographie

Première intégration : police sans-serif système (Roboto sur Android), sans téléchargement distant ni dépendance réseau. Hiérarchie nette, titres denses mais lisibles, corps de texte aéré. Une police de marque dédiée pourra être évaluée après validation sur appareils réels et vérification de sa licence.

## Formes et composants

- Courbes souples et tracés continus inspirés du mouvement et de la rencontre.
- Cartes sobres, surfaces ivoire, bordures minérales fines, ombres limitées.
- Boutons principaux vert profond, actions secondaires contour pierre.
- Rayon de référence : 14 px pour les contrôles, 18 px pour les cartes, 24 px pour les grands panneaux.
- Icônes fonctionnelles, simples et cohérentes ; pas de motifs décoratifs patrimoniaux.
- Animations courtes et discrètes ; les sons restent originaux, optionnels et désactivables.

## Signature

Le signe existant TrocMark — deux trajectoires qui se répondent et se rejoignent — est conservé comme base propriétaire abstraite. Aucun symbole architectural ou motif traditionnel n'est ajouté.

## Principes d'expérience

1. La découverte des objets et des personnes doit rester immédiate.
2. Le SWAP et les chaînes de 3 ou 4 participants doivent être compréhensibles visuellement sans transformer l'écran en schéma complexe.
3. Les prêts gratuits et les prêts contre service restent des parcours distincts.
4. Les états importants (proposé, accepté, en cours, terminé) doivent être reconnaissables sans dépendre uniquement de la couleur.
5. Contraste, lisibilité, zones tactiles et adaptation aux petits écrans priment sur l'effet décoratif.

## Règle de validation de la palette

La validation visuelle doit contrôler chaque écran, composant, état, icône, illustration et écran de lancement. Toute occurrence de bleu héritée d'un ancien thème est à supprimer ou à remplacer par un neutre chaud, le vert profond, la terre cuite ou l'oxyde selon le rôle et le contraste. Les textes fins ne doivent pas être posés en terre cuite claire sur fond clair.

## Portée de cette première livraison

Cette première passe pose les tokens Flutter et aligne les accents principaux de la démonstration. Elle ne prétend pas encore refondre chaque écran ni constituer une validation finale de l'identité. Les écrans d'authentification, de découverte, de SWAP, d'échange et de prêt seront harmonisés par étapes et testés sur Android.
