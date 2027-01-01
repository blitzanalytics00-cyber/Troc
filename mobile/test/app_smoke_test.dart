import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:troc_mobile/main.dart';

void main() {
  testWidgets('blocks production configuration when the official API URL is missing', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: ApiSetupScreen(requireConfiguredApi: true)));
    expect(find.text('Configuration du serveur indisponible'), findsOneWidget);
    expect(find.text('Adresse du serveur TROC (HTTPS)'), findsNothing);
    expect(find.text('Se connecter'), findsNothing);
    expect(find.text('Découvrir la démonstration'), findsOneWidget);
  });

  testWidgets('shows the TROC sign-in screen in development mode', (tester) async {
    await tester.pumpWidget(const TrocApp());
    expect(find.text('TROC'), findsOneWidget);
    expect(find.text('Se connecter'), findsOneWidget);
    expect(find.text('Adresse e-mail'), findsOneWidget);
    expect(find.text('Découvrir la démonstration'), findsOneWidget);
  });

  testWidgets('opens offline demo and verifies SWAP and exchange safeguards without an API URL', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: ApiSetupScreen(requireConfiguredApi: true)));
    await tester.tap(find.text('Découvrir la démonstration'));
    await tester.pumpAndSettle();
    expect(find.text('DÉMONSTRATION — données fictives, aucune opération réelle'), findsOneWidget);
    Future<void> scrollToVisible(Finder target) async {
      for (var attempt = 0; attempt < 12 && target.evaluate().isEmpty; attempt++) {
        await tester.drag(find.byType(ListView).first, const Offset(0, -420));
        await tester.pumpAndSettle();
      }
      expect(target, findsOneWidget);
    }

    for (final listingKey in [
      'listing-photo-Vélo urbain',
      'listing-photo-Machine à café',
      'listing-photo-Cours de guitare',
      'listing-photo-Caftan marocain brodé',
    ]) {
      await scrollToVisible(find.byKey(ValueKey(listingKey)));
    }
    await scrollToVisible(
      find.text('Photographies : Unsplash et Pexels (illustrations de démonstration).'),
    );
    await tester.drag(find.byType(ListView).first, const Offset(0, 1800));
    await tester.pumpAndSettle();
    await tester.tap(find.text('SWAP').last);
    await tester.pumpAndSettle();
    expect(find.text('Découvrir SWAP'), findsOneWidget);
    expect(find.textContaining('Maximum : 4 participants, initiateur compris.'), findsOneWidget);
    expect(find.text('Chaîne à cinq'), findsNothing);
    await scrollToVisible(find.text('Chaîne circulaire · 4 personnes'));
    expect(find.text('Chaîne circulaire · 4 personnes'), findsOneWidget);
    final fourPersonOption = find.text('Chaîne circulaire · 4 personnes');
    final circularJourneyCard = find.ancestor(of: fourPersonOption, matching: find.byType(InkWell)).first;
    await tester.ensureVisible(fourPersonOption);
    await tester.pumpAndSettle();
    await tester.tap(circularJourneyCard);
    await tester.pumpAndSettle();
    expect(find.text('SWAP CIRCULAIRE'), findsOneWidget);
    expect(find.text('4 participants'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Accord individuel'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Préparation coordonnée'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Remise des biens'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Confirmation finale'), findsOneWidget);
    await tester.tap(find.text('Terminer'));
    await tester.pumpAndSettle();
    expect(find.text('Parcours terminé'), findsOneWidget);
    await tester.tap(find.text('Fermer'));
    await tester.pumpAndSettle();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Échanges').last);
    await tester.pumpAndSettle();
    await scrollToVisible(find.text('Frais de l’opération'));
    expect(find.text('Frais de l’opération'), findsOneWidget);
    expect(find.textContaining('Une chaîne n’est validée qu’après le consentement de tous.'), findsOneWidget);
  });

  
  testWidgets('parcourt aussi le SWAP direct à deux et la chaîne circulaire à trois', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: ApiSetupScreen(requireConfiguredApi: true)));
    await tester.tap(find.text('Découvrir la démonstration'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('SWAP').last);
    await tester.pumpAndSettle();

    final direct = find.text('Échange à deux');
    await tester.ensureVisible(direct);
    await tester.pumpAndSettle();
    await tester.tap(direct);
    await tester.pumpAndSettle();
    expect(find.text('SWAP DIRECT'), findsOneWidget);
    expect(find.text('2 participants').last, findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Accord des deux membres'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Préparation du rendez-vous'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Remise des biens'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Confirmation finale'), findsOneWidget);
    await tester.tap(find.text('Terminer'));
    await tester.pumpAndSettle();
    expect(find.text('Parcours terminé'), findsOneWidget);
    await tester.tap(find.text('Fermer'));
    await tester.pumpAndSettle();
    await tester.pumpAndSettle();

    final three = find.text('Chaîne à trois');
    await tester.ensureVisible(three);
    await tester.pumpAndSettle();
    await tester.tap(three);
    await tester.pumpAndSettle();
    expect(find.text('SWAP CIRCULAIRE'), findsOneWidget);
    expect(find.text('3 participants').last, findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Accord individuel'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Préparation coordonnée'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Remise des biens'), findsOneWidget);
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Confirmation finale'), findsOneWidget);
    await tester.tap(find.text('Terminer'));
    await tester.pumpAndSettle();
    expect(find.text('Parcours terminé'), findsOneWidget);
  });

  testWidgets('searches and filters fictional listings in the demo', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: ApiSetupScreen(requireConfiguredApi: true)));
    await tester.tap(find.text('Découvrir la démonstration'));
    await tester.pumpAndSettle();

    final search = find.byKey(const ValueKey('demo-search-field'));
    expect(search, findsOneWidget);
    Future<void> showText(String value) async {
      tester.testTextInput.hide();
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text(value),
        220,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text(value), findsOneWidget);
    }
    Future<void> backToSearchAndFilters() async {
      tester.testTextInput.hide();
      await tester.pumpAndSettle();
      await tester.drag(find.byType(ListView).first, const Offset(0, 1200));
      await tester.pumpAndSettle();
    }

    await tester.tap(search);
    await tester.enterText(search, 'velo');
    await tester.pumpAndSettle();
    await showText('1 résultat(s)');
    await showText('Vélo urbain');
    expect(find.text('Machine à café'), findsNothing);

    await backToSearchAndFilters();
    await tester.tap(search);
    await tester.enterText(search, 'annonce inexistante');
    await tester.pumpAndSettle();
    await showText('0 résultat(s)');
    await showText('Aucune annonce ne correspond à cette recherche.');

    await backToSearchAndFilters();
    await tester.ensureVisible(search);
    await tester.tap(search);
    await tester.enterText(search, '');
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await backToSearchAndFilters();
    await showText('Objets');
    await tester.tap(find.text('Objets'));
    await tester.pumpAndSettle();
    await showText('2 résultat(s)');
    await showText('Vélo urbain');
    await showText('Machine à café');
    expect(find.text('Caftan marocain brodé'), findsNothing);

    await backToSearchAndFilters();
    await showText('Mode');
    await tester.tap(find.text('Mode'));
    await tester.pumpAndSettle();
    await showText('1 résultat(s)');
    await showText('Caftan marocain brodé');
    expect(find.text('Vélo urbain'), findsNothing);

    await backToSearchAndFilters();
    await showText('Services');
    await tester.tap(find.text('Services'));
    await tester.pumpAndSettle();
    await showText('1 résultat(s)');
    await showText('Cours de guitare');
    expect(find.text('Caftan marocain brodé'), findsNothing);

    await backToSearchAndFilters();
    await showText('Tout');
    await tester.tap(find.text('Tout'));
    await tester.pumpAndSettle();
    await showText('4 résultat(s)');
    await showText('Vélo urbain');
    await showText('Machine à café');
    expect(find.text('Cours de guitare'), findsOneWidget);
    expect(find.text('Caftan marocain brodé'), findsOneWidget);
  });
}
