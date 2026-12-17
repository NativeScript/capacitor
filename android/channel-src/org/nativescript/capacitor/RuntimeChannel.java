package org.nativescript.capacitor;

/**
 * The metadata-facing half of the Android bridge. Deliberately free of any
 * Capacitor imports so platform metadata for the bridge can be generated from
 * android.jar + the NativeScript runtime + this jar alone — no compilation of
 * the consuming app required. The Capacitor plugin registers itself here from
 * plain Java; the NativeScript-side JS talks only to this class.
 */
public final class RuntimeChannel {

    /** Implemented from NativeScript JS via the runtime's dynamic interface proxy. */
    public interface Listener {
        void onMessage(String message);
    }

    /** Implemented by the Capacitor plugin in plain Java. */
    public interface CapacitorSide {
        void onRuntimeMessage(String message);
    }

    private static volatile Listener runtimeListener;
    private static volatile CapacitorSide capacitorSide;
    private static volatile android.app.Activity activity;

    private RuntimeChannel() {}

    // ---- called from the NativeScript runtime (JS) ----

    public static void setListener(Listener listener) {
        runtimeListener = listener;
    }

    public static void toCapacitor(String message) {
        CapacitorSide side = capacitorSide;
        if (side != null) {
            side.onRuntimeMessage(message);
        }
    }

    public static android.app.Activity getActivity() {
        return activity;
    }

    // ---- called from the Capacitor plugin (Java) ----

    public static void setCapacitorSide(CapacitorSide side, android.app.Activity currentActivity) {
        capacitorSide = side;
        activity = currentActivity;
    }

    public static void toRuntime(String message) {
        Listener listener = runtimeListener;
        if (listener != null) {
            listener.onMessage(message);
        }
    }
}
