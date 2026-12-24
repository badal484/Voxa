package app.voxa

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.livekit.reactnative.LiveKitReactNative
import com.livekit.reactnative.audio.AudioType

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
        },
    )
  }

  override fun onCreate() {
    // Voice conversations: two-way call audio (echo cancellation, earpiece/speaker routing).
    // Must run before React Native starts.
    LiveKitReactNative.setup(this, AudioType.CommunicationAudioType())
    super.onCreate()
    createNotificationChannels()
    loadReactNative(this)
  }

  /** The channels the API sends to (see CHANNEL in notifications.service.ts); learners can mute each one. */
  private fun createNotificationChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(NotificationManager::class.java) ?: return
    listOf(
      Triple("reminders", R.string.channel_reminders, NotificationManager.IMPORTANCE_DEFAULT),
      Triple("progress", R.string.channel_progress, NotificationManager.IMPORTANCE_DEFAULT),
      Triple("offers", R.string.channel_offers, NotificationManager.IMPORTANCE_LOW),
      Triple("account", R.string.channel_account, NotificationManager.IMPORTANCE_HIGH),
    ).forEach { (id, name, importance) ->
      manager.createNotificationChannel(NotificationChannel(id, getString(name), importance))
    }
  }
}
