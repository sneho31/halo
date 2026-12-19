package expo.modules.halolive

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import androidx.core.graphics.PathParser

/** The two small pictures of the focus pill, drawn from the mascot's outline. */
internal object LiveArt {
  /** the tile behind the marker on the card's bar (the pill's own dark slate) */
  private const val TILE = 0xFF2C3E42.toInt()

  /**
   * The pill's icon, in one colour (the phone tints it): the outline at a third, the water that has risen at full
   * strength, the eyes cut out, and the halo, filled in at the end.
   */
  fun icon(g: LiveGlyph, level: Float, eyes: String, done: Boolean, size: Int): Bitmap {
    val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    fit(c, g, size.toFloat(), 0f)
    val outline = PathParser.createPathFromPathData(g.outline)
    val white = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; alpha = 90 }
    c.drawPath(outline, white)
    white.alpha = 255
    c.save()
    c.clipPath(outline)
    c.drawPath(wave(g, level), white)
    c.restore()
    drawEyes(c, g, eyes, Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) })
    drawHalo(c, g, done, white)
    return bmp
  }

  /** The marker that rides the card's bar: the mascot fully filled, in white, on a dark rounded tile. */
  fun rider(g: LiveGlyph, eyes: String, done: Boolean, size: Int): Bitmap {
    val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val s = size.toFloat()
    c.drawRoundRect(RectF(0f, 0f, s, s), s * 0.24f, s * 0.24f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = TILE })
    fit(c, g, s, s * 0.13f)
    val white = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    c.drawPath(PathParser.createPathFromPathData(g.outline), white)
    drawEyes(c, g, eyes, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = TILE })
    drawHalo(c, g, done, white)
    return bmp
  }

  /** Scale and centre the glyph's box inside a square of `size`, leaving `pad` around it. */
  private fun fit(c: Canvas, g: LiveGlyph, size: Float, pad: Float) {
    val (x, y, w, h) = g.box
    val inner = size - 2 * pad
    val k = inner / maxOf(w, h)
    c.translate(pad + (inner - w * k) / 2f, pad + (inner - h * k) / 2f)
    c.scale(k, k)
    c.translate(-x, -y)
  }

  /** The water: a gentle wave across the box at the current level, filled down past the bottom. */
  private fun wave(g: LiveGlyph, level: Float): Path {
    val (x, y, w, h) = g.box
    val top = g.waterEmpty - level.coerceIn(0f, 1f) * (g.waterEmpty - g.waterFull)
    val step = w / 8f
    val p = Path()
    p.moveTo(x, top)
    for (i in 0 until 8) p.rQuadTo(step / 2f, if (i % 2 == 0) -3.4f else 3.4f, step, 0f)
    p.lineTo(x + w, y + h + 20f)
    p.lineTo(x, y + h + 20f)
    p.close()
    return p
  }

  private fun drawEyes(c: Canvas, g: LiveGlyph, kind: String, paint: Paint) {
    val shapes = g.eyes[kind] ?: return
    if (kind == "open") {
      paint.style = Paint.Style.FILL
    } else {
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = g.eyeWidth
      paint.strokeCap = Paint.Cap.ROUND
    }
    for (d in shapes) c.drawPath(PathParser.createPathFromPathData(d), paint)
  }

  private fun drawHalo(c: Canvas, g: LiveGlyph, done: Boolean, paint: Paint) {
    val h = g.halo ?: return
    c.save()
    c.rotate(h.rotate, h.cx, h.cy)
    val oval = RectF(h.cx - h.rx, h.cy - h.ry, h.cx + h.rx, h.cy + h.ry)
    if (done) {
      paint.style = Paint.Style.FILL
      c.drawOval(oval, paint)
    }
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = h.width
    c.drawOval(oval, paint)
    c.restore()
  }
}
