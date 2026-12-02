package expo.modules.homewidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// The app tells the widget what to show (src/widget/homeWidget.ts) whenever the pinned cards or app
// lock change; the widget keeps it and redraws.
class HomeWidgetModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("HomeWidget")

    // The snapshot contains lock state, pinned document labels and JPEG thumbnails.
    Function("update") { json: String ->
      CardsWidgetProvider.save(context, json)
      CardsWidgetProvider.redrawAll(context)
    }

    Function("isHomePinSupported") {
      AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported
    }

    AsyncFunction("requestHomePin") {
      val manager = AppWidgetManager.getInstance(context)
      manager.isRequestPinAppWidgetSupported &&
        manager.requestPinAppWidget(ComponentName(context, CardsWidgetProvider::class.java), null, null)
    }.runOnQueue(Queues.MAIN)
  }
}
