package expo.modules.halolive

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.StaticLayout
import android.text.TextPaint
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews

/** What both task widgets share: they redraw together, at each session's start and end and each minute in between. */
abstract class SessionWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) = SessionWidgets.refresh(ctx)
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, options: Bundle) = SessionWidgets.refresh(ctx)
  override fun onDisabled(ctx: Context) = SessionWidgets.refresh(ctx)
  override fun onReceive(ctx: Context, intent: Intent) {
    if (intent.action == SessionWidgets.REFRESH) SessionWidgets.refresh(ctx) else super.onReceive(ctx, intent)
  }
}

/** The small one: only the task you're on (or the next one), how long is left, and Start focus. */
open class NowWidget : SessionWidget()

/** The medium one: the same task, and what comes after it. Taller, it lists more of the day. */
open class UpNextWidget : SessionWidget()

// The widget panel shows one entry for each class, so every other size has its own. On the home screen they are the
// same two widgets: each can be resized to all the sizes of its kind.
class NowLowWidget : NowWidget()          // 2 x 1
class NextStripWidget : UpNextWidget()    // 4 x 1
class NextTallWidget : UpNextWidget()     // 4 x 3

object SessionWidgets {
  const val REFRESH = "expo.modules.halolive.WIDGET_REFRESH"

  /** the widgets on the home screen, of all these classes */
  fun ids(ctx: Context, mgr: AppWidgetManager, vararg kinds: Class<*>): List<Int> =
    kinds.flatMap { mgr.getAppWidgetIds(ComponentName(ctx, it)).toList() }

  /** Redraw every task widget, and book the next redraw (none when there are no widgets left). */
  fun refresh(ctx: Context) {
    val mgr = AppWidgetManager.getInstance(ctx)
    val now = ids(ctx, mgr, NowWidget::class.java, NowLowWidget::class.java)
    val next = ids(ctx, mgr, UpNextWidget::class.java, NextStripWidget::class.java, NextTallWidget::class.java)
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val tick = PendingIntent.getBroadcast(ctx, 7, Intent(ctx, UpNextWidget::class.java).setAction(REFRESH), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    if (now.isEmpty() && next.isEmpty()) { am.cancel(tick); return }
    val pic = DayPicture(ctx, WidgetData.load(ctx), System.currentTimeMillis())
    for (id in now) { val o = mgr.getAppWidgetOptions(id); mgr.updateAppWidget(id, fit(pic.small(width(o, 150f)), o)) }
    for (id in next) { val o = mgr.getAppWidgetOptions(id); mgr.updateAppWidget(id, fit(pic.medium(width(o, 300f)), o)) }
    // a plain alarm: it doesn't wake the phone, so the widget catches up when the screen comes on
    am.set(AlarmManager.RTC, pic.changesAt(), tick)
  }

  /** how wide the home screen shows it (dp) */
  private fun width(o: Bundle?, usual: Float) = o?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)?.takeIf { it > 0 }?.toFloat() ?: usual

  /** Android 12 and later picks the tallest layout that fits by itself, also while it is being resized; before that we do. */
  private fun fit(byHeight: Map<Float, RemoteViews>, o: Bundle?): RemoteViews {
    if (Build.VERSION.SDK_INT >= 31) return RemoteViews(byHeight.mapKeys { SizeF(100f, it.key) })
    val h = o?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
    return byHeight.entries.filter { it.key <= h }.maxByOrNull { it.key }?.value ?: byHeight.entries.minByOrNull { it.key }!!.value
  }

  fun link(ctx: Context, url: String, code: Int): PendingIntent {
    val i = Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }
}

/** The day at one moment, drawn at any size. All sizes are in dp. */
class DayPicture(private val ctx: Context, private val d: WidgetData?, private val now: Long) {
  /**
    NOW a session is running, NEXT one comes later, DONE nothing is left today, FREE nothing was planned today, and
    OLD: HALO hasn't been opened for days (or ever), so the widget doesn't know today's plan.
  */
  private enum class Kind { NOW, NEXT, DONE, FREE, OLD }

