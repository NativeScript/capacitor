/**
 * The NativeScript side: import it first in src/nativescript/index.ts. These run in the NativeScript runtime, not in
 * the page. Native objects are `any` here; add @nativescript/types-ios or types-android for the platforms' own types.
 */

/** iOS: the topmost presented view controller, to present another from. */
export declare const iosRootViewController: () => any;

/** iOS: calls back for each notification posted under `notificationName`, until the returned observer is removed. */
export declare const iosAddNotificationObserver: (notificationName: string, onReceiveCallback: (notification: any) => void) => any;
export declare const iosRemoveNotificationObserver: (observer: any, notificationName: string) => void;

export declare const runOnUIThread: (func: () => void) => void;

/** Events between native code and the page, which listens with `native.onEvent`. */
export declare const notifyEvent: (name: string, data?: any) => void;
export declare const onEvent: (name: string, callback: Function) => void;
export declare const removeEvent: (name: string, callback?: Function) => void;
