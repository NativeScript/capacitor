// NativeScript-side bridge for @nativescript/capacitor.
// iOS transport is NSNotificationCenter (present in every metadata bin), so the
// bridge needs no custom metadata: Swift posts webview messages on
// `toRuntime` and observes replies on `fromRuntime`.

// Marshall values over the bridge
const NS_MARSHALL_STARTUP = 0;
const NS_MARSHALL_STRING = 1;
const NS_MARSHALL_FUNCTION = 2;
const NS_MARSHALL_CONSTRUCTOR = 3;
const NS_MARSHALL_GET = 4;
const NS_MARSHALL_SET = 5;
const NS_MARSHALL_PLATFORM = 6;
const NS_MARSHALL_CALLBACK = 7;

const NS_MARSHALL_CONSOLE = 1000;

const NSCAP_TO_RUNTIME = 'org.nativescript.capacitor.toRuntime';
const NSCAP_FROM_RUNTIME = 'org.nativescript.capacitor.fromRuntime';

declare var global, org, com, android, androidx, java;
declare var NSObject, NSNotification, NSNotificationCenter, NSDictionary, UIApplication, interop;
declare var CFRunLoopGetMain, CFRunLoopPerformBlock, CFRunLoopWakeUp, kCFRunLoopDefaultMode;

/**
 * Runs the page's code in the global scope. A direct eval would see this file's names and, once bundled, the
 * project's own, so a top-level function that shares a name with a `native` helper would be called in its place.
 */
function evaluate(code: string, names: Record<string, unknown>) {
  return new Function(...Object.keys(names), code)(...Object.values(names));
}

let NativeBridge;
class NativeInterface {
  static instance = null;
  _active: boolean = false;
  _source: any = null;
  _listener: any = null;
  _capacitor: any = null;
  _debugging = false;
  _objectTracking = {};
  _isFunction = {};
  _page = 0;
  sendResponse: any;

  constructor() {
    if (NativeInterface.instance) {
      return NativeInterface.instance;
    }
    NativeInterface.instance = this;
    this._source = null;

    if (global.android) {
      this.sendResponse = this._sendResponseAndroid;
      // RuntimeChannel is deliberately Capacitor-free so bridge metadata needs
      // only android.jar + the runtime + the channel. The Listener interface is
      // implemented via the runtime's dynamic proxy — no static bindings.
      const channel = (<any>org).nativescript.capacitor.RuntimeChannel;
      this._listener = new (<any>(
        org
      )).nativescript.capacitor.RuntimeChannel.Listener({
        onMessage: (message: string) => {
          NativeInterface.instance.handleMessage({
            data: JSON.parse(message),
          });
        },
      });
      channel.setListener(this._listener);
      global.androidCapacitorActivity = channel.getActivity();
    } else {
      this.sendResponse = this._sendResponseIOS;

      // Receive webview messages relayed by the Swift plugin
      this._listener = createNotificationObserver((notification: any) => {
        const payload = notification.userInfo
          ? notification.userInfo.objectForKey('payload')
          : null;
        if (payload != null) {
          NativeInterface.instance.handleMessage({
            data: JSON.parse('' + payload),
          });
        }
      });
      NSNotificationCenter.defaultCenter.addObserverSelectorNameObject(
        this._listener,
        'onReceive',
        NSCAP_TO_RUNTIME,
        null,
      );
    }
  }

  _createCallback(value) {
    let id = parseInt(value.substr(15), 10);
    const page = this._page;
    return (...args) => {
      if (page !== this._page) {
        return;
      }
      this.sendResponse({
        tracking: -1,
        id: id,
        cmd: NS_MARSHALL_CALLBACK,
        args: args,
      });
    };
  }

  _setupCallbacks(values) {
    if (values == null) {
      return values;
    }
    if (typeof values === 'number') {
      return values;
    }
    if (typeof values === 'string') {
      if (values.startsWith('__NS_CALLBACK__')) {
        values = this._createCallback(values);
      }
    } else if (Array.isArray(values)) {
      for (let i = 0; i < values.length; i++) {
        values[i] = this._setupCallbacks(values[i]);
      }
    } else {
      let keys = Object.keys(values);
      for (let i = 0; i < keys.length; i++) {
        values[keys[i]] = this._setupCallbacks(values[keys[i]]);
      }
    }
    return values;
  }

