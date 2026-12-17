// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "NativescriptCapacitor",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "NativescriptCapacitor",
            targets: ["NativeScriptCapacitorPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0"),
        .package(url: "https://github.com/NativeScript/ios-spm.git", exact: "9.1.1")
    ],
    targets: [
        .target(
            name: "NativeScriptRuntimeShim",
            dependencies: [
                .product(name: "NativeScriptSDK", package: "ios-spm")
            ],
            path: "ios/Sources/NativeScriptRuntimeShim",
            publicHeadersPath: "include"
        ),
        .target(
            name: "NativeScriptCapacitorPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor"),
                "NativeScriptRuntimeShim"
            ],
            path: "ios/Sources/NativeScriptCapacitorPlugin"
        )
    ]
)
