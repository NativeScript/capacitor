import Foundation
import Capacitor
import NativeScriptRuntimeShim

/// Bridges the Capacitor plugin lifecycle to the embedded NativeScript runtime.
/// Metadata resolution order: app override in public/nativescript/, then the
/// SDK metadata in NativeScriptDefaultMetadata.framework — no linker section,
/// no build phases, no Xcode project changes.
public final class NativeScriptHost {
    public static let shared = NativeScriptHost()

    /// Bridge transport: NSNotificationCenter, so the NS-side JS needs only
    /// SDK classes already present in every metadata bin.
    static let toRuntime = Notification.Name("org.nativescript.capacitor.toRuntime")
    static let fromRuntime = Notification.Name("org.nativescript.capacitor.fromRuntime")

    private weak var plugin: CAPPlugin?
    private var runtimeObserver: NSObjectProtocol?

    private init() {}

    public func bootIfNeeded() {
        guard !NSCRuntimeHost.shared.isRunning else { return }
        guard let publicDir = Bundle.main.resourceURL?.appendingPathComponent("public") else {
            CAPLog.print("⚡️  NativeScript: app bundle has no public directory; runtime not started")
            return
        }

        // Observe runtime replies before booting so no message can race the bridge.
        if runtimeObserver == nil {
            runtimeObserver = NotificationCenter.default.addObserver(
                forName: Self.fromRuntime, object: nil, queue: .main
            ) { [weak self] note in
                self?.forwardToWebView(note)
            }
        }

        #if arch(arm64)
        let metadataName = "metadata-arm64.bin"
        #else
        let metadataName = "metadata-x86_64.bin"
        #endif
        let overridePath = publicDir.appendingPathComponent("nativescript/\(metadataName)").path
        let metadataPath = FileManager.default.fileExists(atPath: overridePath) ? overridePath : nil

        #if DEBUG
        let logToConsole = true
        #else
        let logToConsole = false
        #endif

        let booted = NSCRuntimeHost.shared.boot(
            withBaseDir: publicDir.path,
            applicationPath: "nativescript",
            metadataPath: metadataPath,
            isDebug: false,
            logToSystemConsole: logToConsole
        )
        if !booted {
            CAPLog.print("⚡️  NativeScript: runtime failed to boot (see log above)")
        }
    }

    func attach(plugin: CAPPlugin) {
        self.plugin = plugin
    }

    /// Webview → NativeScript: relay the marshalled message to the runtime on
    /// the main thread, where the runtime lives (plugin calls arrive on
    /// Capacitor's dispatch queue).
    func receiveFromWebView(_ message: String) {
        DispatchQueue.main.async {
            NotificationCenter.default.post(
                name: Self.toRuntime,
                object: nil,
                userInfo: ["payload": message]
            )
        }
    }

    /// NativeScript → webview: runtime replies arrive as JSON payloads.
    private func forwardToWebView(_ note: Notification) {
        guard let payload = note.userInfo?["payload"] as? String,
              let data = payload.data(using: .utf8),
              let dict = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            CAPLog.print("⚡️  NativeScript: dropped malformed bridge payload")
            return
        }
        plugin?.notifyListeners("fromNativeScript", data: dict)
    }
}
