// T1.9EC: under the iOS scene life cycle (Expo SDK 58) a quick action that starts the app does not
// arrive in launchOptions. Expo forwards it as performActionFor while the app is still starting,
// before JavaScript listens, so expo-quick-actions loses it and the app opens on Forside. This
// subscriber keeps the latest action until JavaScript takes it (cold start and warm start).
import ExpoModulesCore
import UIKit

final class LofShortcutStore: @unchecked Sendable {
  static let shared = LofShortcutStore()
  private let lock = NSLock()
  private var pending: [String: Any]?

  func put(_ item: UIApplicationShortcutItem) {
    var action: [String: Any] = ["id": item.type]
    var params: [String: Any] = [:]
    for (key, value) in item.userInfo ?? [:] {
      if let text = value as? String { params[key] = text }
    }
    action["params"] = params
    lock.lock()
    pending = action
    lock.unlock()
  }

  func take() -> [String: Any]? {
    lock.lock()
    defer { lock.unlock() }
    let action = pending
    pending = nil
    return action
  }
}

public class LofLaunchActionAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    if let item = launchOptions?[.shortcutItem] as? UIApplicationShortcutItem {
      LofShortcutStore.shared.put(item)
    }
    return true
  }

  public func application(_ application: UIApplication, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
    LofShortcutStore.shared.put(shortcutItem)
    completionHandler(true)
  }
}

public class LofLaunchActionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LofLaunchAction")

    // Returns the waiting action once ({ id, params: { href } }), or nil.
    Function("takePending") { () -> [String: Any]? in
      return LofShortcutStore.shared.take()
    }
  }
}
