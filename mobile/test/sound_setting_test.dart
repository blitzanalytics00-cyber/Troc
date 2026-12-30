import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/src/demo_screen.dart';
import '../lib/src/troc_sound.dart';

void main() {
  setUp(() {
    TrocSound.enabled = true;
  });

  tearDown(() {
    TrocSound.enabled = true;
  });

  testWidgets('le réglage désactive réellement les sons de navigation', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: TrocDemoScreen()));

    await tester.tap(find.byTooltip('Réglages'));
    await tester.pumpAndSettle();

    final soundSwitch = find.byType(SwitchListTile);
    expect(tester.widget<SwitchListTile>(soundSwitch).value, isTrue);
    expect(TrocSound.enabled, isTrue);

    await tester.tap(soundSwitch);
    await tester.pumpAndSettle();

    expect(tester.widget<SwitchListTile>(soundSwitch).value, isFalse);
    expect(TrocSound.enabled, isFalse);

    await tester.tap(find.text('Fermer'));
    await tester.pumpAndSettle();
  });
}
