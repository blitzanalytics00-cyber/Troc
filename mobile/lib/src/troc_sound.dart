import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Original, locally synthesized TROC interaction sounds.
/// No remote audio, background music, cultural clichés or network dependency.
enum TrocSoundCue { tap, imageTap, notification, accept, complete, error }

abstract final class TrocSound {
  static final AudioPlayer _player = AudioPlayer();
  static const FlutterSecureStorage _preferences = FlutterSecureStorage();
  static const String _enabledKey = 'troc.sound.enabled';
  static bool enabled = true;
  static bool _configured = false;

  /// Restore the member's sound preference before the first screen is shown.
  static Future<void> initialize() async {
    try {
      final stored = await _preferences.read(key: _enabledKey);
      if (stored == 'true' || stored == 'false') enabled = stored == 'true';
    } catch (_) {
      // Keep the accessible default if secure storage is temporarily unavailable.
    }
  }

  /// Update immediately, then persist for the next application launch.
  static Future<void> updateEnabled(bool value) async {
    enabled = value;
    try {
      await _preferences.write(key: _enabledKey, value: value.toString());
    } catch (_) {
      // A storage failure must never block the setting or app interaction.
    }
  }

  static Future<void> play(TrocSoundCue cue) async {
    if (!enabled) return;
    try {
      if (!_configured) {
        await _player.setReleaseMode(ReleaseMode.stop);
        _configured = true;
      }
      await _player.play(
        BytesSource(_waveform(cue), mimeType: 'audio/wav'),
        volume: cue == TrocSoundCue.tap ? .58 : .76,
      );
    } catch (_) {
      // Audio is an enhancement: never block navigation or an exchange action.
    }
  }

  static Uint8List _waveform(TrocSoundCue cue) {
    final parts = switch (cue) {
      TrocSoundCue.tap => <List<double>>[_tone(980, 72, .20, 38)],
      TrocSoundCue.imageTap => <List<double>>[_tone(1240, 58, .12, 54)],
      TrocSoundCue.notification => <List<double>>[
        _tone(740, 105, .16, 20),
        List<double>.filled(32 * 22050 ~/ 1000, 0),
        _tone(988, 155, .15, 16),
        List<double>.filled(28 * 22050 ~/ 1000, 0),
        _tone(1175, 175, .13, 14),
      ],
      TrocSoundCue.accept => <List<double>>[
        _tone(620, 115, .17, 15),
        List<double>.filled(28 * 22050 ~/ 1000, 0),
        _tone(830, 155, .15, 12),
      ],
      TrocSoundCue.complete => <List<double>>[
        for (final frequency in [440, 554, 659, 880]) _tone(frequency, 105, .15, 14),
      ],
      TrocSoundCue.error => <List<double>>[
        _tone(310, 125, .16, 15),
        List<double>.filled(24 * 22050 ~/ 1000, 0),
        _tone(260, 145, .14, 14),
      ],
    };
    final samples = parts.expand((part) => part).toList(growable: false);
    const sampleRate = 22050;
    final dataLength = samples.length * 2;
    final bytes = Uint8List(44 + dataLength);
    final header = ByteData.sublistView(bytes);
    void ascii(int offset, String value) {
      for (var i = 0; i < value.length; i++) {
        bytes[offset + i] = value.codeUnitAt(i);
      }
    }
    ascii(0, 'RIFF');
    header.setUint32(4, 36 + dataLength, Endian.little);
    ascii(8, 'WAVE');
    ascii(12, 'fmt ');
    header.setUint32(16, 16, Endian.little);
    header.setUint16(20, 1, Endian.little);
    header.setUint16(22, 1, Endian.little);
    header.setUint32(24, sampleRate, Endian.little);
    header.setUint32(28, sampleRate * 2, Endian.little);
    header.setUint16(32, 2, Endian.little);
    header.setUint16(34, 16, Endian.little);
    ascii(36, 'data');
    header.setUint32(40, dataLength, Endian.little);
    for (var i = 0; i < samples.length; i++) {
      final sample = (samples[i].clamp(-1.0, 1.0) * 32767).round();
      header.setInt16(44 + i * 2, sample, Endian.little);
    }
    return bytes;
  }

  static List<double> _tone(int frequency, int milliseconds, double amplitude, double decay) {
    const sampleRate = 22050;
    final count = sampleRate * milliseconds ~/ 1000;
    return List<double>.generate(count, (index) {
      final time = index / sampleRate;
      final attack = (time / .008).clamp(0.0, 1.0);
      final envelope = math.exp(-decay * time) * attack;
      final fundamental = math.sin(2 * math.pi * frequency * time);
      final overtone = .16 * math.sin(2 * math.pi * frequency * 2.01 * time);
      return amplitude * envelope * (fundamental + overtone);
    }, growable: false);
  }
}