  private val today = WidgetData.keyOf(now)
  private val all = d?.upcoming(now) ?: emptyList()
  private val running = all.firstOrNull { it.start <= now }
  /** the session the widget is about */
  private val cur = running ?: all.firstOrNull()
  private val kind = when {
    d == null || now >= d.until -> Kind.OLD
    running != null -> Kind.NOW
    cur != null && isToday(cur) -> Kind.NEXT
    (d?.doneOf(now)?.second ?: 0) > 0 -> Kind.DONE
    cur != null -> Kind.NEXT
    else -> Kind.FREE
  }
  /** no task to show: HALO says how the day stands */
  private val calm = kind != Kind.NOW && kind != Kind.NEXT
  /** the day is over, but not everything is ticked off: HALO asks how it went, as he does in the app */
  private val ask = kind == Kind.DONE && d!!.doneOf(now).let { (a, b) -> a < b }
  private val mood = if (kind == Kind.DONE && !ask) "happy" else "hello"
  /** something was planned today, now or earlier: then the day wasn't free */
  private val busy = d?.ses.orEmpty().any { isToday(it) }
  /** the next session starts within the hour: count down to it; before that, its clock time is said */
  private val soon = kind == Kind.NEXT && isToday(cur!!) && cur.start - now <= SOON
  /** a task of HALO's own can be started and ticked off; a fixed time (work, gym) can't */
  private val task = !calm && !cur!!.fixed
  /** what comes after it; on a finished day that starts with tomorrow's first */
  private val after = if (kind == Kind.DONE) all else all.filter { it !== cur }

  /** The next moment the picture changes: in a minute while it counts, else at the next start or end, an hour before a start, or at midnight. */
  fun changesAt(): Long {
    val edges = d?.ses.orEmpty().flatMap { listOf(it.start - SOON, it.start, it.end) } + WidgetData.nextDay(now)
    val edge = edges.filter { it > now }.min()
    return if (soon || kind == Kind.NOW) Math.min(edge, now - now % 60_000L + 60_000L) else edge
  }

  // ---- the two widgets: each layout with the height it needs

  fun small(w: Float): Map<Float, RemoteViews> =
    mapOf(40f to thin(w), 76f to low(w)) + listOf(134f, 172f, 186f, 200f, 214f, 228f, 244f, 262f).associateWith { tile(w, it) }

  fun medium(w: Float): Map<Float, RemoteViews> {
    val short = mapOf(40f to thin(w), 76f to if (w < 230) low(w) else strip(w))
    return short + if (calm && after.isEmpty()) mapOf(134f to free()) else LISTS.associate { (h, n) -> h to list(w, h, n) }
  }

  // ---- words

  private fun say(key: String, fallback: String) = d?.label(key, fallback) ?: fallback
  private fun span(ms: Long) = d!!.span(ms)
  private fun isToday(s: WidgetData.Ses) = WidgetData.keyOf(s.start) == today

  /** "17:30 – 18:30"; on a 12-hour clock "5:30 – 6:30 PM": AM or PM once when both ends share it */
  private fun range(s: WidgetData.Ses): String {
    val once = s.from.endsWith("M") && s.from.takeLast(2) == s.to.takeLast(2)
    return (if (once) s.from.dropLast(3) else s.from) + " – " + s.to
  }

  /** "Tomorrow, 10:00 AM" */
  private fun tomorrow(s: WidgetData.Ses) = d!!.fill("tomorrowAt", "Tomorrow, {t}", "t" to s.from)

  /** "24 min left", "In 25 min"; further away, when it starts: "5:30 PM", "Tomorrow, 10:00 AM" */
  private fun time() = when {
    kind == Kind.NOW -> d!!.fill("left", "{x} left", "x" to span(cur!!.end - now))
    soon -> d!!.fill("inX", "In {x}", "x" to span(cur!!.start - now))
    isToday(cur!!) -> cur.from
    else -> tomorrow(cur)
  }

