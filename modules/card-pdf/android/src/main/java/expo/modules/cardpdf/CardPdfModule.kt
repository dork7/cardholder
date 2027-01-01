package expo.modules.cardpdf

import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.graphics.pdf.PdfRendererPreV
import android.graphics.pdf.content.PdfPageTextContent
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.ext.SdkExtensions
import androidx.core.content.FileProvider
import expo.modules.crashlog.NativeLog
import expo.modules.crashlog.NativeLogEvent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private class PdfException(message: String, cause: Throwable? = null) : CodedException("E_PDF", message, cause)
private class PdfLockedException(cause: Throwable) : CodedException("E_PDF_LOCKED", "The PDF is password protected", cause)

// Renders one page of a PDF to a JPEG in the cache folder: the page a PDF card shows as its picture,
// and the pages of the card view and the page picker. The caller deletes the JPEG.
class CardPdfModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  // The open share sheet's call, resolved when the sheet closes.
  private var pendingShare: Promise? = null

  // The renderer takes ownership of the descriptor once it opens successfully.
  private fun <T> openPdf(uri: String, open: (ParcelFileDescriptor) -> T): T {
    val descriptor = context.contentResolver.openFileDescriptor(Uri.parse(uri), "r")
      ?: throw PdfException("Could not open the PDF")
    return try {
      open(descriptor)
    } catch (e: SecurityException) {
      descriptor.close()
      throw PdfLockedException(e)
    } catch (e: Exception) {
      descriptor.close()
      NativeLog.record(NativeLogEvent.PDF_RENDERER_OPEN_FAILED)
      throw PdfException("Could not open the PDF", e)
    }
  }

  private fun pageText(contents: List<PdfPageTextContent>, maxLength: Int): String = buildString {
    for (content in contents) {
      if (content.text.isBlank()) continue
      if (isNotEmpty()) append('\n')
      append(content.text.take(maxLength - length))
      if (length >= maxLength) break
    }
  }

  // Draw each selected label across the middle of an outgoing copy. A light fill with a dark
  // outline stays readable over both pale documents and dark photos.
  private fun drawWatermarks(canvas: Canvas, width: Int, height: Int, texts: List<String>) {
    if (texts.isEmpty()) return
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(180, 255, 255, 255)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      textAlign = Paint.Align.CENTER
    }
    val outline = Paint(fill).apply {
      color = Color.argb(170, 20, 35, 30)
      style = Paint.Style.STROKE
      strokeWidth = max(2f, width * 0.003f)
    }
    val gap = minOf(width, height) * 0.14f
    val center = (texts.size - 1) / 2f
    canvas.save()
    canvas.rotate(-25f, width / 2f, height / 2f)
    texts.forEachIndexed { index, raw ->
      val text = raw.take(80)
      fill.textSize = minOf(width, height) * 0.075f
      val measured = fill.measureText(text)
      if (measured > width * 0.84f) fill.textSize *= width * 0.84f / measured
      outline.textSize = fill.textSize
      val y = height / 2f + (index - center) * gap
      canvas.drawText(text, width / 2f, y, outline)
      canvas.drawText(text, width / 2f, y, fill)
    }
    canvas.restore()
  }

  override fun definition() = ModuleDefinition {
    Name("CardPdf")

    // Android 15+ and some Android 12–14 devices expose the text layer. Null or empty text
    // sends that page through the same on-device OCR path as a scanned page.
    AsyncFunction("readPageText") { uri: String, page: Int, maxLength: Int ->
      when {
        Build.VERSION.SDK_INT >= 35 ->
          openPdf(uri, ::PdfRenderer).use { pdf ->
            pdf.openPage(page).use { pageText(it.textContents, maxLength) }
          }
        Build.VERSION.SDK_INT >= 31 && SdkExtensions.getExtensionVersion(31) >= 13 ->
          openPdf(uri, ::PdfRendererPreV).use { pdf ->
            pdf.openPage(page).use { pageText(it.textContents, maxLength) }
          }
        else -> null
      }
    }

    // `page` is zero-based and clamped to the last page.
    AsyncFunction("renderPage") { uri: String, page: Int, maxEdge: Double ->
      openPdf(uri, ::PdfRenderer).use {
        if (it.pageCount == 0) throw PdfException("The PDF has no pages")
        val bitmap = it.openPage(page.coerceIn(0, it.pageCount - 1)).use { pdfPage ->
          val scale = maxEdge / max(pdfPage.width, pdfPage.height)
          val bitmap = Bitmap.createBitmap(
            (pdfPage.width * scale).roundToInt(),
            (pdfPage.height * scale).roundToInt(),
            Bitmap.Config.ARGB_8888
          )
          // PDF pages are often transparent; JPEG would turn that black, so paint paper white first.
          bitmap.eraseColor(Color.WHITE)
          pdfPage.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
          bitmap
        }
        val out = File(context.cacheDir, "pdf-${UUID.randomUUID()}.jpg")
        val width = bitmap.width
        val height = bitmap.height
        try {
          out.outputStream().use { stream -> bitmap.compress(Bitmap.CompressFormat.JPEG, 90, stream) }
        } finally {
          bitmap.recycle()
        }
        mapOf(
          "uri" to Uri.fromFile(out).toString(),
          "pageCount" to it.pageCount,
          "width" to width,
          "height" to height
        )
      }
    }

    // JPEGs → one PDF, a page per image, in the cache folder: a card's front and back shared as a
    // single file. The caller deletes it.
    AsyncFunction("imagesToPdf") { uris: List<String> ->
      val document = PdfDocument()
      try {
        uris.forEachIndexed { index, uri ->
          val bitmap = BitmapFactory.decodeFile(Uri.parse(uri).path) ?: throw PdfException("Could not read an image")
          try {
            val page = document.startPage(PdfDocument.PageInfo.Builder(bitmap.width, bitmap.height, index + 1).create())
            page.canvas.drawBitmap(bitmap, 0f, 0f, null)
            document.finishPage(page)
          } finally {
            bitmap.recycle()
          }
        }
        val out = File(context.cacheDir, "pdf-${UUID.randomUUID()}.pdf")
        out.outputStream().use { document.writeTo(it) }
        Uri.fromFile(out).toString()
      } finally {
        document.close()
      }
    }

    AsyncFunction("watermarkImage") { uri: String, texts: List<String> ->
      val original = BitmapFactory.decodeFile(Uri.parse(uri).path) ?: throw PdfException("Could not read an image")
      val marked = Bitmap.createBitmap(original.width, original.height, Bitmap.Config.ARGB_8888)
      try {
        val canvas = Canvas(marked)
        canvas.drawBitmap(original, 0f, 0f, null)
        drawWatermarks(canvas, marked.width, marked.height, texts)
        val out = File(File(context.cacheDir, "share").apply { mkdirs() }, "share-watermark-${UUID.randomUUID()}.jpg")
        out.outputStream().use { stream -> marked.compress(Bitmap.CompressFormat.JPEG, 92, stream) }
        Uri.fromFile(out).toString()
      } finally {
        original.recycle()
        marked.recycle()
      }
    }

    // JPEGs → one JPEG, top to bottom at the width of the widest, shrunk so neither side passes `maxEdge`.
    AsyncFunction("stackImages") { uris: List<String>, maxEdge: Int ->
      val sizes = uris.map { uri ->
        BitmapFactory.Options().apply { inJustDecodeBounds = true }.also { BitmapFactory.decodeFile(Uri.parse(uri).path, it) }
      }
      if (sizes.isEmpty() || sizes.any { it.outWidth <= 0 || it.outHeight <= 0 }) throw PdfException("Could not read an image")
      val widest = sizes.maxOf { it.outWidth }.toFloat()
      val fullHeights = sizes.map { it.outHeight * widest / it.outWidth }
      val scale = min(1f, maxEdge / max(widest, fullHeights.sum()))
      val width = max(1, (widest * scale).toInt())
      val heights = fullHeights.map { max(1, (it * scale).toInt()) }
      val stacked = Bitmap.createBitmap(width, heights.sum(), Bitmap.Config.ARGB_8888)
      try {
        val canvas = Canvas(stacked)
        canvas.drawColor(Color.WHITE)
        val paint = Paint(Paint.FILTER_BITMAP_FLAG)
        var top = 0
        uris.forEachIndexed { index, uri ->
          val bitmap = BitmapFactory.decodeFile(Uri.parse(uri).path) ?: throw PdfException("Could not read an image")
          try {
            canvas.drawBitmap(bitmap, null, Rect(0, top, width, top + heights[index]), paint)
          } finally {
            bitmap.recycle()
          }
          top += heights[index]
        }
        // The app empties this folder at launch, in case it was closed before the picture was saved.
        val out = File(File(context.cacheDir, "shared").apply { mkdirs() }, "merged-${UUID.randomUUID()}.jpg")
        try {
          // compress reports a failed encode by returning false, not by throwing.
          val encoded = out.outputStream().use { stream -> stacked.compress(Bitmap.CompressFormat.JPEG, 92, stream) }
          if (!encoded) throw PdfException("Could not encode the merged image")
        } catch (e: Exception) {
          out.delete()
          throw e
        }
        Uri.fromFile(out).toString()
      } finally {
        stacked.recycle()
      }
    }

    AsyncFunction("watermarkPdf") { uri: String, texts: List<String> ->
      openPdf(uri, ::PdfRenderer).use { source ->
        val document = PdfDocument()
        try {
          for (index in 0 until source.pageCount) {
            source.openPage(index).use { page ->
              val scale = 1600f / max(page.width, page.height)
              val width = max(1, (page.width * scale).roundToInt())
              val height = max(1, (page.height * scale).roundToInt())
              val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
              try {
                bitmap.eraseColor(Color.WHITE)
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                val outputPage = document.startPage(PdfDocument.PageInfo.Builder(width, height, index + 1).create())
                outputPage.canvas.drawBitmap(bitmap, 0f, 0f, null)
                drawWatermarks(outputPage.canvas, width, height, texts)
                document.finishPage(outputPage)
              } finally {
                bitmap.recycle()
              }
            }
          }
          val out = File(File(context.cacheDir, "share").apply { mkdirs() }, "share-watermark-${UUID.randomUUID()}.pdf")
          out.outputStream().use { document.writeTo(it) }
          Uri.fromFile(out).toString()
        } finally {
          document.close()
        }
      }
    }

    // Several cache files in one share sheet, in the order given (Export as image sends each PDF page).
    // Resolves once the sheet closes; the caller deletes the files afterwards.
    AsyncFunction("shareFiles") { uris: List<String>, mimeType: String, promise: Promise ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      if (uris.isEmpty()) throw PdfException("Nothing to share")
      val shared = ArrayList(uris.map { uri ->
        val path = Uri.parse(uri).path ?: throw PdfException("Not a file: $uri")
        FileProvider.getUriForFile(context, "${context.packageName}.FileSystemFileProvider", File(path))
      })
      val send = if (shared.size == 1) {
        Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, shared[0])
      } else {
        Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, shared)
      }
      send.type = mimeType
      // ClipData carries the read grant for every file to the receiving app.
      send.clipData = ClipData.newRawUri(null, shared[0]).apply { shared.drop(1).forEach { addItem(ClipData.Item(it)) } }
      send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      val chooser = Intent.createChooser(send, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      pendingShare?.resolve(null)
      pendingShare = promise
      try {
        activity.startActivityForResult(chooser, SHARE_REQUEST)
      } catch (e: Exception) {
        pendingShare = null
        promise.reject(PdfException("Could not open the share sheet", e))
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != SHARE_REQUEST) return@OnActivityResult
      pendingShare?.resolve(null)
      pendingShare = null
    }
  }
}

private const val SHARE_REQUEST = 0x5ade