  handleMessage(msg: any) {
    runOnUIThread(() => {
      if (this._debugging && msg.data && msg.data.cmd !== 1000) {
        console.log(msg.data);
      }
      if (msg.data.extra != null) {
        msg.data.extra = this._setupCallbacks(msg.data.extra);
      }
      switch (msg.data.cmd) {
        case NS_MARSHALL_STARTUP:
          this._active = true;
          // A page that loads numbers its objects and callbacks from the start again.
          this._page++;
          this._objectTracking = {};
          this._isFunction = {};
          this.sendResponse({
            tracking: -1,
            cmd: NS_MARSHALL_PLATFORM,
            platform: !!(<any>global).android,
          });
          break;

        case NS_MARSHALL_STRING:
          this.handleStringCommand(msg.data);
          break;

        case NS_MARSHALL_FUNCTION:
          this.handleFunctionCommand(msg.data);
          break;

        case NS_MARSHALL_CONSTRUCTOR:
          this.handleConstructorCommand(msg.data);
          break;

        case NS_MARSHALL_GET:
          this.handleGetCommand(msg.data);
          break;

        case NS_MARSHALL_SET:
          this.handleSetCommand(msg.data);
          break;

        case NS_MARSHALL_CONSOLE:
          if (this._debugging) {
            console.log('Ionic:', msg.data.log);
          }
          break;

        default:
          console.log('Unknown Message', msg.data.cmd);
      }
    });
  }

  _sendResponseAndroid(msg) {
    try {
      (<any>org).nativescript.capacitor.RuntimeChannel.toCapacitor(
        JSON.stringify(msg),
      );
    } catch (err) {
      console.error(err);
    }
  }

  _sendResponseIOS(msg) {
    if (this._debugging) {
      console.log('Sending Response to ios', msg);
    }
    const userInfo = NSDictionary.dictionaryWithObjectForKey(
      JSON.stringify(msg),
      'payload',
    );
    NSNotificationCenter.defaultCenter.postNotificationNameObjectUserInfo(
      NSCAP_FROM_RUNTIME,
      null,
      userInfo,
    );
  }

  runGetCommand(parent: any, command: string) {
    if (parent) {
      command = 'parent.' + command;
    }
    if (this._debugging) {
      console.log('Running Command', command);
    }
    return evaluate(`return ${command};`, { parent });
  }

  runFunctionCommand(
    parent: any,
    command: string,
    thisArg: any,
    variables: any,
  ) {
    if (parent) {
      command = 'parent.' + command;
    }
    if (this._debugging) {
      console.log('Running Command', command, thisArg, variables);
    }
    return evaluate(`return ${command}(...variables);`, { parent, variables });
  }

  runConstructorCommand(parent: any, command: string, variables: any) {
    if (parent) {
      command = 'parent.' + command;
    }
    if (this._debugging) {
      console.log('Running Command', command, variables);
    }
    return evaluate(`return new ${command}(...variables);`, { parent, variables });
  }

  runSetCommand(parent: any, curObject: any, command: string, value: string) {
    if (parent) {
      command = 'parent.' + command;
    } else if (curObject) {
      command = 'curObject';
    }

    if (this._debugging) {
      console.log('Running Command', command + ' =', value);
    }
    evaluate(`${command} = value;`, { parent, curObject, value });
  }

  handleGetCommand(msg: any) {
    let parent;
    if (msg.parentObject) {
      parent = this._objectTracking[msg.parentObject];
    }

    try {
      let result;
      if (this._isFunction[msg.nextObjID]) {
        result = this._objectTracking[msg.nextObjID];
      } else {
        result = this.runGetCommand(parent, msg.value);
      }
      this.sendResponse({
        tracking: msg.tracking,
        result: toWebValue(result),
      });
    } catch (err) {
      if (this._debugging) {
        console.log('HandleGetCommand Error:', err, err.stack);
      }
      this.sendResponse({
        tracking: msg.tracking,
        error: err ? err.toString() : null,
      });
      return;
    }
  }