  /** "Now" and "Next": the small line on top, with the time in it where there is no other place for that */
  private fun word() = if (kind == Kind.NOW) say("now", "Now") else say("next", "Next")

  /** How many lines a name takes at this text size and width: names are shown whole, so other things make room for them. */
  private fun lines(name: String, sp: Float, width: Float): Int {
    val m = ctx.resources.displayMetrics
    val paint = TextPaint().apply { textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, m); typeface = Typeface.create("sans-serif", Typeface.BOLD) }
    return StaticLayout.Builder.obtain(name, 0, name.length, paint, Math.max(1, (width * m.density).toInt())).build().lineCount
  }

  // ---- parts

  private fun RemoteViews.show(id: Int, on: Boolean) = setViewVisibility(id, if (on) View.VISIBLE else View.GONE)

  /** a layout with its base painted, and either the task or HALO on it */
  private fun start(layout: Int, line: () -> String = { word() + " · " + time() }): Pair<RemoteViews, WidgetPaint> {
    val v = RemoteViews(ctx.packageName, layout)
    val p = WidgetPaint(ctx, v, d)
    p.base()
    v.setOnClickPendingIntent(android.R.id.background, open(if (calm) null else cur))
    if (layout == R.layout.halo_free) return v to p
    v.show(R.id.w_task, !calm)
    v.show(R.id.w_calm, calm)
    if (calm) return v to p
    val ink = if (kind == Kind.NOW) "nowPale" else "onHero2"
    v.setTextViewText(R.id.w_eye, line()); p.ink(R.id.w_eye, ink); p.fill(R.id.w_dot, if (kind == Kind.NOW) "now" else ink)
    v.setTextViewText(R.id.w_title, cur!!.title); p.ink(R.id.w_title, "onHero")
    return v to p
  }

  /** how much of the session is over */
  private fun bar(v: RemoteViews, p: WidgetPaint, room: Boolean = true) {
    val on = kind == Kind.NOW && room
    v.show(R.id.w_bar, on)
    if (!on) return
    v.setProgressBar(R.id.w_bar, 100, ((now - cur!!.start) * 100 / Math.max(1L, cur.end - cur.start)).toInt().coerceIn(3, 100), false)
    p.tint(R.id.w_bar, "setProgressTintList", "now"); p.tint(R.id.w_bar, "setProgressBackgroundTintList", "track")
  }

  /** HALO and what he says: the day is done, today is free, or he needs to be opened first */
  private fun halo(v: RemoteViews, p: WidgetPaint, block: Pair<Int, Int>, dp: Int) {
    p.face(block.first, block.second, "card")
    p.halo(R.id.w_halo, dp, mood)
    v.setTextViewText(R.id.w_say, says()); p.ink(R.id.w_say, "ink")
    v.setTextViewText(R.id.w_say_more, when {
      ask -> say("howWent", "How did today go?")
      kind == Kind.DONE -> d!!.doneOf(now).let { (a, b) -> d.fill("finished", "{a} of {b} finished", "a" to "$a", "b" to "$b") }
      kind == Kind.FREE -> say("tapAdd", "Tap to add a task")
      else -> say("forToday", "for today's plan")
    })
    p.ink(R.id.w_say_more, "ink2")
  }

  private fun says() = when (kind) {
    Kind.DONE -> say("dayDone", "Day's done")
    Kind.FREE -> if (busy) say("freeNow", "Free now") else say("free", "Free today")
    else -> say("openHalo", "Open HALO")
  }

  /** a tap opens the task; a fixed time, a finished day or old data opens Today; "How did today go?" the check-in, a free day Quick add */
  private fun open(s: WidgetData.Ses?): PendingIntent = when {
    kind == Kind.FREE -> QuickAddActivity.open(ctx, "type", 11)
    ask -> SessionWidgets.link(ctx, "halo://widget?act=checkin", 13)
    s != null && s.task.isNotEmpty() -> SessionWidgets.link(ctx, "halo://task/${s.task}", 10)
    else -> SessionWidgets.link(ctx, "halo://today", 12)
  }

  private fun act(what: String, code: Int) = SessionWidgets.link(ctx, "halo://widget?act=$what&s=${Uri.encode(cur!!.id)}", code)

  /** The one strong button: Start focus. */
  private fun go(v: RemoteViews, p: WidgetPaint) {
    v.show(R.id.w_go, task)
    if (!task) return
    p.face(R.id.w_go_face, R.id.w_go_edge, "go"); p.fill(R.id.w_go_icon, "onGo")
    v.setContentDescription(R.id.w_go, say("focus", "Start focus"))
    v.setOnClickPendingIntent(R.id.w_go, act("focus", 20))
  }

  private fun done(v: RemoteViews, p: WidgetPaint, on: Boolean) {
    v.show(R.id.w_done, on)
    if (!on) return
    p.face(R.id.w_done_face, R.id.w_done_edge, "quiet"); p.fill(R.id.w_done_icon, "onHero")
    v.setContentDescription(R.id.w_done, say("markDone", "Mark done"))
    v.setOnClickPendingIntent(R.id.w_done, act("done", 21))
  }

  /** on a free day: the same + as on Quick add */
  private fun add(v: RemoteViews, p: WidgetPaint) {
    v.show(R.id.w_add, kind == Kind.FREE)
    if (kind != Kind.FREE) return
    p.face(R.id.w_add_face, R.id.w_add_edge, "main"); p.fill(R.id.w_add_icon, "onMain")
    v.setContentDescription(R.id.w_add, say("addOne", "Add a task"))
    v.setOnClickPendingIntent(R.id.w_add, open(null))
  }

  // ---- layouts

  /** a very low row: the name and the time on two short lines */
  private fun thin(w: Float): RemoteViews {
    val (v, p) = if (w < 200) start(R.layout.halo_now_thin) { time() } else start(R.layout.halo_now_thin)
    if (!calm) { p.face(R.id.w_task_face, R.id.w_task_edge, "hero"); return v }
    p.face(R.id.w_calm_face, R.id.w_calm_edge, "card")
    p.halo(R.id.w_halo, 32, mood)
    v.setTextViewText(R.id.w_say, if (kind == Kind.FREE) say("tapAdd", "Tap to add a task") else says()); p.ink(R.id.w_say, "ink")
    return v
  }

  /** 2 x 1: the task and the time left */
  private fun low(w: Float): RemoteViews {
    val (v, p) = start(R.layout.halo_now_low)
    if (calm) { halo(v, p, R.id.w_calm_face to R.id.w_calm_edge, 46); return v }
    p.face(R.id.w_task_face, R.id.w_task_edge, "hero")
    bar(v, p, room = lines(cur!!.title, 12f, w - 36) <= 2)
    return v
  }

  /** 2 x 2 and taller: the task on its block; under it the time left and the button. The deadline shows when the name leaves room for it. */
  private fun tile(w: Float, h: Float): RemoteViews {
    val (v, p) = start(R.layout.halo_now) { word() }
    if (calm) {
      halo(v, p, R.id.w_calm_card_face to R.id.w_calm_card_edge, 68)
      add(v, p)
      v.show(R.id.w_say_more, kind != Kind.FREE)   // on a free day the button below says it
      if (kind == Kind.FREE) { v.setTextViewText(R.id.w_add_text, say("addOne", "Add a task")); p.ink(R.id.w_add_text, "onMain") }
      return v
    }
    p.face(R.id.w_hero_face, R.id.w_hero_edge, "hero")
    val s = cur!!
    val big = ctx.resources.configuration.fontScale
    val room = h - 124 - (if (kind == Kind.NOW) 13 else 0)   // for the name and the deadline
    due(v, p, room >= 18 + 21 * big * lines(s.title, 18f, w - 40))   // 18 for the deadline; the name may go from 20 to 18 sp for it
    bar(v, p)
    val (time, more) = when {
      kind == Kind.NOW -> time() to d!!.fill("until", "Until {t}", "t" to s.to)
      soon -> time() to d!!.fill("atT", "At {t}", "t" to s.from)
      else -> s.from to if (isToday(s)) say("today", "Today") else say("tomorrow", "Tomorrow")
    }
    v.setTextViewText(R.id.w_big, time); p.ink(R.id.w_big, "ink")
    v.setTextViewText(R.id.w_sub, more); p.ink(R.id.w_sub, "ink2")
    go(v, p)
    return v
  }

  private fun due(v: RemoteViews, p: WidgetPaint, room: Boolean) {
    val on = room && cur!!.due.isNotEmpty()
    v.show(R.id.w_due, on)
    if (on) { v.setTextViewText(R.id.w_due, d!!.fill("due", "Due {date}", "date" to cur!!.due)); p.ink(R.id.w_due, "onHero2") }
  }

  /** 4 x 1: the task, and beside it the one that comes after */
  private fun strip(w: Float): RemoteViews {
    val (v, p) = start(R.layout.halo_next_strip)
    val next = after.firstOrNull()?.takeIf { w >= WIDE }
    v.show(R.id.w_next, next != null)
    if (next != null) {
      p.face(R.id.w_next_face, R.id.w_next_edge, "card")
      v.setTextViewText(R.id.w_then, if (isToday(next)) d!!.fill("thenAt", "Then {t}", "t" to next.from) else tomorrow(next)); p.ink(R.id.w_then, "ink2")
      v.setTextViewText(R.id.w_then_title, next.title); p.ink(R.id.w_then_title, "ink")
      v.setOnClickPendingIntent(R.id.w_next, tap(next, 0))
    }
    if (calm) { halo(v, p, R.id.w_calm_face to R.id.w_calm_edge, 56); add(v, p); return v }
    p.face(R.id.w_task_face, R.id.w_task_edge, "hero")
    val tick = task && next == null && w >= WIDE
    go(v, p); done(v, p, tick)
    val room = w - 32 - (if (next != null) 129 else 0) - (if (task) 56 else 0) - (if (tick) 52 else 0)
    bar(v, p, room = lines(cur!!.title, 12f, room) <= 2)
    return v
  }

  /** nothing to list: one block with HALO */
  private fun free(): RemoteViews {
    val (v, p) = start(R.layout.halo_free)
    halo(v, p, R.id.w_calm_face to R.id.w_calm_edge, 92)
    add(v, p)
    return v
  }

  /** One line of the list: back-to-back sessions of one task on one day fold into one line. */
  private class Row(val first: WidgetData.Ses, val count: Int, val min: Long, val day: Int)

  private val rows: List<Row> by lazy {
    val out = ArrayList<Row>()
    for (s in after) {
      val day = WidgetData.keyOf(s.start)
      val last = out.lastOrNull()
      val min = (s.end - s.start) / 60_000
      if (last != null && !s.fixed && s.task.isNotEmpty() && last.first.task == s.task && last.day == day)
        out[out.size - 1] = Row(last.first, last.count + 1, last.min + min, day)
      else out.add(Row(s, 1, min, day))
    }
    out
  }

  /** each line of the list opens its own task, so each needs its own code */
  private fun tap(s: WidgetData.Ses, i: Int): PendingIntent =
    if (s.task.isEmpty()) SessionWidgets.link(ctx, "halo://today", 12) else SessionWidgets.link(ctx, "halo://task/${s.task}", 40 + i)

  /**
    4 x 2 and taller: the task's block, and under it a block with what comes after. When there is less to list than fits,
    the task's block gets the room: its name grows, and its times and deadline show.
  */
  private fun list(w: Float, h: Float, most: Int): RemoteViews {
    val (v, p) = start(R.layout.halo_next)
    val show = rows.take(most)
    val head = h >= LABEL_FROM && show.isNotEmpty()
    val card = if (show.isEmpty()) 60f else 5f + (if (head) 25f else 0f) + show.size * (if (h < 200) 32f else 38f)
    val top = (h - 21f - card).coerceIn(TASK, TASK + 100)

    if (calm) halo(v, p, R.id.w_calm_face to R.id.w_calm_edge, 62)
    else {
      if (Build.VERSION.SDK_INT >= 31) v.setViewLayoutHeight(R.id.w_task, top, TypedValue.COMPLEX_UNIT_DIP)
      val extra = if (Build.VERSION.SDK_INT >= 31) top - TASK else 0f
      p.face(R.id.w_task_face, R.id.w_task_edge, "hero")
      go(v, p); done(v, p, task && w >= WIDE)
      val room = w - 38 - (if (task) 60 else 0) - (if (task && w >= WIDE) 52 else 0)
      val one = lines(cur!!.title, 15f, room) == 1
      v.setInt(R.id.w_title, "setMaxLines", if (one && extra < 40) 1 else 4)
      v.show(R.id.w_sub, one || extra >= 18)
      v.setTextViewText(R.id.w_sub, "${range(cur)} · ${cur.dur}"); p.ink(R.id.w_sub, "onHero2")
      due(v, p, extra >= (if (one) 18 else 36))
      bar(v, p)
    }

    p.face(R.id.w_next_face, R.id.w_next_edge, "card")
    v.removeAllViews(R.id.w_rows)
    v.show(R.id.w_rows, show.isNotEmpty())
    v.show(R.id.w_none_row, show.isEmpty())
    if (show.isEmpty()) {
      p.halo(R.id.w_none_halo, 44, "hello")
      v.setTextViewText(R.id.w_none, if (busy) say("noMore", "Nothing else today") else say("free", "Free today")); p.ink(R.id.w_none, "ink2")
    }

    v.show(R.id.w_head_row, head)
    if (head) {
      v.setTextViewText(R.id.w_head, if (show[0].day == today) say("comingUp", "Coming up") else say("tomorrow", "Tomorrow")); p.ink(R.id.w_head, "ink3")
      val look = d!!.look(now)
      v.show(R.id.w_look, look.isNotEmpty())
      if (look.isNotEmpty()) { v.setTextViewText(R.id.w_look, look); p.ink(R.id.w_look, "warnFg"); p.tint(R.id.w_look, "setBackgroundTintList", "warnBg") }
    }

    show.forEachIndexed { i, r ->
      val rv = RemoteViews(ctx.packageName, R.layout.halo_next_row)
      val q = WidgetPaint(ctx, rv, d)
      rv.show(R.id.r_line, i > 0); q.fill(R.id.r_line, "line")
      // tomorrow's times say so, unless the label above already does
      val far = r.day != today && !(head && show[0].day != today)
      rv.setTextViewText(R.id.r_time, if (far) say("tomorrow", "Tomorrow") + "\n" + r.first.from else r.first.from); q.ink(R.id.r_time, "ink2")
      rv.setInt(R.id.r_time, "setMaxLines", if (far) 2 else 1)
      q.fill(R.id.r_dot, r.first.dot)
      rv.setTextViewText(R.id.r_title, r.first.title); q.ink(R.id.r_title, "ink")
      rv.show(R.id.r_dur, w >= WIDE)
      rv.setTextViewText(R.id.r_dur, if (r.count > 1) d!!.length(r.min) else r.first.dur); q.ink(R.id.r_dur, "ink3")
      rv.setOnClickPendingIntent(R.id.r_row, tap(r.first, i))
      v.addView(R.id.w_rows, rv)
    }
    return v
  }

  private companion object {
    const val SOON = 60 * 60_000L
    /** from this width on there is room for a second button, a second block and the lengths */
    const val WIDE = 290f
    /** the height of the task's block */
    const val TASK = 86f
    /** from this height on the list has a label */
    const val LABEL_FROM = 251f
    /** what fits under the task: from this height on, this many lines */
    val LISTS = listOf(150f to 1, 176f to 2, 226f to 3, LABEL_FROM to 3, 289f to 4, 327f to 5, 365f to 6, 403f to 7)
  }
}
