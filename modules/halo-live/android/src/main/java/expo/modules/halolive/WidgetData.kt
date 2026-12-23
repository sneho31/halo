package expo.modules.halolive

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import androidx.core.graphics.PathParser
import org.json.JSONObject
import java.util.Calendar

/**
  What HALO hands to its home-screen widgets: the sessions still to do today and tomorrow, the theme's colours and the
  words to show. The app writes it whenever the plan changes (src/state/widgets.ts); the widgets read it and work out
  "now" and "next" from the clock by themselves, so they stay right while HALO is closed.
*/
class WidgetData(json: JSONObject) {
  class Ses(val id: String, val task: String, val title: String, val start: Long, val end: Long,
            val from: String, val to: String, val dot: Int, val dur: String, val due: String, val fixed: Boolean)

  private val c = json.optJSONObject("c") ?: JSONObject()
  /** the dark colours, when HALO follows the phone's light and dark; otherwise the same ones day and night */
  private val n = json.optJSONObject("night") ?: c
  val follows = json.has("night")
  private val l = json.optJSONObject("l") ?: JSONObject()
  val ses: List<Ses>
  /** today's day key (yyyymmdd) when this was written, with how many of that day's sessions were done, of how many */
  private val dayKey = json.optInt("key", 0)
  private val doneToday = json.optInt("done", 0)
  private val totalToday = json.optInt("total", 0)
  private val look = json.optString("look", "")
  /** HALO sends today and tomorrow: from the day after on, this says nothing about the plan any more */
  val until: Long = Calendar.getInstance().apply { clear(); set(dayKey / 10000, dayKey / 100 % 100 - 1, dayKey % 100 + 2) }.timeInMillis

  /** HALO's shapes from back to front, each with its light and dark colour, in a box of x, y, width, height */
  private class Part(val d: String, val day: Int, val night: Int)
  private val box: List<Float>
  private val moods: Map<String, List<Part>>
  /** drawn once per size, and shared by all the layouts of a widget (Android limits how heavy one may be) */
  private val drawn = HashMap<String, Bitmap>()

  init {
    val arr = json.optJSONArray("s")
    val out = ArrayList<Ses>()
    if (arr != null) for (i in 0 until arr.length()) {
      val o = arr.getJSONObject(i)
      out.add(Ses(o.getString("id"), o.optString("task"), o.getString("title"), o.getLong("start"), o.getLong("end"),
        o.optString("from"), o.optString("to"), parse(o.optString("dot"), Color.GRAY), o.optString("dur"), o.optString("due"), o.optBoolean("fixed", false)))
    }
    ses = out.sortedBy { it.start }
    val h = json.optJSONObject("halo")
    val b = h?.optJSONArray("box")
    box = if (b != null) (0 until b.length()).map { b.getDouble(it).toFloat() } else emptyList()
    moods = listOf("hello", "happy").associateWith { mood ->
      val ps = h?.optJSONArray(mood)
      if (ps == null) emptyList() else (0 until ps.length()).map {
        val o = ps.getJSONObject(it)
        val day = parse(o.optString("c"), Color.GRAY)
        Part(o.getString("d"), day, parse(o.optString("night"), day))
      }
    }
  }

  /** a colour for the phone's light mode and its dark mode, or null when HALO sent none (an older HALO) */
  fun colors(key: String): Pair<Int, Int>? {
    if (!c.has(key)) return null
    val day = parse(c.optString(key), Color.GRAY)
    return day to parse(n.optString(key), day)
  }

  /** HALO, "hello" or "happy", in a square of so many pixels; null when HALO sent no drawing (an older HALO) */
  fun halo(mood: String, px: Int, dark: Boolean): Bitmap? {
    val parts = moods[mood].orEmpty()
    if (parts.isEmpty() || box.size != 4) return null
    return drawn.getOrPut("$mood $px $dark") {
      val bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bmp)
      val k = px / Math.max(box[2], box[3])
      canvas.scale(k, k)
      canvas.translate(-box[0], -box[1])
      val p = Paint(Paint.ANTI_ALIAS_FLAG)
      for (s in parts) { p.color = if (dark) s.night else s.day; canvas.drawPath(PathParser.createPathFromPathData(s.d), p) }
      bmp
    }
  }

  fun label(key: String, fallback: String): String = l.optString(key, fallback)
  fun fill(key: String, fallback: String, vararg pairs: Pair<String, String>): String {
    var s = label(key, fallback)
    for ((k, v) in pairs) s = s.replace("{$k}", v)
    return s
  }

  private fun sameDay(now: Long) = dayKey == keyOf(now)
  fun look(now: Long) = if (sameDay(now)) look else ""
  /** sessions done today, of all today's: kept only while it is still the day they were counted */
  fun doneOf(now: Long): Pair<Int, Int> = if (sameDay(now)) doneToday to totalToday else 0 to 0

  /** everything that hasn't ended yet (today and tomorrow, as HALO sent them), in order */
  fun upcoming(now: Long): List<Ses> = ses.filter { it.end > now }

  /** a wait or what is left: "18 min", "1 h 20 m", "2 h" */
  fun span(ms: Long): String {
    val min = Math.max(1L, (ms + 59_999) / 60_000)
    return if (min < 60) "$min ${label("min", "min")}" else length(min)
  }

  /** "45 m", "1 h", "2 h 45 m": as short as HALO writes lengths */
  fun length(min: Long): String {
    val h = min / 60; val m = min % 60
    val hU = label("h", "h"); val mU = label("m", "m")
    return when { h == 0L -> "$m $mU"; m == 0L -> "$h $hU"; else -> "$h $hU $m $mU" }
  }

  companion object {
    private const val PREFS = "halo_widgets"
    private const val KEY = "data"

    fun save(ctx: Context, json: String) { ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply() }

    fun load(ctx: Context): WidgetData? = try {
      ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)?.let { WidgetData(JSONObject(it)) }
    } catch (e: Exception) { null }

    /** the coming midnight */
    fun nextDay(t: Long): Long = Calendar.getInstance().apply {
      timeInMillis = t; add(Calendar.DAY_OF_MONTH, 1)
      for (f in intArrayOf(Calendar.HOUR_OF_DAY, Calendar.MINUTE, Calendar.SECOND, Calendar.MILLISECOND)) set(f, 0)
    }.timeInMillis

    fun keyOf(t: Long): Int { val cal = Calendar.getInstance().apply { timeInMillis = t }; return cal.get(Calendar.YEAR) * 10000 + (cal.get(Calendar.MONTH) + 1) * 100 + cal.get(Calendar.DAY_OF_MONTH) }

    fun parse(hex: String?, fallback: Int): Int = try { if (hex.isNullOrEmpty()) fallback else Color.parseColor(hex) } catch (e: Exception) { fallback }
  }
}
