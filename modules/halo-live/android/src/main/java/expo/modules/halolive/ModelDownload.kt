package expo.modules.halolive

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.Notification
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.os.PersistableBundle
import android.os.SystemClock
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * The on-phone AI model, fetched by a job that Android keeps going with HALO closed, with a notification that shows how
 * far it is. From Android 14 it is a "user-initiated transfer", which has no time limit; before that Android may pause it
 * now and then. It waits for Wi-Fi by itself and always goes on where it stopped: the file grows as "<name>.part" and
 * gets its real name once it is whole and its checksum is right.
 */
internal object ModelDownload {
  private const val PREFS = "halo_model"
  private const val ASK = "ask" // what is being fetched, until it is here or the user cancels
  private const val FAILED = "failed" // why the last try ended, until the next one
  private const val JOB = 420_842
  const val TRY = "try" // which start a run belongs to: a new one (mobile data is fine too) replaces the old
  private const val CHANNEL = "ai-model"
  const val PROGRESS = 4208 // the notification while it runs
  private const val NOTE = 4209 // and the one for what happened: waiting, here, or failed

  /** Fetch it, or go on where it stopped. False: the phone won't run the job, so HALO has to fetch it itself. */
  fun start(ctx: Context, json: String): Boolean {
    val ask = Ask(json)
    val job = JobInfo.Builder(JOB, ComponentName(ctx, ModelJob::class.java))
      .setRequiredNetworkType(if (ask.mobile) JobInfo.NETWORK_TYPE_ANY else JobInfo.NETWORK_TYPE_UNMETERED)
      .setBackoffCriteria(15_000, JobInfo.BACKOFF_POLICY_LINEAR)
      .setPersisted(true) // also after a restart of the phone
      .setExtras(PersistableBundle().apply { putLong(TRY, System.currentTimeMillis()) })
    if (Build.VERSION.SDK_INT >= 34) job.setUserInitiated(true)
    prefs(ctx).edit().clear().putString(ASK, json).commit()
    val taken = try { jobs(ctx).schedule(job.build()) == JobScheduler.RESULT_SUCCESS } catch (e: Exception) { false }
    if (!taken) prefs(ctx).edit().clear().commit()
    return taken
  }

  /** Where the download is. Once it is whole there is nothing to say here: the file itself is the answer. */
  fun look(ctx: Context, name: String): Map<String, Any?> {
    val ask = asked(ctx)
    val failed = prefs(ctx).getString(FAILED, null)
    val got = part(ctx, name).length()
    return when {
      failed != null -> at(ctx, "failed", got, failed)
      ask == null -> at(ctx, "none", got)
      ModelJob.current != null -> at(ctx, "running", got)
      jobs(ctx).getPendingJob(JOB) != null -> at(ctx, "waiting", got, waitsFor(ctx, ask))
      else -> at(ctx, "failed", got, "stopped") // stopped from the phone's own settings
    }
  }

  /** Cancel the download, or delete the model. */
  fun drop(ctx: Context, name: String) {
    prefs(ctx).edit().clear().commit()
    jobs(ctx).cancel(JOB)
    ModelJob.current?.halt()
    part(ctx, name).delete()
    whole(ctx, name).delete()
    NotificationManagerCompat.from(ctx).run { cancel(PROGRESS); cancel(NOTE) }
  }

  fun asked(ctx: Context): Ask? = prefs(ctx).getString(ASK, null)?.let { try { Ask(it) } catch (e: JSONException) { null } }
  fun part(ctx: Context, name: String) = File(ctx.filesDir, "$name.part")
  fun whole(ctx: Context, name: String) = File(ctx.filesDir, name)

  /** It has ended, whole (`why` = null) or not. The user is told, unless they are in HALO and see it there. */
  fun ended(ctx: Context, ask: Ask, why: String?) {
    val e = prefs(ctx).edit().clear()
    if (why != null) e.putString(FAILED, why)
    e.commit()
    if (!inFront()) note(ctx, ask, if (why == null) "done" else "failed")
  }

  /** The connection went away on the way: say that it goes on by itself. */
  fun waits(ctx: Context, ask: Ask) {
    if (!inFront()) note(ctx, ask, "waiting")
  }

  fun forgetNote(ctx: Context) = NotificationManagerCompat.from(ctx).cancel(NOTE)

  /** What a download that stands still waits for: Wi-Fi, any connection, or only its turn. */
  private fun waitsFor(ctx: Context, ask: Ask): String = when {
    !ask.mobile && (!online(ctx) || net(ctx).isActiveNetworkMetered) -> "wifi"
    !online(ctx) -> "network"
    else -> "turn"
  }

  private fun at(ctx: Context, state: String, got: Long, why: String? = null): Map<String, Any?> =
    mapOf("state" to state, "got" to got.toDouble(), "why" to why, "metered" to (online(ctx) && net(ctx).isActiveNetworkMetered))

