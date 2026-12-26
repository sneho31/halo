package expo.modules.halolive

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.drawable.Icon
import android.os.Build
import android.widget.RemoteViews

/**
  Puts HALO's colours on a widget. The layouts carry Calm Teal's own colours (values and values-night), which show in
  the widget picker and until HALO has been opened once; after that every colour comes from the app's theme. On
  Android 12 and later both the light and the dark colour are handed over, so a widget turns with the phone by itself.
*/
class WidgetPaint(private val ctx: Context, private val v: RemoteViews, private val d: WidgetData?) {
  private val both = Build.VERSION.SDK_INT >= 31
  private val night = ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

  private fun put(id: Int, method: String, key: String) { d?.colors(key)?.let { put(id, method, it.first, it.second) } }
  private fun put(id: Int, method: String, day: Int, dark: Int) {
    if (both) v.setColorInt(id, method, day, dark) else v.setInt(id, method, if (night) dark else day)
  }

  /** a shape or an icon */
  fun fill(id: Int, key: String) = put(id, "setColorFilter", key)
  fun fill(id: Int, color: Int) = v.setInt(id, "setColorFilter", color)
  fun ink(id: Int, key: String) = put(id, "setTextColor", key)

  /** a block or a button: its face, and the edge it stands on */
  fun face(face: Int, edge: Int, key: String) { fill(face, key); fill(edge, key + "Edge") }

  fun base() = fill(R.id.w_base, "base")

  /** a tinted background or progress bar (Android 12 and later; before that the layout's own colours stay) */
  fun tint(id: Int, method: String, key: String) {
    val (day, dark) = d?.colors(key) ?: return
    if (both) v.setColorStateList(id, method, ColorStateList.valueOf(day), ColorStateList.valueOf(dark))
  }

  /** HALO himself, saying "hello" or "happy" */
  fun halo(id: Int, dp: Int, mood: String) {
    val px = Math.min(288, (dp * ctx.resources.displayMetrics.density).toInt())
    val day = d?.halo(mood, px, false) ?: return
    if (both && d.follows) v.setIcon(id, "setImageIcon", Icon.createWithBitmap(day), Icon.createWithBitmap(d.halo(mood, px, true)))
    else v.setImageViewBitmap(id, if (night) d.halo(mood, px, true) else day)
  }
}
