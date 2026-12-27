package dev.zaeimi.peekaboo.keepalive

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import kotlin.math.max
import kotlin.math.sqrt

/**
 * Measures how loud the room is and nothing else: each tenth of a second of sound becomes one
 * number and is overwritten by the next. No sound is kept, written or handed to the app.
 */
class SoundMeter {
  private var run: Run? = null

  /** Opens the microphone. False when it is blocked or taken. */
  @Synchronized
  fun start(): Boolean {
    if (run?.isAlive == true) return true
    run = null
    val record = open() ?: return false
    run = Run(record).also { it.start() }
    return true
  }

  /** The loudest moment since the last call (RMS, 0 to 1), or -1 when the microphone gave nothing. */
  @Synchronized
  fun take(): Double = run?.take() ?: -1.0

  @Synchronized
  fun stop() {
    val r = run ?: return
    run = null
    r.on = false
    r.join(500)
  }

  @SuppressLint("MissingPermission") // without the permission this throws or stays uninitialized: both are handled
  private fun open(): AudioRecord? {
    var record: AudioRecord? = null
    try {
      val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      // The same source as a call uses, so this phone's own lullabies are filtered out where it can.
      record = AudioRecord(
        MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE,
        AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, max(min, CHUNK * 4),
      )
      if (record.state == AudioRecord.STATE_INITIALIZED) {
        record.startRecording()
        if (record.recordingState == AudioRecord.RECORDSTATE_RECORDING) return record
      }
    } catch (_: SecurityException) {
    } catch (_: IllegalArgumentException) {
    } catch (_: IllegalStateException) {
    }
    record?.release()
    return null
  }

  private class Run(private val record: AudioRecord) : Thread("peekaboo-sound-meter") {
    @Volatile var on = true
    private var peak = -1.0

    @Synchronized
    fun take(): Double = peak.also { peak = -1.0 }

    @Synchronized
    private fun heard(rms: Double) { peak = max(peak, rms) }

    override fun run() {
      val buf = ShortArray(CHUNK)
      try {
        while (on) {
          val n = record.read(buf, 0, buf.size)
          if (n < 0) break
          // During a phone call Android hands out silence: that is not hearing.
          if (n == 0 || silenced()) continue
          var sum = 0.0
          for (i in 0 until n) sum += buf[i].toDouble() * buf[i]
          heard(sqrt(sum / n) / 32768.0)
        }
      } finally {
        try { record.stop() } catch (_: IllegalStateException) {}
        record.release()
      }
    }

    private fun silenced(): Boolean =
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && record.activeRecordingConfiguration?.isClientSilenced == true
  }

  private companion object {
    const val RATE = 16_000
    const val CHUNK = RATE / 10
  }
}
