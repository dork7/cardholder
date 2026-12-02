package expo.modules.homewidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.SizeF
import androidx.core.os.BundleCompat
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// The pinned document grid reads the snapshot sealed by HomeWidgetModule.update. Opening a document
// uses the existing deep link, with the usual app-lock check on entry.
class CardsWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    for (id in widgetIds) manager.updateAppWidget(id, render(context, id))
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, widgetId: Int, options: Bundle) {
    manager.updateAppWidget(widgetId, render(context, widgetId))
  }

  companion object {
    private const val PREFS = "doc_keeper_widget"
    private const val KEY = "state"
    private const val KEY_ALIAS = "doc_keeper_widget"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_BYTES = 12
    // The app's links: expo-router opens app/card/[id].tsx and app/edit/[id].tsx from them.
    private const val APP_LINK = "cardholder://"
    private const val ADD_CARD_LINK = "${APP_LINK}edit/new"
    private const val CARD_LINK = "${APP_LINK}card/"

    private const val TARGETS_PER_WIDGET = 12
    private const val OPEN_APP_TARGET = 10
    private const val ADD_CARD_TARGET = 11
    private const val DEFAULT_HEIGHT = 216
    private const val MAX_THUMBNAIL_EDGE = 128

    // Card ids are random hex from the app; anything else is never put in a link.
    private val CARD_ID = Regex("^[A-Za-z0-9_-]{1,64}$")

    fun save(context: Context, json: String) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, seal(json)).apply()
    }

    private fun load(context: Context): JSONObject? {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val sealed = prefs.getString(KEY, null) ?: return null
      // Anything unreadable (e.g. left unsealed by 1.0.9) is dropped; the app saves it again when it next opens.
      return runCatching { JSONObject(open(sealed)) }.getOrElse {
        prefs.edit().remove(KEY).apply()
        null
      }
    }

    private fun seal(text: String): String {
      val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key()) }
      return Base64.encodeToString(cipher.iv + cipher.doFinal(text.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
    }

    private fun open(sealed: String): String {
      val bytes = Base64.decode(sealed, Base64.NO_WRAP)
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, IV_BYTES))
      return String(cipher.doFinal(bytes, IV_BYTES, bytes.size - IV_BYTES), Charsets.UTF_8)
    }

    private fun key(): SecretKey {
      val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      (store.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
      val spec = KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()
      return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(spec) }.generateKey()
    }

    fun redrawAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, CardsWidgetProvider::class.java))
      for (id in ids) manager.updateAppWidget(id, render(context, id))
    }

    private fun render(context: Context, widgetId: Int): RemoteViews {
      val state = load(context)
      val options = AppWidgetManager.getInstance(context).getAppWidgetOptions(widgetId)
      val keyguard = options.getInt(AppWidgetManager.OPTION_APPWIDGET_HOST_CATEGORY) == AppWidgetProviderInfo.WIDGET_CATEGORY_KEYGUARD
      val locked = keyguard && state?.optBoolean("locked") == true
      val cards = if (locked) null else state?.optJSONArray("cards")
      val previews = (0 until minOf(cards?.length() ?: 0, 9)).mapNotNull { index ->
        val card = cards?.optJSONObject(index) ?: return@mapNotNull null
        val id = card.optString("id")
        if (!CARD_ID.matches(id)) return@mapNotNull null
        val edge = if (card.optBoolean("blur")) 4 else MAX_THUMBNAIL_EDGE
        Cell(id, card.optString("name"), card.optString("note"), card.optBoolean("warn"), thumbnail(card.optString("thumbnail"), edge))
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val sizes = BundleCompat.getParcelableArrayList(options, AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF::class.java)
        if (!sizes.isNullOrEmpty()) {
          return RemoteViews(sizes.associateWith { layout(context, widgetId, locked, previews, it) })
        }
      }
      val landscape = context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
      val width = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
      val height = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, DEFAULT_HEIGHT)
        .takeIf { it > 0 } ?: DEFAULT_HEIGHT
      return layout(context, widgetId, locked, previews, SizeF(width.toFloat(), height.toFloat()))
    }

    private data class Cell(val id: String, val name: String, val note: String, val warn: Boolean, val image: Bitmap?)

    private fun layout(context: Context, widgetId: Int, locked: Boolean, cards: List<Cell>, size: SizeF): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.doc_keeper_cards_widget)
      val columns = if (size.width >= 420) 3 else 2
      val rows = when {
        size.height >= 340 -> 3
        size.height >= 204 -> 2
        else -> 1
      }
      val visible = cards.take(columns * rows)
      views.setOnClickPendingIntent(R.id.doc_keeper_widget, openApp(context, widgetId))
      views.setOnClickPendingIntent(R.id.doc_keeper_add, link(context, ADD_CARD_LINK, requestCode(widgetId, ADD_CARD_TARGET)))
      views.setViewVisibility(R.id.doc_keeper_message, if (visible.isEmpty()) View.VISIBLE else View.GONE)
      views.setTextViewText(
        R.id.doc_keeper_message,
        context.getString(if (locked) R.string.doc_keeper_widget_locked else R.string.doc_keeper_widget_empty),
      )
      views.removeAllViews(R.id.doc_keeper_grid)
      visible.chunked(columns).forEachIndexed { rowIndex, cardsInRow ->
        val row = RemoteViews(context.packageName, R.layout.doc_keeper_widget_grid_row)
        for (col in 0 until columns) {
          val cell = RemoteViews(context.packageName, R.layout.doc_keeper_widget_grid_cell)
          val card = cardsInRow.getOrNull(col)
          if (card == null) {
            cell.setViewVisibility(R.id.doc_keeper_cell, View.INVISIBLE)
          } else {
            cell.setTextViewText(R.id.doc_keeper_name, card.name)
            cell.setTextViewText(R.id.doc_keeper_note, card.note)
            cell.setViewVisibility(R.id.doc_keeper_note, if (card.warn) View.VISIBLE else View.GONE)
            card.image?.let { cell.setImageViewBitmap(R.id.doc_keeper_thumbnail, it) }
            cell.setOnClickPendingIntent(R.id.doc_keeper_cell, link(context, CARD_LINK + card.id, requestCode(widgetId, rowIndex * columns + col)))
          }
          row.addView(R.id.doc_keeper_grid_row, cell)
        }
        views.addView(R.id.doc_keeper_grid, row)
      }
      return views
    }

    private fun thumbnail(encoded: String, edge: Int): Bitmap? {
      if (encoded.isEmpty()) return null
      return runCatching {
        val bytes = Base64.decode(encoded, Base64.DEFAULT)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 2 * edge) sample *= 2
        val decode = BitmapFactory.Options().apply { inSampleSize = sample }
        val preview = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, decode) ?: return null
        // Bound the total RemoteViews bitmap size, even when a large widget shows all nine items.
        val scale = minOf(1f, edge.toFloat() / maxOf(preview.width, preview.height))
        if (scale == 1f) preview else Bitmap.createScaledBitmap(
          preview,
          (preview.width * scale).toInt().coerceAtLeast(1),
          (preview.height * scale).toInt().coerceAtLeast(1),
          true,
        )
      }.getOrNull()
    }

    private fun requestCode(widgetId: Int, target: Int) = widgetId * TARGETS_PER_WIDGET + target

    // Opens a screen in this app by its link; expo-router takes it from there.
    private fun link(context: Context, url: String, requestCode: Int): PendingIntent {
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun openApp(context: Context, widgetId: Int): PendingIntent {
      val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: Intent(Intent.ACTION_VIEW, Uri.parse(APP_LINK)).setPackage(context.packageName)
      return PendingIntent.getActivity(context, requestCode(widgetId, OPEN_APP_TARGET), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
  }
}
