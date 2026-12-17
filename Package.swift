// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "NativescriptCapacitor",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "NativescriptCapacitor",
            targets: ["NativeScriptCapacitorPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0"),
        .package(url: "https://github.com/NativeScript/ios-spm.git", exact: "9.0.4-next.2026-07-23-30032740098")
    ],
    targets: [
        .target(
            name: "NativeScriptRuntimeShim",
            dependencies: [
                .product(name: "NativeScript", package: "ios-spm")
            ],
            path: "ios/Sources/NativeScriptRuntimeShim",
            publicHeadersPath: "include"
        ),
        .target(
            name: "NativeScriptCapacitorPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                "NativeScriptRuntimeShim"
            ],
            path: "ios/Sources/NativeScriptCapacitorPlugin"
        )
    ]
)