  handleSetCommand(msg: any) {
    let parent, curObject;
    if (msg.parentObject) {
      parent = this._objectTracking[msg.parentObject];
    }
    if (typeof this._objectTracking[msg.nextObjID] !== 'undefined') {
      parent = null;
      curObject = this._objectTracking[msg.nextObjID];
    }

    try {
      this.runSetCommand(parent, curObject, msg.value, msg.extra);
      this.sendResponse({ tracking: msg.tracking });
    } catch (err) {
      if (this._debugging) {
        console.log('HandleSetCommand Error:', err, err.stack);
      }
      this.sendResponse({
        tracking: msg.tracking,
        error: err ? err.toString() : null,
      });
      return;
    }
  }

  handleFunctionCommand(msg: any) {
    let parent;
    if (msg.parentObject) {
      parent = this._objectTracking[msg.parentObject];
    }

    try {
      let thisArg = msg.thisArg;
      if (this._isFunction[msg.parentObject]) {
        thisArg = parent;
      }

      let result = this.runFunctionCommand(
        parent,
        msg.value,
        thisArg,
        msg.extra,
      );
      const respond = (value: any) => {
        this._objectTracking[msg.nextObjID] = value;
        this._isFunction[msg.nextObjID] = true;
        this.sendResponse({ tracking: msg.tracking, result: value ?? null });
      };
      if (result instanceof Promise) {
        result.then(respond).catch(err =>
          this.sendResponse({ tracking: msg.tracking, error: String(err) }),
        );
      } else {
        respond(result);
      }
    } catch (err) {
      if (this._debugging) {
        console.log('HandleFunctionCommand Error:', err, err.stack);
      }
      this.sendResponse({
        tracking: msg.tracking,
        error: err ? err.toString() : null,
      });
      return;
    }
  }

  handleConstructorCommand(msg: any) {
    let parent;
    if (msg.parentObject) {
      parent = this._objectTracking[msg.parentObject];
    }

    try {
      let result = this.runConstructorCommand(parent, msg.value, msg.extra);
      this._objectTracking[msg.nextObjID] = result;
      this._isFunction[msg.nextObjID] = true;
      this.sendResponse({ tracking: msg.tracking, result: result });
    } catch (err) {
      if (this._debugging) {
        console.log('HandleConstructCommand Error:', err, err.stack);
      }
      this.sendResponse({
        tracking: msg.tracking,
        error: err ? err.toString() : null,
      });
      return;
    }
  }

  handleStringCommand(msg: any) {
    if (msg.results === false) {
      try {
        if (msg.value.startsWith('native.')) {
          (0, eval)(msg.value.substr(7));
        } else {
          (0, eval)(msg.value);
        }
      } catch (err) {
        this.sendResponse({
          tracking: msg.tracking,
          error: err ? err.toString() : null,
        });
        return;
      }
      this.sendResponse({ tracking: msg.tracking });
      return;
    } else {
      try {
        const result = (0, eval)(msg.value);
        if (msg.nextObjID > 0) {
          this._objectTracking[msg.nextObjID] = result;
          this.sendResponse({
            tracking: msg.tracking,
            result: result.toString() ?? '',
          });
        }
      } catch (err) {
        this.sendResponse({
          tracking: msg.tracking,
          error: err ? err.toString() : 'Unknown error',
        });
        return;
      }
    }
  }
}

/** What `.get` answers: JSON values as they are, native objects by their description. */
function toWebValue(value: any) {
  if (value == null) {
    return null;
  }
  if (typeof value !== 'object' && typeof value !== 'function') {
    return typeof value === 'bigint' ? value.toString() : value;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto === Object.prototype || Array.isArray(value)) {
    return value;
  }
  return value.toString();
}

export const iosRootViewController = () => {
  if (global.android) {
    console.log('iosRootViewController is iOS only.');
  } else {
    const app = UIApplication.sharedApplication;
    const win =
      app.keyWindow ||
      (app.windows && app.windows.count > 0 && app.windows.objectAtIndex(0));
    let vc = win.rootViewController;
    while (vc && vc.presentedViewController) {
      vc = vc.presentedViewController;
    }
    return vc;
  }
};

