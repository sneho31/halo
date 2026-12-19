package expo.modules.halolive

import org.json.JSONArray
import org.json.JSONObject

/** One part of the session, in timer time. */
internal class LivePart(val focus: Boolean, val long: Boolean, val ms: Long)

/** The timer at one moment: which part, how long is left in it, and how much focus is built up. */
internal class LiveState(val index: Int, val leftMs: Long, val elapsed: Long, val banked: Long, val paused: Boolean, val finished: Boolean)

/** A mascot's one-colour outline (src/mascot/glyph.ts). */
internal class LiveGlyph(o: JSONObject) {
  class Halo(val cx: Float, val cy: Float, val rx: Float, val ry: Float, val rotate: Float, val width: Float)

  val box: FloatArray = o.getJSONArray("box").let { a -> FloatArray(4) { a.getDouble(it).toFloat() } }
  val outline: String = o.getString("outline")
  val waterEmpty: Float = o.getJSONArray("water").getDouble(0).toFloat()
  val waterFull: Float = o.getJSONArray("water").getDouble(1).toFloat()
  val eyes: Map<String, List<String>> = o.getJSONObject("eyes").let { e -> e.keys().asSequence().associateWith { k -> strings(e.getJSONArray(k)) } }
  val eyeWidth: Float = o.optDouble("eyeWidth", 6.0).toFloat()
  val halo: Halo? = o.optJSONObject("halo")?.let {
    Halo(it.getDouble("cx").toFloat(), it.getDouble("cy").toFloat(), it.getDouble("rx").toFloat(), it.getDouble("ry").toFloat(), it.getDouble("rotate").toFloat(), it.getDouble("width").toFloat())
  }
}

internal class LiveLabels(o: JSONObject) {
  val channel: String = o.getString("channel")
  val pause: String = o.getString("pause")
  val resume: String = o.getString("resume")
  val skip: String = o.getString("skip")
  val finish: String = o.getString("finish")
  val more: String = o.getString("more")
  val paused: String = o.getString("paused")
  val done: String = o.getString("done")
}

/** What HALO handed over when you left the app (src/state/live.ts). Every later moment is worked out from it. */
internal class LivePayload(json: String) {
  private val o = JSONObject(json)
  val title: String = o.getString("title")
  private val at: Long = o.getLong("at")
  private val elapsed: Long = o.getLong("elapsed")
  private val focused: Long = o.getLong("focused")
  val focusTotal: Long = o.getLong("focusTotal")
  val speed: Double = o.getDouble("speed").coerceAtLeast(0.01)
  private val paused: Boolean = o.getBoolean("paused")
  val parts: List<LivePart> = o.getJSONArray("parts").let { a ->
    (0 until a.length()).map { i -> a.getJSONObject(i).let { LivePart(it.getBoolean("focus"), it.optBoolean("long"), it.getLong("ms")) } }
  }
  val lines: List<String> = strings(o.getJSONArray("lines"))
  val pausedLine: String = o.getString("pausedLine")
  val doneLine: String = o.getString("doneLine")
  val labels = LiveLabels(o.getJSONObject("labels"))
  val glyph = LiveGlyph(o.getJSONObject("glyph"))
  val url: String = o.getString("url")
  val total: Long get() = parts.sumOf { it.ms }

  fun stateAt(now: Long): LiveState {
    val el = if (paused) elapsed else elapsed + ((now - at).coerceAtLeast(0) * speed).toLong()
    // focus built up: what was counted when HALO handed over, plus the focus parts gone by since
    var acc = 0L
    var banked = focused
    for (p in parts) {
      if (p.focus) banked += maxOf(0L, minOf(acc + p.ms, el) - maxOf(acc, elapsed))
      acc += p.ms
    }
    acc = 0L
    parts.forEachIndexed { i, p ->
      if (el < acc + p.ms) return LiveState(i, acc + p.ms - el, el, banked, paused, false)
      acc += p.ms
    }
    return LiveState(maxOf(0, parts.size - 1), 0, el, banked, paused, true)
  }
}

internal fun strings(a: JSONArray): List<String> = (0 until a.length()).map { a.getString(it) }
