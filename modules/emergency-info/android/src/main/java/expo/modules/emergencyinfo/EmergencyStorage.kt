package expo.modules.emergencyinfo

import android.content.Context
import android.system.Os
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

internal data class EmergencyContact(val name: String, val phone: String)

internal data class EmergencyProfile(
  val name: String,
  val bloodGroup: String,
  val allergies: List<String>,
  val conditions: List<String>,
  val contact: EmergencyContact?,
) {
  fun json(): String = JSONObject()
    .put("name", name)
    .put("bloodGroup", bloodGroup)
    .put("allergies", JSONArray(allergies))
    .put("conditions", JSONArray(conditions))
    .also { obj -> contact?.let { obj.put("contact", JSONObject().put("name", it.name).put("phone", it.phone)) } }
    .toString()

  companion object {
    fun parse(json: String): EmergencyProfile? = runCatching {
      val obj = JSONObject(json)
      val name = obj.optString("name").trim().take(80)
      if (name.isEmpty()) return null
      fun list(key: String): List<String> {
        val values = obj.optJSONArray(key) ?: return emptyList()
        return (0 until minOf(values.length(), 12)).mapNotNull { index ->
          (values.opt(index) as? String)?.trim()?.take(100)?.takeIf { it.isNotEmpty() }
        }
      }
      val contact = obj.optJSONObject("contact")?.let {
        val contactName = it.optString("name").trim().take(80)
        val phone = it.optString("phone").trim().take(40)
        if (contactName.isNotEmpty() && phone.isNotEmpty()) EmergencyContact(contactName, phone) else null
      }
      EmergencyProfile(name, obj.optString("bloodGroup").take(10), list("allergies"), list("conditions"), contact)
    }.getOrNull()
  }
}

internal object EmergencyStorage {
  private fun file(context: Context) =
    File(context.createDeviceProtectedStorageContext().noBackupFilesDir, "emergency-info.json")

  fun read(context: Context): EmergencyProfile? = runCatching {
    EmergencyProfile.parse(file(context).readText())
  }.getOrNull()

  @Synchronized
  fun save(context: Context, profile: EmergencyProfile) {
    val destination = file(context)
    val staged = File(destination.parentFile, "${destination.name}.next")
    try {
      FileOutputStream(staged).use { output ->
        output.write(profile.json().toByteArray(Charsets.UTF_8))
        output.fd.sync()
      }
      // A same-directory rename keeps an in-progress write invisible to the other process.
      Os.rename(staged.absolutePath, destination.absolutePath)
    } finally {
      staged.delete()
    }
  }

  @Synchronized
  fun clear(context: Context) {
    val destination = file(context)
    File(destination.parentFile, "${destination.name}.next").delete()
    if (destination.exists() && !destination.delete()) throw IllegalStateException("Unable to erase emergency profile")
  }
}
