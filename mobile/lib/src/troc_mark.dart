import 'package:flutter/material.dart';

/// TROC signature: two complementary exchange routes, in forest green and
/// fired clay, finished with the two terminal dots from the brand reference.
class TrocMark extends StatelessWidget {
  const TrocMark({
    super.key,
    this.color = const Color(0xFF244B3F),
    this.secondaryColor = const Color(0xFFB9654B),
    this.size = 28,
  });

  /// Primary route. Kept as [color] for compatibility with existing call sites.
  final Color color;
  final Color secondaryColor;
  final double size;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: size,
    height: size,
    child: CustomPaint(painter: _TrocMarkPainter(color, secondaryColor)),
  );
}

class _TrocMarkPainter extends CustomPainter {
  const _TrocMarkPainter(this.primaryColor, this.secondaryColor);
  final Color primaryColor;
  final Color secondaryColor;

  @override
  void paint(Canvas canvas, Size size) {
    Paint route(Color color) => Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.width * .075
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final primary = route(primaryColor);
    final secondary = route(secondaryColor);
    final primaryNode = Paint()..color = primaryColor;
    final secondaryNode = Paint()..color = secondaryColor;
    final w = size.width;
    final h = size.height;

    final upperRoute = Path()
      ..moveTo(w * .17, h * .38)
      ..cubicTo(w * .28, h * .02, w * .72, h * .02, w * .83, h * .38);
    final lowerRoute = Path()
      ..moveTo(w * .83, h * .62)
      ..cubicTo(w * .72, h * .98, w * .28, h * .98, w * .17, h * .62);

    canvas.drawPath(upperRoute, primary);
    canvas.drawPath(lowerRoute, secondary);
    canvas.drawCircle(Offset(w * .17, h * .38), w * .085, primaryNode);
    canvas.drawCircle(Offset(w * .83, h * .62), w * .085, secondaryNode);
  }

  @override
  bool shouldRepaint(covariant _TrocMarkPainter oldDelegate) =>
      oldDelegate.primaryColor != primaryColor ||
      oldDelegate.secondaryColor != secondaryColor;
}
