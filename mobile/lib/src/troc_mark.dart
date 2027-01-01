import 'package:flutter/material.dart';

/// TROC signature: two interlocking exchange loops in forest green and
/// fired clay, with the two terminal dots from the approved brand reference.
class TrocMark extends StatelessWidget {
  const TrocMark({
    super.key,
    this.color = const Color(0xFF244B3F),
    this.secondaryColor = const Color(0xFFB9654B),
    this.size = 28,
  });

  /// Primary (forest-green) loop. Kept as [color] for call-site compatibility.
  final Color color;
  /// Secondary (fired-clay) loop.
  final Color secondaryColor;
  final double size;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: size,
    height: size,
    child: CustomPaint(
      painter: _TrocMarkPainter(color, secondaryColor),
      isComplex: true,
    ),
  );
}

class _TrocMarkPainter extends CustomPainter {
  const _TrocMarkPainter(this.primaryColor, this.secondaryColor);
  final Color primaryColor;
  final Color secondaryColor;

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;

    final w = size.width;
    final h = size.height;
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w * .145
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    // The two open loops weave through one another at the centre. Their
    // separate colour paths remain legible at small app-icon and toolbar sizes.
    final greenLoop = Path()
      ..moveTo(w * .16, h * .50)
      ..cubicTo(w * .16, h * .25, w * .34, h * .13, w * .49, h * .31)
      ..cubicTo(w * .57, h * .41, w * .57, h * .59, w * .49, h * .69)
      ..cubicTo(w * .34, h * .87, w * .16, h * .75, w * .16, h * .50);

    final clayLoop = Path()
      ..moveTo(w * .84, h * .50)
      ..cubicTo(w * .84, h * .25, w * .66, h * .13, w * .51, h * .31)
      ..cubicTo(w * .43, h * .41, w * .43, h * .59, w * .51, h * .69)
      ..cubicTo(w * .66, h * .87, w * .84, h * .75, w * .84, h * .50);

    // Draw the clay loop first so the green crossing reads as the foreground
    // strand, matching the reference mark's woven exchange motif.
    stroke.color = secondaryColor;
    canvas.drawPath(clayLoop, stroke);
    stroke.color = primaryColor;
    canvas.drawPath(greenLoop, stroke);

    final nodeRadius = w * .075;
    canvas.drawCircle(
      Offset(w * .105, h * .50),
      nodeRadius,
      Paint()..color = primaryColor,
    );
    canvas.drawCircle(
      Offset(w * .895, h * .50),
      nodeRadius,
      Paint()..color = secondaryColor,
    );
  }

  @override
  bool shouldRepaint(covariant _TrocMarkPainter oldDelegate) =>
      oldDelegate.primaryColor != primaryColor ||
      oldDelegate.secondaryColor != secondaryColor;
}
