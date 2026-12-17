import { Capacitor, registerPlugin } from '@capacitor/core';

import type { NativeScriptCapPlugin } from './definitions';
import { NativeScriptCapWeb } from './web';

const NativeScriptCap = registerPlugin<NativeScriptCapPlugin>(
  'NativeScriptCap',
  {
    web: () => new NativeScriptCapWeb(),
  },
);

export * from './definitions';
export { NativeScriptCap };

// Verbose bridge marshalling logs; off by default, toggle via nativeDebug(true)
let DEBUGGING = false;
export const nativeDebug = (enabled = true): void => {
  DEBUGGING = enabled !== false;
};
(window as any).nativeDebug = nativeDebug;

if (typeof (window as any).native === 'undefined') {
  const NS_PROXY_ID = 'NS$id';
  const NS_PROXY = 'NS$proxy';
  const NS_PROXY_PROP = 'NS$prop';
  const NS_PROXY_FULL_PROP = 'NS$fullProp';
  const NS_PROXY_CHILDREN = 'NS$children';
  const NS_PROXY_PARENT = 'NS$parent';
  const NS_PROXY_VALUE = 'NS$value';
  const NS_PROXY_IS_FUNCTION = 'NS$isFunction';
  const NS_FUNCTION_PENDING = 'NS$FunctionPending';
  const NS_FUNCTION_PENDING_LIST = 'NS$FunctionPendingList';
  const NS_PROXY_HAS_WAITING_VALUE = 'NS$hasWaitingValue';
  const NS_PROXY_ERROR = 'NS$error';

  /** Errors cross the bridge as text, such as `TypeError: x is not a function`. */
  const toError = (text: unknown) => new Error(String(text).replace(/^Error: /, ''));

  const NS_MARSHALL_STARTUP = 0;
  const NS_MARSHALL_STRING = 1;
  const NS_MARSHALL_FUNCTION = 2;
  const NS_MARSHALL_CONSTRUCTOR = 3;
  const NS_MARSHALL_GET = 4;
  const NS_MARSHALL_SET = 5;
  const NS_MARSHALL_PLATFORM = 6;
  const NS_MARSHALL_CALLBACK = 7;
  const NS_MARSHALL_CONSOLE = 1000;

  const native_handler = {
    get: function (target: any, prop: any, receiver: any) {
      if (prop === 'isAndroid') {
        return Capacitor.getPlatform() === 'android';
      } else if (prop === 'isIOS') {
        return Capacitor.getPlatform() === 'ios';
      }
      if (prop === '__func') {
        return target;
      } else if (prop === '__isProxy') {
        return true;
      } else if (prop === 'run' || prop === 'get') {
        return function (value: any) {
          return NativeScriptProxy.instance.marshallString(
            value,
            prop === 'get',
          );
        };
      } else {
        return NativeScriptProxy.instance._getter(target, prop, receiver);
      }
    },
    set: function (target: any, prop: any, value: any, receiver: any) {
      return NativeScriptProxy.instance._setter(target, prop, value, receiver);
    },
    construct: function () {
      throw new Error(
        "You are not supposed to do `new native()`, try nativeLog('hi');",
      );
    },
    apply: function () {
      throw new Error(
        "You are not supposed to do `native()`, try nativeLog('hi');",
      );
    },
  };

  const sub_handler = {
    construct: function (target: any, argsList: any, newTarget: any) {
      target[NS_PROXY_IS_FUNCTION] = true;
      if (typeof target[NS_FUNCTION_PENDING] !== 'number') {
        target[NS_FUNCTION_PENDING] = 1;
        target[NS_FUNCTION_PENDING_LIST] = [];
      } else {
        target[NS_FUNCTION_PENDING]++;
      }
      NativeScriptProxy.instance.marshall(
        NS_MARSHALL_CONSTRUCTOR,
        target,
        target[NS_PROXY_PROP],
        argsList,
      );
      return newTarget;
    },
    get: function (target: any, prop: any, receiver: any) {
      return NativeScriptProxy.instance._getter(target, prop, receiver);
    },
    set: function (target: any, prop: any, value: any, receiver: any) {
      return NativeScriptProxy.instance._setter(target, prop, value, receiver);
    },
    apply: function (target: any, _thisArg: any, argumentsList: any) {
      if (DEBUGGING) {
        nativeLog(
          'Execute:',
          target[NS_PROXY_FULL_PROP] + '(',
          argumentsList,
          ')',
        );
      }
      target[NS_PROXY_IS_FUNCTION] = true;
      target[NS_PROXY_ERROR] = undefined;
      if (typeof target[NS_FUNCTION_PENDING] !== 'number') {
        target[NS_FUNCTION_PENDING] = 1;
        target[NS_FUNCTION_PENDING_LIST] = [];
      } else {
        target[NS_FUNCTION_PENDING]++;
      }
      NativeScriptProxy.instance.marshall(
        NS_MARSHALL_FUNCTION,
        target,
        target[NS_PROXY_PROP],
        argumentsList,
      );
      return target[NS_PROXY];
    },
  };

  class NativeScriptProxy {
    static instance: any;
    _id = 0;
    _trackingId = 0;
    _callbackId = 0;
    _tracking: any;
    _callbacks = [];

    constructor() {
      if (NativeScriptProxy.instance) {
        return NativeScriptProxy.instance[NS_PROXY];
      }
      NativeScriptProxy.instance = this;

      this._id = 0;
      this._trackingId = 0;
      this._tracking = {};

      const proxy = this.getProxy(null, 'native', native_handler);
      (this as any)[NS_PROXY] = proxy;

      // Listener for messages from the NativeScript runtime
      (NativeScriptCap as any).addListener('fromNativeScript', (info: any) => {
        this.receiveMessage(info);
      });

      // Before any call the page makes: the runtime forgets the last page's objects here.
      this.sendMessage({ cmd: NS_MARSHALL_STARTUP });

      return proxy;
    }

    sendMessage(msg: any) {
      if (DEBUGGING) {
        nativeLog('Send Message', JSON.stringify(msg));
      }
      NativeScriptCap.notify({ value: JSON.stringify(msg) });
    }

    receiveMessage(msg: any) {
      if (DEBUGGING) {
        nativeLog('Received Message:', JSON.stringify(msg));
      }
      // Events and messages directly from the other side of the bridge
      if (msg.tracking === -1) {
        switch (msg.cmd) {
          case NS_MARSHALL_PLATFORM:
            break;

          case NS_MARSHALL_CALLBACK:
            if (!this._callbacks[msg.id]) {
              nativeLog('Missing Callback', msg.id);
              return;
            }
            this._callbacks[msg.id].apply(null, msg.args);
            break;

          default:
            nativeLog('Unknown Receive message', msg.cmd);
        }
        return;
      }

      if (typeof msg.tracking === 'undefined') {
        throw new Error('RM: undefined TID, ' + JSON.stringify(msg));
      }

      const callbacks = this._tracking[msg.tracking];
      if (!callbacks) {
        throw new Error('RM: Missing TID, ' + JSON.stringify(msg));
      }
      delete this._tracking[msg.tracking];
      if (msg.error) {
        if (callbacks.func && callbacks.func[NS_PROXY_IS_FUNCTION]) {
          callbacks.func[NS_PROXY_ERROR] = toError(msg.error);
        }
        // A `.get` waiting on this call rejects with the error itself.
        const awaited =
          (callbacks.cmd === NS_MARSHALL_FUNCTION ||
            callbacks.cmd === NS_MARSHALL_CONSTRUCTOR) &&
          callbacks.func[NS_FUNCTION_PENDING_LIST].length > 0;
        if (callbacks.reject && !awaited) {
          callbacks.reject(toError(msg.error));
        }
      } else {
        if (callbacks.resolve) {
          if (callbacks.return) {
            if (callbacks.func) {
              callbacks.func[NS_PROXY_HAS_WAITING_VALUE] =
                typeof msg.result !== 'undefined';
              if (typeof msg.result !== 'undefined') {
                callbacks.func[NS_PROXY_VALUE] = msg.result;
              }
            }
            callbacks.resolve(callbacks.return);
          } else {
            callbacks.resolve(msg.result);
          }
        } else if (callbacks.func) {
          callbacks.func[NS_PROXY_HAS_WAITING_VALUE] =
            typeof msg.result !== 'undefined';
          if (typeof msg.result !== 'undefined') {
            callbacks.func[NS_PROXY_VALUE] = msg.result;
          }
        } else {
          nativeLog('Unknown how to handle the Received results...');
        }
      }

      // Fire off any getters on functions awaiting the function finishing
      if (callbacks.func && callbacks.func[NS_PROXY_IS_FUNCTION]) {
        if (callbacks.func[NS_FUNCTION_PENDING] > 0) {
          while (callbacks.func[NS_FUNCTION_PENDING_LIST].length) {
            callbacks.func[NS_FUNCTION_PENDING]--;
            const func = callbacks.func[NS_FUNCTION_PENDING_LIST].pop();
            func();
          }
        }
      }
    }

    marshallString(value: any, returnObject: any) {
      if (DEBUGGING) {
        nativeLog('Marshall String:', value);
      }
      return new Promise((resolve, reject) => {
        let nextObject, wantsResults, func;
        let TID: any = ++this._trackingId;
        if (returnObject) {
          nextObject = this.getProxy(null, 'NATIVE', sub_handler);
          func = nextObject.__func;

          TID = 'T' + TID;
          this._tracking[TID] = {
            resolve,
            reject,
            func: func,
            return: nextObject,
          };
          wantsResults = true;
        } else {
          TID = 'R' + TID;
          this._tracking[TID] = { resolve, reject };
          wantsResults = false;
        }

        this.sendMessage({
          cmd: NS_MARSHALL_STRING,
          results: wantsResults,
          tracking: TID,
          value: value,
          parentObject: 0,
          nextObjID: func ? func[NS_PROXY_ID] : 0,
        });
      });
    }

    fixArgs(value: any) {
      // eslint-disable-next-line no-async-promise-executor
      return new Promise(async resolve => {
        if (value == null) {
          return resolve(null);
        }
        if (Array.isArray(value)) {
          for (let i = 0; i < value.length; i++) {
            value[i] = await this.fixArgs(value[i]);
          }
        } else if (typeof value.then === 'function') {
          value = await Promise.resolve(value);
        } else if (typeof value === 'function') {
          const idx = ++this._callbackId;
          const callId = '__NS_CALLBACK__' + idx;
          this._callbacks[idx] = value;
          value = callId;
        } else if (typeof value === 'number' || typeof value === 'string') {
          resolve(value);
          return;
        } else {
          const keys = Object.keys(value);
          if (!keys.length) {
            resolve(value.toString());
            return;
          }
          for (let i = 0; i < keys.length; i++) {
            value[keys[i]] = await this.fixArgs(value[keys[i]]);
          }
        }
        resolve(value);
      });
    }

    marshall(type: any, func: any, prop: any, value: any = null) {
      if (DEBUGGING) {
        nativeLog('MARSHALL:', type, prop ? prop : '', value ? value : '');
      }

      // eslint-disable-next-line no-async-promise-executor
      return new Promise(async (resolve, reject) => {
        const TID = 'R' + ++this._trackingId;
        this._tracking[TID] = { resolve, reject, func, cmd: type };
        let newFunc = func;
        let results = prop;
        while (
          newFunc[NS_PROXY_PARENT] != null &&
          !newFunc[NS_PROXY_PARENT][NS_PROXY_IS_FUNCTION]
        ) {
          newFunc = newFunc[NS_PROXY_PARENT];
          results = newFunc[NS_PROXY_PROP] + '.' + results;
        }
        newFunc = newFunc[NS_PROXY_PARENT];
        const parent = newFunc[NS_PROXY_ID];
        const idx = results.lastIndexOf('.');
        let thisArg;
        if (idx) {
          thisArg = results.substr(0, idx);
        } else {
          thisArg = 'global';
        }

        if (value != null) {
          value = await this.fixArgs(value);
        }

        this.sendMessage({
          cmd: type,
          tracking: TID,
          value: results,
          thisArg: thisArg,
          parentObject: parent,
          nextObjID: func[NS_PROXY_ID],
          extra: value,
        });
      });
    }

    getNextId() {
      return this._id++;
    }

    getProxy(parent: any, prop: any, proxyClass: any) {
      if (parent && prop && parent[NS_PROXY_CHILDREN][prop]) {
        return parent[NS_PROXY_CHILDREN][prop][NS_PROXY];
      }

      // eslint-disable-next-line @typescript-eslint/no-empty-function
      const func = function () {};

      (func as any)[NS_PROXY_ID] = this.getNextId();
      (func as any)[NS_PROXY_PROP] = prop;
      (func as any)[NS_PROXY_CHILDREN] = {};
      (func as any)[NS_PROXY_IS_FUNCTION] = parent == null;
      (func as any)[NS_PROXY_HAS_WAITING_VALUE] = false;

      if (parent) {
        (func as any)[NS_PROXY_PARENT] = parent;
        (func as any)[NS_PROXY_FULL_PROP] =
          parent[NS_PROXY_FULL_PROP] + '.' + prop;
        parent[NS_PROXY_CHILDREN][prop] = func;
      } else {
        (func as any)[NS_PROXY_FULL_PROP] = prop;
      }

      const newProxy = new Proxy(func, proxyClass);
      (func as any)[NS_PROXY] = newProxy;

      return newProxy;
    }

    _getter(target: any, prop: any, _receiver: any) {
      if (DEBUGGING) {
        if (
          typeof prop !== 'symbol' &&
          prop !== '__func' &&
          prop !== '__isProxy' &&
          prop !== 'then'
        ) {
          nativeLog('Getter:', target[NS_PROXY_FULL_PROP] + '.' + prop);
        }
      }
      switch (prop) {
        case 'then':
          return undefined;
        case 'symbol':
          return null;
        case 'toString':
          return function () {
            return '[NativeScript Proxy Object]';
          };
        case '__isProxy':
          return true;
        case '__func':
          return target;
        case 'set':
          return value => {
            return NativeScriptProxy.instance.marshall(
              NS_MARSHALL_SET,
              target,
              target[NS_PROXY_PROP],
              value,
            );
          };

        case 'get':
          if (
            target[NS_PROXY_IS_FUNCTION] ||
            target[NS_PROXY_HAS_WAITING_VALUE]
          ) {
            if (typeof target[NS_PROXY_VALUE] !== 'undefined') {
              const t = Promise.resolve(target[NS_PROXY_VALUE]);
              target[NS_PROXY_VALUE] = undefined;
              target[NS_PROXY_HAS_WAITING_VALUE] = false;
              return t;
            }

            // If the function call is still pending, wait until it is done
            if (target[NS_FUNCTION_PENDING]) {
              return new Promise(resolve => {
                target[NS_FUNCTION_PENDING_LIST].push(resolve);
              }).then(() => {
                if (typeof target[NS_PROXY_ERROR] !== 'undefined') {
                  const error = target[NS_PROXY_ERROR];
                  target[NS_PROXY_ERROR] = undefined;
                  throw error;
                }
                if (target[NS_PROXY_HAS_WAITING_VALUE]) {
                  if (typeof target[NS_PROXY_VALUE] !== 'undefined') {
                    const t = Promise.resolve(target[NS_PROXY_VALUE]);
                    target[NS_PROXY_VALUE] = undefined;
                    target[NS_PROXY_HAS_WAITING_VALUE] = false;
                    return t;
                  }
                }
                return NativeScriptProxy.instance.marshall(
                  NS_MARSHALL_GET,
                  target,
                  target[NS_PROXY_PROP],
                );
              });
            }
          }
          return NativeScriptProxy.instance.marshall(
            NS_MARSHALL_GET,
            target,
            target[NS_PROXY_PROP],
          );
        default:
          return NativeScriptProxy.instance.getProxy(target, prop, sub_handler);
      }
    }

    _setter(target: any, prop: any, value: any, _receiver: any) {
      if (DEBUGGING) {
        nativeLog(
          'Setter:',
          target[NS_PROXY_FULL_PROP] + '.' + prop,
          '=',
          value,
        );
      }
      let newTarget;
      if (target[NS_PROXY_CHILDREN][prop]) {
        newTarget = target[NS_PROXY_CHILDREN][prop];
      } else {
        const tempProxy = NativeScriptProxy.instance.getProxy(
          target,
          prop,
          sub_handler,
        );
        newTarget = tempProxy.__func;
      }
      return NativeScriptProxy.instance.marshall(
        NS_MARSHALL_SET,
        newTarget,
        prop,
        value,
      );
    }
  }

  (window as any).nativeLog = function (...args) {
    NativeScriptCap.notify({
      value: JSON.stringify({ cmd: NS_MARSHALL_CONSOLE, log: args }),
    });
  };

  (window as any).native = new NativeScriptProxy();
}

// Typed nativeapi surface returns with the typings port (nscap typings)
export const native: any = (window as any).native;
export const nativeLog: (...args: any[]) => void = (window as any).nativeLog;
