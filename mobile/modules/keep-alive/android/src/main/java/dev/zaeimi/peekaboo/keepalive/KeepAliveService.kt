package dev.zaeimi.peekaboo.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * A foreground service: Android keeps the app's process (and so the camera, the microphone and
 * the connections to parents) alive while its notification shows, even after the app is closed.
 * It also runs a headless JavaScript task that never ends, because React Native pauses its
 * timers when no screen is open and Peekaboo's connections need them.
 */
class KeepAliveService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
    // No time limit, and it may run while the app is on screen too.
    HeadlessJsTaskConfig(TASK, Arguments.createMap(), 0, true)

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    startAsForeground(intent)
    return super.onStartCommand(intent, flags, startId)
  }

  private fun startAsForeground(intent: Intent?) {
    val kind = intent?.getStringExtra(KIND) ?: "camera"
    val title = intent?.getStringExtra(TITLE) ?: "Peekaboo"
    val text = intent?.getStringExtra(TEXT) ?: ""

    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Peekaboo is running", NotificationManager.IMPORTANCE_LOW))
    }
    // Tapping the notification brings the app back.
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
    val notification = builder
      .setContentTitle(title)
      .setContentText(text)
      .setSmallIcon(android.R.drawable.presence_video_online)
      .setOngoing(true)
      .setContentIntent(open)
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val types = if (kind == "camera") {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
      } else {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      }
      startForeground(ID, notification, types)
    } else {
      startForeground(ID, notification)
    }
  }

  companion object {
    const val KIND = "kind"
    const val TITLE = "title"
    const val TEXT = "text"
    private const val TASK = "PeekabooKeepAlive"
    private const val CHANNEL = "peekaboo-running"
    private const val ID = 4201
  }
}
