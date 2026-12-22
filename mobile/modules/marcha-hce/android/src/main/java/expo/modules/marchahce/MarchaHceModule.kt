package expo.modules.marchahce

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MarchaHceModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun setServiceEnabled(enabled: Boolean) {
    context.packageManager.setComponentEnabledSetting(
      ComponentName(context, NdefCardService::class.java),
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
  }

  override fun definition() = ModuleDefinition {
    Name("MarchaHce")

    Function("isSupported") {
      context.packageManager.hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION)
    }

    /** Starts answering NFC readers with this URL (or replaces the URL being emitted). */
    Function("start") { url: String ->
      NdefCardService.setUrl(url)
      setServiceEnabled(true)
    }

    /** The emitting screen closed: the pay badge, if any, answers again. */
    Function("stop") {
      NdefCardService.setUrl(null)
      setServiceEnabled(NdefCardService.hasBadge(context))
    }

    /** An employee’s pay link, answered whenever no screen emits, also in the background (null removes it). */
    Function("setBadge") { url: String? ->
      NdefCardService.setBadge(context, url)
      setServiceEnabled(url != null || NdefCardService.hasForeground)
    }

    OnDestroy {
      NdefCardService.setUrl(null)
    }
  }
}
