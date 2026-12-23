package expo.modules.crashlog

import android.util.Log
import timber.log.Timber

// Native modules can record only these fixed events. Never accept a Throwable, path, URI,
// document text or contact details as log input.
enum class NativeLogEvent(internal val priority: Int) {
  DOCUMENT_IMAGE_DECODE_FAILED(Log.WARN),
  DOCUMENT_TEXT_RECOGNITION_FAILED(Log.WARN),
  DOCUMENT_PHOTO_QUALITY_CHECK_FAILED(Log.WARN),
  PDF_RENDERER_OPEN_FAILED(Log.ERROR),
  CAMERA_LAUNCH_FAILED(Log.ERROR),
  CONTACT_PICKER_LAUNCH_FAILED(Log.ERROR),
  CONTACT_PICKER_READ_FAILED(Log.ERROR),
}

object NativeLog {
  private const val MAX_BREADCRUMBS = 32
  private val breadcrumbs = ArrayDeque<String>()

  // Use a dedicated tree so logs from other libraries cannot enter the crash report.
  private val tree: Timber.Tree = if (BuildConfig.DEBUG) {
    Timber.DebugTree()
  } else {
    object : Timber.Tree() {
      override fun isLoggable(tag: String?, priority: Int): Boolean =
        priority == Log.WARN || priority == Log.ERROR

      override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
        val level = if (priority == Log.WARN) "WARN" else "ERROR"
        synchronized(breadcrumbs) {
          if (breadcrumbs.size == MAX_BREADCRUMBS) breadcrumbs.removeFirst()
          breadcrumbs.addLast("$level $message")
        }
      }
    }
  }

  fun record(event: NativeLogEvent) {
    tree.log(event.priority, event.name)
  }

  internal fun recentBreadcrumbs(): String =
    synchronized(breadcrumbs) { breadcrumbs.joinToString("\n") }
}
