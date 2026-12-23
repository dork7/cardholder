package expo.modules.emergencyinfo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

internal object EmergencyNotification {
  private const val CHANNEL = "doc_keeper_emergency_info"
  private const val ID = 0x444b454d

  fun canNotify(context: Context): Boolean {
    val manager = context.getSystemService(NotificationManager::class.java)
    val channel = manager.getNotificationChannel(CHANNEL) ?: NotificationChannel(
      CHANNEL, context.getString(R.string.emergency_title), NotificationManager.IMPORTANCE_LOW,
    ).apply {
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      manager.createNotificationChannel(this)
    }
    return manager.areNotificationsEnabled() && channel.importance != NotificationManager.IMPORTANCE_NONE
  }

  fun update(context: Context) {
    val manager = context.getSystemService(NotificationManager::class.java)
    if (EmergencyStorage.read(context).isEmpty() || !canNotify(context)) {
      manager.cancel(ID)
      return
    }
    val title = context.getString(R.string.emergency_title)
    val launch = Intent(context, EmergencyInfoActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
    val open = PendingIntent.getActivity(context, ID, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    manager.notify(ID, Notification.Builder(context, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle(title)
      .setContentText(context.getString(R.string.emergency_open))
      .setContentIntent(open)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .build())
  }
}

class EmergencyBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action in setOf(Intent.ACTION_LOCKED_BOOT_COMPLETED, Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED)) {
      EmergencyNotification.update(context)
    }
  }
}
