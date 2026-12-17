import type { customNativeAPI, nativeAPI, nativeLogType } from './nativeapi';

export type { customNativeAPI, nativeLogType, NativeProperty } from './nativeapi';

export interface NativeScriptCapPlugin {
  notify(options: { value: any }): void;
}

export declare const NativeScriptCap: NativeScriptCapPlugin;

/**
 * The `native` proxy: every dot-notation access marshalls to the NativeScript
 * runtime. Inactive in a plain browser. Extend `customNativeAPI` from your
 * app's src/native-custom.d.ts to type your own helpers.
 */
export declare const native: typeof nativeAPI & customNativeAPI;

/** Log to the native console through the bridge. */
export declare const nativeLog: nativeLogType;

/** Enable/disable verbose bridge marshalling logs (off by default). */
export declare const nativeDebug: (enabled?: boolean) => void;
