package expo.modules.emergencyinfo

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class EmergencyInfoActivity : Activity() {
  override fun onResume() {
    super.onResume()
    val profile = EmergencyStorage.read(this)
    if (profile == null) {
      finish()
      return
    }

    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    val spacing = dp(20)
    val content = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(spacing, spacing, spacing, spacing)
      setOnApplyWindowInsetsListener { view, insets ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
          view.setPadding(spacing + bars.left, spacing + bars.top, spacing + bars.right, spacing + bars.bottom)
        }
        insets
      }
    }
    content.addView(TextView(this).apply {
      text = getString(R.string.emergency_title)
      textSize = 18f
      isAccessibilityHeading = true
    })
    content.addView(TextView(this).apply {
      text = profile.name
      textSize = 32f
      setPadding(0, dp(10), 0, dp(6))
      isAccessibilityHeading = true
    })
    fun section(label: Int, value: String) {
      if (value.isBlank()) return
      content.addView(TextView(this).apply {
        text = getString(label)
        textSize = 16f
        isAccessibilityHeading = true
        setPadding(0, dp(20), 0, dp(4))
      })
      content.addView(TextView(this).apply { text = value; textSize = 18f })
    }
    section(R.string.emergency_blood, profile.bloodGroup)
    section(R.string.emergency_allergies, profile.allergies.joinToString("\n"))
    section(R.string.emergency_conditions, profile.conditions.joinToString("\n"))
    profile.contact?.let { contact ->
      section(R.string.emergency_contact, "${contact.name}\n${contact.phone}")
      content.addView(Button(this).apply {
        text = getString(R.string.emergency_call, contact.name)
        setOnClickListener {
          try {
            startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", contact.phone, null)))
          } catch (_: ActivityNotFoundException) {
            Toast.makeText(this@EmergencyInfoActivity, R.string.emergency_no_dialler, Toast.LENGTH_SHORT).show()
          }
        }
      })
    }
    content.addView(Button(this).apply {
      text = getString(R.string.emergency_close)
      setOnClickListener { finish() }
    })
    setContentView(ScrollView(this).apply { addView(content) })
    content.requestApplyInsets()
  }

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density + 0.5f).toInt()
}
