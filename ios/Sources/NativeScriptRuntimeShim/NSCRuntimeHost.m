#import "NSCRuntimeHost.h"
#import <NativeScript/NativeScript.h>
#import <sys/mman.h>
#import <sys/stat.h>
#import <fcntl.h>

@implementation NSCRuntimeHost {
    NativeScript *_runtime;
    void *_metadata;
}

+ (NSCRuntimeHost *)shared {
    static NSCRuntimeHost *shared;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ shared = [NSCRuntimeHost new]; });
    return shared;
}

- (BOOL)isRunning {
    return _runtime != nil;
}

// MAP_PRIVATE = copy-on-write: safe even if the runtime writes into metadata.
// Never unmapped: the runtime reads through this pointer for the app's lifetime.
static void *NSCMapMetadata(NSString *path) {
    int fd = open(path.fileSystemRepresentation, O_RDONLY);
    if (fd < 0) {
        return NULL;
    }
    struct stat info;
    if (fstat(fd, &info) != 0 || info.st_size == 0) {
        close(fd);
        return NULL;
    }
    void *ptr = mmap(NULL, (size_t)info.st_size, PROT_READ | PROT_WRITE, MAP_PRIVATE, fd, 0);
    close(fd);
    return ptr == MAP_FAILED ? NULL : ptr;
}

- (BOOL)bootWithBaseDir:(NSString *)baseDir
        applicationPath:(NSString *)applicationPath
           metadataPath:(NSString *)metadataPath
                isDebug:(BOOL)isDebug
     logToSystemConsole:(BOOL)logToSystemConsole {
    if (_runtime != nil) {
        return YES;
    }

    if (metadataPath != nil) {
        _metadata = NSCMapMetadata(metadataPath);
        if (_metadata == NULL) {
            NSLog(@"NativeScript: failed to map metadata at %@", metadataPath);
            return NO;
        }
    }

    // Without MetadataPtr the runtime uses NativeScriptDefaultMetadata.framework (the NativeScriptSDK product).
    Config *config = [Config new];
    config.MetadataPtr = _metadata;
    config.BaseDir = baseDir;
    config.ApplicationPath = applicationPath;
    config.IsDebug = isDebug;
    config.LogToSystemConsole = logToSystemConsole;

    _runtime = [[NativeScript alloc] initWithConfig:config];
    [_runtime runMainApplication];
    return YES;
}

- (void)runScriptString:(NSString *)script {
    [_runtime runScriptString:script runLoop:NO];
}

@end
