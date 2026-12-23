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
  val dateOfBirth: String,
  val address: String,
  val email: String,
) {
  fun json(): JSONObject = JSONObject()
    .put("name", name)
    .put("bloodGroup", bloodGroup)
    .put("allergies", JSONArray(allergies))
    .put("conditions", JSONArray(conditions))
    .also { obj -> contact?.let { obj.put("contact", JSONObject().put("name", it.name).put("phone", it.phone)) } }
    .also { obj ->
      if (dateOfBirth.isNotBlank()) obj.put("dateOfBirth", dateOfBirth)
      if (address.isNotBlank()) obj.put("address", address)
      if (email.isNotBlank()) obj.put("email", email)
    }

  companion object {
    fun parse(obj: JSONObject): EmergencyProfile? {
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
      return EmergencyProfile(
        name, obj.optString("bloodGroup").take(10), list("allergies"), list("conditions"), contact,
        obj.optString("dateOfBirth").take(10), obj.optString("address").take(500), obj.optString("email").take(200),
      )
    }
  }
}

internal object EmergencyStorage {
  private fun file(context: Context) =
    File(context.createDeviceProtectedStorageContext().noBackupFilesDir, "emergency-info.json")

  fun parse(json: String): List<EmergencyProfile> = runCatching {
    // The first version wrote one object instead of an array.
    if (json.startsWith("{")) return listOfNotNull(EmergencyProfile.parse(JSONObject(json)))
    val array = JSONArray(json)
    (0 until array.length()).mapNotNull { index -> array.optJSONObject(index)?.let(EmergencyProfile::parse) }
  }.getOrDefault(emptyList())

  fun read(context: Context): List<EmergencyProfile> = runCatching {
    parse(file(context).readText())
  }.getOrDefault(emptyList())

  @Synchronized
  fun save(context: Context, profiles: List<EmergencyProfile>) {
    val destination = file(context)
    val staged = File(destination.parentFile, "${destination.name}.next")
    try {
      FileOutputStream(staged).use { output ->
        output.write(JSONArray(profiles.map { it.json() }).toString().toByteArray(Charsets.UTF_8))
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