let iosNotificationObserverClass;
let iosNotificationObservers: Array<any>;

// NSObject.extend keeps this bundler-agnostic: ES `class X extends NSObject`
// only registers with the runtime after the NativeClass webpack transformer
// rewrites it, and this bridge must work from any plain bundle.
function ensureNotificationObserverClass() {
  if (iosNotificationObserverClass) {
    return;
  }

  iosNotificationObserverClass = NSObject.extend(
    {
      onReceive: function (notification: any): void {
        if (this._onReceiveCallback) {
          this._onReceiveCallback(notification);
        }
      },
    },
    {
      name: 'NSCapNotificationObserver',
      exposedMethods: {
        onReceive: { returns: interop.types.void, params: [NSNotification] },
      },
    },
  );
}

function createNotificationObserver(
  onReceiveCallback: (notification: any) => void,
) {
  ensureNotificationObserverClass();
  const observer = iosNotificationObserverClass.new();
  observer._onReceiveCallback = onReceiveCallback;
  return observer;
}

export const iosAddNotificationObserver = (
  notificationName: string,
  onReceiveCallback: (notification: any) => void,
) => {
  const observer = createNotificationObserver(onReceiveCallback);
  NSNotificationCenter.defaultCenter.addObserverSelectorNameObject(
    observer,
    'onReceive',
    notificationName,
    null,
  );
  if (!iosNotificationObservers) {
    iosNotificationObservers = [];
  }
  iosNotificationObservers.push(observer);
  return observer;
};

export const iosRemoveNotificationObserver = (
  observer: any,
  notificationName: string,
) => {
  if (iosNotificationObservers) {
    const index = iosNotificationObservers.indexOf(observer);
    if (index >= 0) {
      iosNotificationObservers.splice(index, 1);
      NSNotificationCenter.defaultCenter.removeObserverNameObject(
        observer,
        notificationName,
        null,
      );
    }
  }
};

export const runOnUIThread = (function () {
  if (global.android) {
    return function (func) {
      if (func) {
        func();
      }
    };
  } else {
    const runloop = CFRunLoopGetMain();
    return function (func) {
      if (runloop && func) {
        CFRunLoopPerformBlock(runloop, kCFRunLoopDefaultMode, func);
        CFRunLoopWakeUp(runloop);
      } else if (func) {
        func();
      }
    };
  }
})();

/**
 * Communicate platform api events back/forth between custom native api
 * development and the Capacitor app.
 */

let nsCapEventHandlers: { [key: string]: Array<Function> };

export const notifyEvent = (name: string, data?: any) => {
  if (nsCapEventHandlers && nsCapEventHandlers[name]) {
    for (const callback of nsCapEventHandlers[name]) {
      callback(data);
    }
  }
};
global.notifyEvent = notifyEvent;

export const onEvent = (name: string, callback: Function) => {
  if (!nsCapEventHandlers) {
    nsCapEventHandlers = {};
  }
  if (!nsCapEventHandlers[name]) {
    nsCapEventHandlers[name] = [];
  }
  nsCapEventHandlers[name].push(callback);
};
global.onEvent = onEvent;

export const removeEvent = (name: string, callback?: Function) => {
  if (nsCapEventHandlers && nsCapEventHandlers[name]) {
    if (callback) {
      const index = nsCapEventHandlers[name].findIndex(cb => cb === callback);
      if (index > -1) {
        nsCapEventHandlers[name].splice(index, 1);
      }
    } else {
      delete nsCapEventHandlers[name];
    }
  }
};
global.removeEvent = removeEvent;

if (typeof NativeBridge === 'undefined') {
  NativeBridge = new NativeInterface();
  // NSNotificationCenter doesn't retain its observers, and loaded as an ES module this file's top-level
  // variables can be collected once it has run, which would silently drop every message from the page.
  global.__nativeScriptCapacitorBridge = NativeBridge;
  global.isAndroid = !!global.android;
  global.isIOS = !global.android;
  global.native = global;
}
