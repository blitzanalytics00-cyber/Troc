import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/src/demo_screen.dart';
import '../lib/src/troc_sound.dart';

const _secureStorageChannel =
    MethodChannel('plugins.it_nomads.com/flutter_secure_storage');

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

  test('la préférence sonore est restaurée depuis le stockage persistant', () async {
    final persistedValues = <String, String>{'troc.sound.enabled': 'false'};
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

    messenger.setMockMethodCallHandler(_secureStorageChannel, (call) async {
      final arguments = call.arguments as Map<dynamic, dynamic>;
      expect(arguments['key'], 'troc.sound.enabled');

      if (call.method == 'read') {
        return persistedValues[arguments['key'] as String];
      }
      if (call.method == 'write') {
        persistedValues[arguments['key'] as String] =
            arguments['value'] as String;
        return null;
      }
      throw MissingPluginException('Méthode inattendue : ${call.method}');
    });

    try {
      TrocSound.enabled = true;
      await TrocSound.initialize();
      expect(TrocSound.enabled, isFalse);

      await TrocSound.updateEnabled(true);
      expect(persistedValues['troc.sound.enabled'], 'true');

      TrocSound.enabled = false;
      await TrocSound.initialize();
      expect(TrocSound.enabled, isTrue);
    } finally {
      messenger.setMockMethodCallHandler(_secureStorageChannel, null);
    }
  });
}
