package expo.modules.halolive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The pill's alarm (raise the water, change part) and the user swiping it away (then it stays away). */
class LiveTick : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      LiveNotice.TICK -> LiveNotice.update(context.applicationContext)
      LiveNotice.DISMISS -> LiveNotice.hide(context.applicationContext)
    }
  }
}
