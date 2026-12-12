package expo.modules.halolive

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The JavaScript side of the focus pill (modules/halo-live/index.ts). */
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
  }
}
