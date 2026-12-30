import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/src/demo_screen.dart';
import '../lib/src/troc_sound.dart';

Future<void> openSwapTab(WidgetTester tester) async {
  await tester.pumpWidget(const MaterialApp(home: TrocDemoScreen()));
  await tester.pumpAndSettle();
  await tester.tap(find.text('SWAP').last);
  await tester.pumpAndSettle();
}

Future<void> advanceToFinalStep(WidgetTester tester) async {
  for (var index = 0; index < 4; index++) {
    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
  }
}

void main() {
  setUp(() {
    TrocSound.enabled = false;
  });

  testWidgets('le parcours SWAP circulaire à trois participants comporte cinq étapes',
      (tester) async {
    tester.view.physicalSize = const Size(900, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await openSwapTab(tester);
    await tester.tap(find.text('Chaîne à trois'));
    await tester.pumpAndSettle();

    expect(find.text('3 participants'), findsOneWidget);
    expect(find.text('ÉTAPE 1 / 5'), findsOneWidget);

    await advanceToFinalStep(tester);

    expect(find.text('ÉTAPE 5 / 5'), findsOneWidget);
    expect(find.text('Confirmation finale'), findsOneWidget);
    expect(find.text('Terminer'), findsOneWidget);
  });

  testWidgets('le parcours SWAP circulaire à quatre participants comporte cinq étapes',
      (tester) async {
    tester.view.physicalSize = const Size(900, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await openSwapTab(tester);
    final fourPersonOption = find.text('Chaîne circulaire · 4 personnes');
    await tester.scrollUntilVisible(
      fourPersonOption,
      350,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(fourPersonOption);
    await tester.pumpAndSettle();

    expect(find.text('4 participants'), findsOneWidget);
    expect(find.text('ÉTAPE 1 / 5'), findsOneWidget);

    await advanceToFinalStep(tester);

    expect(find.text('ÉTAPE 5 / 5'), findsOneWidget);
    expect(find.text('Confirmation finale'), findsOneWidget);
  });
}
