import Foundation
import Capacitor

@objc(NativeScriptCapPlugin)
public class NativeScriptCapPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeScriptCapPlugin"
    public let jsName = "NativeScriptCap"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "notify", returnType: CAPPluginReturnNone)
    ]

    override public func load() {
        NativeScriptHost.shared.bootIfNeeded()
        NativeScriptHost.shared.attach(plugin: self)
    }

    @objc func notify(_ call: CAPPluginCall) {
        guard let value = call.getString("value") else { return }
        NativeScriptHost.shared.receiveFromWebView(value)
    }
}
