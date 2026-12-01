package expo.modules.emergencyinfo

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class EmergencyInfoModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("EmergencyInfo")
    Function("canNotify") { EmergencyNotification.canNotify(context) }
    AsyncFunction("write") { json: String ->
      val profiles = EmergencyStorage.parse(json)
      require(profiles.isNotEmpty()) { "Invalid emergency profiles" }
      EmergencyStorage.save(context, profiles)
      EmergencyNotification.update(context)
    }
    AsyncFunction("clear") {
      EmergencyStorage.clear(context)
      EmergencyNotification.update(context)
    }
  }
}
