package expo.modules.halolive

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

/**
  HALO's add sheet over the home screen, opened from the Quick add widget. A see-through window running the
  "quickadd" screen (src/widgets/QuickAddRoot.tsx) on the same JavaScript as the app, so a task added here is in
  HALO's plan at once. `mode` is "type" (keyboard up) or "voice" (listening straight away).
*/
class QuickAddActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(null) }

  override fun getMainComponentName(): String = "quickadd"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    object : DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled) {
      override fun getLaunchOptions(): Bundle = Bundle().apply { putString("mode", intent?.getStringExtra(MODE) ?: "type") }
    }

  companion object {
    const val MODE = "mode"

    fun open(ctx: Context, mode: String, code: Int): PendingIntent {
      val i = Intent(ctx, QuickAddActivity::class.java).putExtra(MODE, mode)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
      return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
  }
}
