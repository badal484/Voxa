import FirebaseCore
import UIKit
import livekit_react_native

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Voice conversations: set up LiveKit's WebRTC audio before React Native starts.
    LivekitReactNative.setup()
    // Push: only when GoogleService-Info.plist from the Firebase console is in the app.
    if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
      FirebaseApp.configure()
    }
    return true
  }
}
