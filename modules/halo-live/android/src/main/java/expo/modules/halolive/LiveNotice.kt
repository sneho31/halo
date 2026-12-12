package expo.modules.halolive

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.graphics.drawable.IconCompat

/**
 * The focus pill: one ongoing notification that Android 16 shows as a Live Update (a pill in the status bar and a
 * card at the top of the shade and the lock screen). Older phones show it as a normal notification.
 * It keeps itself up to date about once a minute with an alarm, so it stays right while HALO is closed.
 */
internal object LiveNotice {
  private const val PREFS = "halo_live"
  private const val KEY = "payload"
  private const val CHANNEL = "focus-live"
  private const val ID = 4207
  const val TICK = "expo.modules.halolive.TICK"
  const val DISMISS = "expo.modules.halolive.DISMISS"
  private const val ICON_PX = 96
  private const val RIDER_PX = 112

  // Asking Android to show it as a Live Update, and the pill's short text. The names exist from Android 16 QPR1;
  // older Android 16 builds (and Samsung's) read the same extras.
  private val EXTRA_PROMOTE = platform("EXTRA_REQUEST_PROMOTED_ONGOING", "android.requestPromotedOngoing")
  private val EXTRA_CRITICAL = platform("EXTRA_SHORT_CRITICAL_TEXT", "android.shortCriticalText")

  fun show(ctx: Context, json: String) {
    prefs(ctx).edit().putString(KEY, json).apply()
    update(ctx)
  }

  fun hide(ctx: Context) {
    prefs(ctx).edit().remove(KEY).apply()
    alarms(ctx).cancel(tick(ctx))
    main.removeCallbacksAndMessages(null)
    NotificationManagerCompat.from(ctx).cancel(ID)
  }

  /**
   * Draw the pill for this moment and plan the next update (none while paused or once it's done). Two clocks: a
   * timer that is on time while HALO's process is still around, and an alarm for when it isn't (the alarm may be
   * a little late, as HALO doesn't ask for exact alarms).
   */
  fun update(ctx: Context) {
    main.removeCallbacksAndMessages(null)
    val json = prefs(ctx).getString(KEY, null) ?: return
    val p = try { LivePayload(json) } catch (e: Exception) { hide(ctx); return }
    if (p.parts.isEmpty()) { hide(ctx); return }
    val now = System.currentTimeMillis()
    val st = p.stateAt(now)
    post(ctx, p, st, now)
    if (!st.paused && !st.finished) {
      val toBoundary = (st.leftMs / p.speed).toLong() + 300
      val every = (60_000 / p.speed).toLong().coerceIn(1_000, 60_000)
      val wait = minOf(toBoundary, every)
      alarms(ctx).set(AlarmManager.RTC, now + wait, tick(ctx))
      val app = ctx.applicationContext
      main.postDelayed({ update(app) }, wait)
    }
  }

  private val main = Handler(Looper.getMainLooper())

  @SuppressLint("MissingPermission")
  private fun post(ctx: Context, p: LivePayload, st: LiveState, now: Long) {
    val nm = NotificationManagerCompat.from(ctx)
    if (!nm.areNotificationsEnabled()) return
    nm.createNotificationChannel(
      NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_DEFAULT)
        .setName(p.labels.channel).setSound(null, null).setVibrationEnabled(false).setShowBadge(false).build(),
    )

    val night = (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    val accent = if (night) 0xFF6CCBC7.toInt() else 0xFF17797A.toInt()
    val rest = if (night) 0xFFFFB088.toInt() else 0xFFD9773F.toInt()
    val onBreak = !st.finished && !p.parts[st.index].focus
    val eyes = when {
      st.finished -> "happy"
      onBreak && !st.paused -> "rest"
      else -> "open"
    }
    val level = if (st.finished) 1f else (st.banked.toFloat() / maxOf(1L, p.focusTotal)).coerceIn(0f, 1f)
    val line = when {
      st.finished -> p.doneLine
      st.paused -> p.pausedLine
      else -> p.lines.getOrElse(st.index) { "" }
    }

    val b = NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(IconCompat.createWithBitmap(LiveArt.icon(p.glyph, level, eyes, st.finished, ICON_PX)))
      .setContentTitle(p.title)
      .setContentText(line)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
      .setColor(accent)
      .setContentIntent(link(ctx, p.url, 0))
      .setDeleteIntent(PendingIntent.getBroadcast(ctx, 1, Intent(ctx, LiveTick::class.java).setAction(DISMISS), FLAGS))

    // the pill's text: the phone counts down the time itself; words only when the time stands still
    val critical: String? = when {
      st.finished -> p.labels.done
      st.paused -> p.labels.paused
      p.speed != 1.0 -> clock(st.leftMs) // demo speeds: the phone's own countdown would run at real time
      else -> null
    }
    if (critical == null) {
      b.setWhen(now + st.leftMs).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
    } else {
      b.setShowWhen(false)
    }

    // the session as a bar: focus parts in teal, breaks in apricot, the mascot riding along
    val total = p.total
    val gone = minOf(st.elapsed, total)
    if (Build.VERSION.SDK_INT >= 36) {
      val segments = p.parts.map { NotificationCompat.ProgressStyle.Segment(maxOf(1, (it.ms / 1000).toInt())).setColor(if (it.focus) accent else rest) }
      b.setStyle(
        NotificationCompat.ProgressStyle()
          .setProgressSegments(segments)
          .setProgress((gone / 1000).toInt())
          .setProgressTrackerIcon(IconCompat.createWithBitmap(LiveArt.rider(p.glyph, eyes, st.finished, RIDER_PX))),
      )
    } else {
      b.setProgress((total / 1000).toInt(), (gone / 1000).toInt(), false)
    }

    // two buttons at most, in HALO's words; each opens HALO, which does the rest
    val acts = when {
      st.finished -> listOf(p.labels.more to "more", p.labels.finish to "finish")
      st.paused -> listOf(p.labels.resume to "resume", p.labels.finish to "finish")
      onBreak -> listOf(p.labels.skip to "skip", p.labels.finish to "finish")
      else -> listOf(p.labels.pause to "pause", p.labels.finish to "finish")
    }
    acts.forEachIndexed { i, (label, act) -> b.addAction(0, label, link(ctx, "${p.url}?act=$act", i + 1)) }

    b.addExtras(Bundle().apply {
      putBoolean(EXTRA_PROMOTE, true)
      if (critical != null) putCharSequence(EXTRA_CRITICAL, critical)
    })
    try { nm.notify(ID, b.build()) } catch (e: SecurityException) { /* notifications were turned off */ }
  }

  private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

  private fun link(ctx: Context, url: String, code: Int): PendingIntent {
    val i = Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(ctx, code, i, FLAGS)
  }

  private fun tick(ctx: Context): PendingIntent =
    PendingIntent.getBroadcast(ctx, 0, Intent(ctx, LiveTick::class.java).setAction(TICK), FLAGS)

  private fun alarms(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun clock(ms: Long): String {
    val s = (ms + 999) / 1000
    return "${s / 60}:${(s % 60).toString().padStart(2, '0')}"
  }

  private fun platform(name: String, fallback: String): String =
    try { Notification::class.java.getField(name).get(null) as? String ?: fallback } catch (e: Throwable) { fallback }
}
