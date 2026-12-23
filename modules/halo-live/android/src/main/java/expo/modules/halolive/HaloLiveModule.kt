package expo.modules.halolive

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The JavaScript side of the focus pill, the home-screen widgets and the AI model's download (modules/halo-live/index.ts). */
class HaloLiveModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HaloLive")

    Function("show") { json: String ->
      appContext.reactContext?.let { LiveNotice.show(it.applicationContext, json) }
      Unit
    }

    Function("hide") {
      appContext.reactContext?.let { LiveNotice.hide(it.applicationContext) }
      Unit
    }

    /** The home-screen widgets' picture of the day (src/state/widgets.ts): kept, then every widget redraws. */
    Function("setWidgets") { json: String ->
      appContext.reactContext?.applicationContext?.let {
        WidgetData.save(it, json)
        SessionWidgets.refresh(it)
        QuickAddWidget.refresh(it)
      }
      Unit
    }

    /** Close the add sheet that the Quick add widget opened, back to the home screen. */
    Function("closeQuickAdd") {
      (appContext.currentActivity as? QuickAddActivity)?.finish()
      Unit
    }

    /** Fetch the AI model in the background (src/ai/model.ts). False: the phone won't, so HALO has to do it itself. */
    Function("startDownload") { json: String ->
      appContext.reactContext?.applicationContext?.let { ModelDownload.start(it, json) } ?: false
    }

    Function("lookDownload") { name: String ->
      appContext.reactContext?.applicationContext?.let { ModelDownload.look(it, name) } ?: mapOf<String, Any?>("state" to "none")
    }

    Function("dropDownload") { name: String ->
      appContext.reactContext?.applicationContext?.let { ModelDownload.drop(it, name) }
      Unit
    }
  }
}
