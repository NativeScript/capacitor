package org.nativescript.capacitor;

import android.content.Context;
import android.util.Log;

import com.tns.Runtime;
import com.tns.RuntimeHelper;

import java.io.File;

/**
 * Boots and owns the embedded NativeScript runtime for the app's lifetime.
 * RuntimeHelper handles library loading, asset extraction (public/internal/
 * metadata into filesDir), StaticConfiguration, and ts_helpers.js — from any
 * Context, with no Application subclass and no app-file modifications.
 */
public final class NativeScriptHost {

    private static final String TAG = "NativeScriptCap";
    private static Runtime runtime;

    private NativeScriptHost() {}

    public static synchronized void bootIfNeeded(Context context) {
        if (runtime != null) {
            return;
        }

        Runtime rt = RuntimeHelper.initRuntime(context);
        if (rt == null) {
            Log.e(TAG, "NativeScript runtime failed to initialize");
            return;
        }
        runtime = rt;

        File bundle = new File(context.getFilesDir(), "public/nativescript/index.js");
        if (bundle.exists()) {
            runtime.runModule(bundle);
        } else {
            Log.e(TAG, "public/nativescript/index.js not found; NativeScript code not started");
        }
    }
}
