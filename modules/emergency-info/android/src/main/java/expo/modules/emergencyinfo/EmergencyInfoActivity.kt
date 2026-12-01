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
  private var selectedIndex: Int? = null

  override fun onResume() {
    super.onResume()
    render()
  }

  @Suppress("DEPRECATION")
  override fun onBackPressed() {
    if (selectedIndex != null) {
      selectedIndex = null
      render()
    } else {
      finish()
    }
  }

  private fun render() {
    val profiles = EmergencyStorage.read(this)
    if (profiles.isEmpty()) {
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
    val profile = selectedIndex?.let(profiles::getOrNull)
    if (profile == null) {
      selectedIndex = null
      profiles.forEachIndexed { index, option ->
        content.addView(Button(this).apply {
          text = listOf(option.name, option.bloodGroup).filter(String::isNotBlank).joinToString(" · ")
          setOnClickListener {
            selectedIndex = index
            render()
          }
        })
      }
    } else {
      addDetails(content, profile)
    }
    content.addView(Button(this).apply {
      val label = if (profile == null) R.string.emergency_close else R.string.emergency_back
      text = getString(label)
      setOnClickListener { onBackPressed() }
    })
    setContentView(ScrollView(this).apply { addView(content) })
    content.requestApplyInsets()
  }

  private fun addDetails(content: LinearLayout, profile: EmergencyProfile) {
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
    section(R.string.emergency_dob, profile.dateOfBirth)
    section(R.string.emergency_address, profile.address)
    section(R.string.emergency_email, profile.email)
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
  }

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density + 0.5f).toInt()
}
