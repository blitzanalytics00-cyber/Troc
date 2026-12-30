import 'package:flutter/material.dart';

/// TROC visual language: contemporary Moroccan urbanity, material and light.
/// Keep these tokens as the single source of truth for the mobile interface.
abstract final class TrocPalette {
  // Warm mineral base: chalk, paper and pale stone.
  static const chalk = Color(0xFFF5F1E8);
  static const paper = Color(0xFFFFFDFA);
  static const stone = Color(0xFFD8CFC1);
  static const line = Color(0xFFE6DED2);

  // Human, readable typography and surfaces.
  static const ink = Color(0xFF352A24);
  static const muted = Color(0xFF70736A);

  // Brand accents: deep green, fired clay and restrained blue.
  static const forest = Color(0xFF244B3F);
  static const forestSoft = Color(0xFFE5EDE7);
  static const clay = Color(0xFFB9654B);
  static const oxide = Color(0xFF934B3B);
  static const cobalt = Color(0xFF315A78);
  static const sage = Color(0xFF788779);
  static const sand = Color(0xFFE9DFD0);
}

abstract final class TrocTheme {
  static ThemeData get light {
    const scheme = ColorScheme(
      brightness: Brightness.light,
      primary: TrocPalette.forest,
      onPrimary: TrocPalette.paper,
      secondary: TrocPalette.clay,
      onSecondary: Colors.white,
      tertiary: TrocPalette.cobalt,
      onTertiary: Colors.white,
      error: Color(0xFFB3261E),
      onError: Colors.white,
      surface: TrocPalette.paper,
      onSurface: TrocPalette.ink,
      surfaceContainerHighest: TrocPalette.chalk,
      onSurfaceVariant: TrocPalette.muted,
      outline: TrocPalette.stone,
      outlineVariant: TrocPalette.line,
      shadow: Color(0x1A352A24),
      scrim: Color(0x66000000),
      inverseSurface: TrocPalette.ink,
      onInverseSurface: TrocPalette.paper,
      inversePrimary: Color(0xFFC5D8CC),
      surfaceTint: TrocPalette.forest,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: TrocPalette.chalk,
      // Use the platform sans-serif (Roboto on Android) for reliable offline rendering.
      appBarTheme: const AppBarTheme(
        backgroundColor: TrocPalette.chalk,
        foregroundColor: TrocPalette.ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: TrocPalette.ink,
          fontSize: 20,
          fontWeight: FontWeight.w800,
          letterSpacing: -.5,
        ),
      ),
      cardTheme: CardThemeData(
        color: TrocPalette.paper,
        surfaceTintColor: Colors.transparent,
        elevation: 1,
        shadowColor: const Color(0x14352A24),
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(22),
          side: const BorderSide(color: Color(0xFFEAE2D8)),
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: TrocPalette.line,
        thickness: 1,
        space: 1,
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: TrocPalette.paper,
        surfaceTintColor: Colors.transparent,
        elevation: 8,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        titleTextStyle: const TextStyle(
          color: TrocPalette.ink,
          fontSize: 21,
          fontWeight: FontWeight.w800,
        ),
        contentTextStyle: const TextStyle(
          color: TrocPalette.muted,
          fontSize: 14,
          height: 1.5,
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: TrocPalette.paper,
        surfaceTintColor: Colors.transparent,
        modalBackgroundColor: TrocPalette.paper,
        showDragHandle: true,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: TrocPalette.ink,
        contentTextStyle: const TextStyle(color: TrocPalette.paper, fontSize: 13),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: TrocPalette.paper,
        surfaceTintColor: Colors.transparent,
        indicatorColor: TrocPalette.forestSoft,
        elevation: 0,
        height: 76,
        labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
          color: states.contains(WidgetState.selected)
              ? TrocPalette.forest
              : TrocPalette.muted,
          fontSize: 11,
          fontWeight: states.contains(WidgetState.selected)
              ? FontWeight.w800
              : FontWeight.w500,
        )),
        iconTheme: WidgetStateProperty.resolveWith((states) => IconThemeData(
          color: states.contains(WidgetState.selected)
              ? TrocPalette.forest
              : TrocPalette.muted,
        )),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: TrocPalette.paper,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: TrocPalette.line),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: TrocPalette.line),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: TrocPalette.forest, width: 1.5),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: TrocPalette.forest,
          foregroundColor: TrocPalette.paper,
          minimumSize: const Size.fromHeight(50),
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
          textStyle: const TextStyle(
            fontWeight: FontWeight.w700,
            letterSpacing: .1,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: TrocPalette.forest,
          minimumSize: const Size.fromHeight(48),
          side: const BorderSide(color: TrocPalette.stone),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      textTheme: const TextTheme(
        headlineLarge: TextStyle(
          color: TrocPalette.ink,
          fontSize: 34,
          height: 1.04,
          fontWeight: FontWeight.w800,
          letterSpacing: -1.1,
        ),
        headlineMedium: TextStyle(
          color: TrocPalette.ink,
          fontSize: 28,
          height: 1.08,
          fontWeight: FontWeight.w800,
          letterSpacing: -.8,
        ),
        titleLarge: TextStyle(
          color: TrocPalette.ink,
          fontSize: 20,
          fontWeight: FontWeight.w700,
        ),
        titleMedium: TextStyle(
          color: TrocPalette.ink,
          fontSize: 16,
          fontWeight: FontWeight.w700,
        ),
        bodyLarge: TextStyle(
          color: TrocPalette.ink,
          fontSize: 15,
          height: 1.45,
        ),
        bodyMedium: TextStyle(
          color: TrocPalette.muted,
          fontSize: 13,
          height: 1.45,
        ),
        labelLarge: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
      ),
    );
  }
}