  /** The progress notification. `left`: seconds to go, or null when there is nothing to base it on yet. */
  fun progress(ctx: Context, ask: Ask, got: Long, left: Long?): Notification {
    val sofar = ask.say("sofar").replace("{got}", mb(got)).replace("{all}", mb(ask.bytes))
    val time = left?.let { if (it < 60) ask.say("soon") else ask.say("left").replace("{min}", ((it + 30) / 60).toString()) }
    val stop = PendingIntent.getBroadcast(ctx, 0, Intent(ctx, ModelStop::class.java), FLAGS)
    return base(ctx, ask)
      .setContentTitle(ask.say("title").replace("{pct}", percent(got, ask))) // folded up, Android shows only this and the bar
      .setContentText(listOfNotNull(sofar, time).joinToString(" · "))
      .setProgress(1000, (got * 1000 / ask.bytes).toInt(), got == 0L)
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .addAction(0, ask.say("cancel"), stop)
      .build()
  }

  @SuppressLint("MissingPermission")
  private fun note(ctx: Context, ask: Ask, what: String) {
    val text = ask.say(what + "Text").replace("{pct}", percent(part(ctx, ask.name).length(), ask))
    val n = base(ctx, ask).setContentTitle(ask.say(what)).setContentText(text).setAutoCancel(true).build()
    try { NotificationManagerCompat.from(ctx).notify(NOTE, n) } catch (e: SecurityException) { /* not allowed: HALO's page says it */ }
  }

  private fun base(ctx: Context, ask: Ask): NotificationCompat.Builder {
    // quiet: no sound and no pop-up, but in full in the shade and with its icon in the status bar
    NotificationManagerCompat.from(ctx).createNotificationChannel(
      NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW).setName(ask.say("channel")).setShowBadge(false).build(),
    )
    val page = Intent(Intent.ACTION_VIEW, Uri.parse(ask.link)).setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return NotificationCompat.Builder(ctx, CHANNEL).setSmallIcon(icon(ctx)).setColor(0xFF17797A.toInt())
      .setOnlyAlertOnce(true).setShowWhen(false).setContentIntent(PendingIntent.getActivity(ctx, 0, page, FLAGS))
  }

  /** The small picture HALO's reminders use (app.json, expo-notifications). */
  private fun icon(ctx: Context): Int {
    val meta = ctx.packageManager.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA).metaData
    val set = meta?.getInt("expo.modules.notifications.default_notification_icon") ?: 0
    return if (set != 0) set else ctx.applicationInfo.icon
  }

  private fun inFront(): Boolean {
    val me = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(me)
    return me.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }

  private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
  private fun mb(bytes: Long) = ((bytes + 500_000) / 1_000_000).toString()
  private fun percent(got: Long, ask: Ask) = (got * 100 / ask.bytes).toString()
  private fun jobs(ctx: Context) = ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
  private fun net(ctx: Context) = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
  private fun online(ctx: Context) = net(ctx).activeNetwork != null
  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}

/** What to fetch, and the words for its notifications (JSON from src/ai/model.ts). */
internal class Ask(json: String) {
  private val j = JSONObject(json)
  val url: String = j.getString("url")
  val name: String = j.getString("name")
  val bytes: Long = j.getLong("bytes")
  val sha256: String = j.getString("sha256")
  val mobile: Boolean = j.getBoolean("mobile")
  val link: String = j.getString("link")
  fun say(key: String): String = j.getJSONObject("words").getString(key)
}

/** The job. Android starts it when there is a connection of the right kind, stops it when that goes, and starts it again. */
class ModelJob : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    val ask = ModelDownload.asked(this) ?: return false
    ModelDownload.forgetNote(this)
    val run = ModelRun(this, params, ask)
    current?.halt() // one that was replaced
    current = run
    run.show(ModelDownload.part(this, ask.name).length(), null) // Android 14 wants to see it at once
    run.start()
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    val run = current
    if (run != null && run.number != params.extras.getLong(ModelDownload.TRY)) return false // an old one: its successor is running
    run?.halt()
    current = null
    val ask = ModelDownload.asked(this) ?: return false // the user cancelled it
    if (Build.VERSION.SDK_INT < 34) NotificationManagerCompat.from(this).cancel(ModelDownload.PROGRESS)
    if (Build.VERSION.SDK_INT < 31 || params.stopReason == JobParameters.STOP_REASON_CONSTRAINT_CONNECTIVITY) ModelDownload.waits(this, ask)
    return true
  }

  override fun onNetworkChanged(params: JobParameters) { current?.params = params }

  internal companion object {
    @Volatile var current: ModelRun? = null
  }
}

