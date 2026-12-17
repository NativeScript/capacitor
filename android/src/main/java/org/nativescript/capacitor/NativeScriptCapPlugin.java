package org.nativescript.capacitor;

import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

@CapacitorPlugin(name = "NativeScriptCap")
public class NativeScriptCapPlugin extends Plugin {

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void load() {
        RuntimeChannel.setCapacitorSide(message -> {
            try {
                JSObject data = JSObject.fromJSONObject(new JSONObject(message));
                notifyListeners("fromNativeScript", data);
            } catch (Exception e) {
                Log.e("NativeScriptCap", "dropped malformed bridge payload", e);
            }
        }, getActivity());

        NativeScriptHost.bootIfNeeded(getContext().getApplicationContext());
    }

    @PluginMethod(returnType = PluginMethod.RETURN_NONE)
    public void notify(PluginCall call) {
        String value = call.getString("value");
        if (value == null) {
            return;
        }
        // Relay on the main thread, where the NativeScript runtime lives
        // (plugin calls arrive on Capacitor's executor thread).
        mainHandler.post(() -> RuntimeChannel.toRuntime(value));
    }
}
