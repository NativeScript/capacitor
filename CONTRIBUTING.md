# Contributing

```sh
npm install
npm run build   # src/ -> dist/ (the web side), src_bridge/ -> bridge/ (the NativeScript side)
npm pack        # builds, then packs
```

| Folder | What it is |
| --- | --- |
| `src/` | The `native` proxy that web code imports |
| `src_bridge/` | `@nativescript/capacitor/bridge`, which runs in the NativeScript runtime and answers it |
| `ios/Sources/`, `Package.swift` | The iOS plugin and the Objective-C shim that boots the runtime |
| `android/` | The Android plugin. `channel-src/` is compiled twice: into the app, and by `nscap` for the runtime's metadata |
| `cli/` | `nscap` |
| `types/` | The typings for `native.*` |

Try a change in a Capacitor app: `npm install <the .tgz>`, `npx cap sync`, then run it on both platforms. Also run an Android **release** build: Capacitor 9 shrinks those with R8, and a class the runtime looks up by name that `android/proguard-rules.pro` doesn't keep only fails there.

The iOS runtime version is pinned in `Package.swift` and, for `nscap metadata`, in `cli/index.mjs`; the Android one in `cli/index.mjs`. `android/src/main/java/com/tns` is the Android runtime's own app template code, so update it with the runtime.
