#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Owns the embedded NativeScript runtime. ObjC because NativeScript.framework
/// ships headers without a Swift module map; this target imports them textually.
@interface NSCRuntimeHost : NSObject

@property (class, readonly) NSCRuntimeHost *shared;
@property (readonly) BOOL isRunning;

/// Boots once; subsequent calls are no-ops. metadataPath may be nil to fall
/// back to the SDK metadata bundled inside NativeScript.framework.
- (BOOL)bootWithBaseDir:(NSString *)baseDir
        applicationPath:(NSString *)applicationPath
           metadataPath:(nullable NSString *)metadataPath
                isDebug:(BOOL)isDebug
     logToSystemConsole:(BOOL)logToSystemConsole;

- (void)runScriptString:(NSString *)script;

@end

NS_ASSUME_NONNULL_END
