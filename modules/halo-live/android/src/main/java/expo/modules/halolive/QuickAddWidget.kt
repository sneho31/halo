package expo.modules.halolive

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.widget.RemoteViews

/**
  The Quick add widget. Widgets can't hold a text field, so a tap opens HALO's add sheet over the home screen with the
  keyboard up, and the mic opens it already listening. Small, it is just those two buttons; wide, HALO asks for the task.
*/
open class QuickAddWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) { refresh(ctx) }
  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, options: Bundle) { refresh(ctx) }

  companion object {
    fun refresh(ctx: Context) {
      val mgr = AppWidgetManager.getInstance(ctx)
      val ids = SessionWidgets.ids(ctx, mgr, QuickAddWidget::class.java, QuickAddSmallWidget::class.java)
      if (ids.isEmpty()) return
      val d = WidgetData.load(ctx)
      for (id in ids) mgr.updateAppWidget(id, views(ctx, d, mgr.getAppWidgetOptions(id)))
    }

    fun views(ctx: Context, d: WidgetData?, o: Bundle?): RemoteViews = when {
      Build.VERSION.SDK_INT >= 31 -> RemoteViews(mapOf(SizeF(100f, 40f) to small(ctx, d), SizeF(WIDE, 40f) to wide(ctx, d)))
      (o?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0) < WIDE -> small(ctx, d)
      else -> wide(ctx, d)
    }

    /** from here on there is room for HALO and his words */
    private const val WIDE = 260f

    private fun small(ctx: Context, d: WidgetData?): RemoteViews {
      val v = RemoteViews(ctx.packageName, R.layout.halo_quick)
      val p = buttons(ctx, v, d)
      p.face(R.id.w_type_face, R.id.w_type_edge, "main"); p.fill(R.id.w_type_icon, "onMain")
      return v
    }

    private fun wide(ctx: Context, d: WidgetData?): RemoteViews {
      val v = RemoteViews(ctx.packageName, R.layout.halo_quick_halo)
      val p = buttons(ctx, v, d)
      p.halo(R.id.w_halo, 62, "hello")
      p.face(R.id.w_card_face, R.id.w_card_edge, "card"); p.fill(R.id.w_tail, "card")
      v.setTextViewText(R.id.w_hint, d?.label("addHint", "Add a task…") ?: "Add a task…"); p.ink(R.id.w_hint, "ink2")
      p.face(R.id.w_plus_face, R.id.w_plus_edge, "main"); p.fill(R.id.w_plus_icon, "onMain")
      return v
    }

    private fun buttons(ctx: Context, v: RemoteViews, d: WidgetData?): WidgetPaint {
      val p = WidgetPaint(ctx, v, d)
      p.base()
      p.face(R.id.w_voice_face, R.id.w_voice_edge, "key"); p.fill(R.id.w_voice_icon, "onKey")
      // the space around the buttons does what the bigger one does
      for (id in intArrayOf(android.R.id.background, R.id.w_type)) v.setOnClickPendingIntent(id, QuickAddActivity.open(ctx, "type", 32))
      v.setOnClickPendingIntent(R.id.w_voice, QuickAddActivity.open(ctx, "voice", 33))
      v.setContentDescription(R.id.w_type, d?.label("byTyping", "Add by typing") ?: "Add by typing")
      v.setContentDescription(R.id.w_voice, d?.label("byVoice", "Add by voice") ?: "Add by voice")
      return p
    }
  }
}

/** Its own entry in the widget panel for 2 x 1: only plus and microphone. */
class QuickAddSmallWidget : QuickAddWidget()