/** One stretch of the download, on its own thread: until the file is whole, Android stops it, or it keeps failing. */
internal class ModelRun(private val job: ModelJob, @Volatile var params: JobParameters, private val ask: Ask) : Thread("halo-model") {
  val number = params.extras.getLong(ModelDownload.TRY)
  @Volatile private var halted = false
  @Volatile private var http: HttpURLConnection? = null
  private var got = 0L
  private var shownAt = 0L
  private var began = 0L // this stretch: when it started, and from how many bytes
  private var from = 0L

  fun halt() {
    halted = true
    interrupt()
    Thread { http?.disconnect() }.start() // ends a read that is waiting for the network
  }

  override fun run() {
    // one at a time: a stretch that was just stopped may still be writing its last bytes
    val why = synchronized(ONE) { if (halted) null else try { fetch() } catch (e: Exception) { "stopped" } }
    // before Android 14 the progress stays up until HALO takes it down (a last update may have come after Cancel)
    if (Build.VERSION.SDK_INT < 34) NotificationManagerCompat.from(job).cancel(ModelDownload.PROGRESS)
    if (halted) return
    ModelDownload.ended(job, ask, why)
    if (ModelJob.current === this) ModelJob.current = null
    job.jobFinished(params, false)
  }

  /** Fetch what is missing. Null: the model is here (or this stretch was stopped). Otherwise why it failed. */
  private fun fetch(): String? {
    val part = ModelDownload.part(job, ask.name)
    var misses = 0 // tries in a row that brought nothing
    began = SystemClock.elapsedRealtime()
    from = part.length()
    while (!halted) {
      val had = part.length()
      if (had < ask.bytes) {
        try { pull(part, had) } catch (e: Refused) { return "stopped" } catch (e: IOException) { /* tried again below */ }
      }
      if (halted) return null
      val has = part.length()
      if (has >= ask.bytes) {
        if (has == ask.bytes && sum(part) == ask.sha256 && !halted && part.renameTo(ModelDownload.whole(job, ask.name))) return null
        if (!halted) part.delete() // not the right file: nothing in it can be used
        return "stopped"
      }
      if (job.filesDir.usableSpace < 20_000_000) { part.delete(); return "space" }
      misses = if (has > had) 0 else misses + 1
      if (misses > 8) return "stopped"
      try { sleep(minOf(30_000L, 1_000L shl misses)) } catch (e: InterruptedException) { return null }
    }
    return null
  }

  private fun pull(part: File, had: Long) {
    val url = URL(ask.url)
    // over the connection the job was given, so a "Wi-Fi only" download never slips onto mobile data
    val net = if (Build.VERSION.SDK_INT >= 28) params.network else null
    val c = (net?.openConnection(url) ?: url.openConnection()) as HttpURLConnection
    http = c
    try {
      c.connectTimeout = 20_000
      c.readTimeout = 30_000
      c.setRequestProperty("Accept-Encoding", "identity")
      if (had > 0) c.setRequestProperty("Range", "bytes=$had-")
      val code = c.responseCode
      if (code != 200 && code != 206) throw if (code in 400..499 && code != 408 && code != 429) Refused() else IOException("HTTP $code")
      got = if (code == 206) had else 0 // a server that can't go on sends it all again
      FileOutputStream(part, code == 206).use { to ->
        c.inputStream.use { stream ->
          val some = ByteArray(1 shl 17)
          while (!halted) {
            val n = stream.read(some)
            if (n < 0) break
            to.write(some, 0, n)
            got += n
            val now = SystemClock.elapsedRealtime()
            if (now - shownAt >= 1000) show(got, left(now))
          }
        }
      }
    } finally {
      http = null
      c.disconnect()
    }
  }

  /** Seconds to go at the speed of this stretch, once there is enough of it to tell. */
  private fun left(now: Long): Long? {
    val ms = now - began
    val done = got - from
    return if (ms < 5_000 || done <= 0) null else (ask.bytes - got) * ms / done / 1000
  }

  @SuppressLint("MissingPermission")
  fun show(got: Long, left: Long?) {
    shownAt = SystemClock.elapsedRealtime()
    val n = ModelDownload.progress(job, ask, got, left)
    try {
      if (Build.VERSION.SDK_INT >= 34) job.setNotification(params, ModelDownload.PROGRESS, n, JobService.JOB_END_NOTIFICATION_POLICY_REMOVE)
      else NotificationManagerCompat.from(job).notify(ModelDownload.PROGRESS, n)
    } catch (e: Exception) { /* not allowed, or the job has just ended: the download itself doesn't need it */ }
  }

  private fun sum(file: File): String {
    val md = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { s ->
      val some = ByteArray(1 shl 20)
      while (!halted) { val n = s.read(some); if (n < 0) break; md.update(some, 0, n) }
    }
    return md.digest().joinToString("") { "%02x".format(it) }
  }

  private class Refused : IOException()
  private companion object { val ONE = Any() }
}

/** Cancel, on the progress notification. */
class ModelStop : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val ctx = context.applicationContext
    ModelDownload.asked(ctx)?.let { ModelDownload.drop(ctx, it.name) }
  }
}
