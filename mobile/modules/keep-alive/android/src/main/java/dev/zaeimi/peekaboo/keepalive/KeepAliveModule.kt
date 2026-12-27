package dev.zaeimi.peekaboo.keepalive

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Starts and stops the service that keeps Peekaboo running (camera, microphone and its network
 * connections) when the app is closed or the screen is off. See KeepAliveService.
 */
class KeepAliveModule : Module() {
  private val meter = SoundMeter()

  override fun definition() = ModuleDefinition {
    Name("PeekabooKeepAlive")

    // kind: "camera" (a baby screen or car seat phone) or "listen" (a parent's phone that plays sound).
    Function("start") { kind: String, title: String, text: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val intent = Intent(context, KeepAliveService::class.java)
        .putExtra(KeepAliveService.KIND, kind)
        .putExtra(KeepAliveService.TITLE, title)
        .putExtra(KeepAliveService.TEXT, text)
      ContextCompat.startForegroundService(context, intent)
    }

    Function("stop") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      context.stopService(Intent(context, KeepAliveService::class.java))
    }

    // How loud the room is, for a baby screen that listens for crying while nobody watches.
    Function("startMeter") { meter.start() }
    Function("takeLevel") { meter.take() }
    Function("stopMeter") { meter.stop() }

    OnDestroy { meter.stop() }
  }
}
