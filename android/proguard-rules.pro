# The runtime finds its own classes, and every Java class JavaScript names, by name through JNI and the
# generated metadata, so none of these may be renamed or removed.
-keep class com.tns.** { *; }
-keep interface com.tns.** { *; }
-keep class org.nativescript.capacitor.** { *; }
-keep interface org.nativescript.capacitor.** { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-dontwarn com.tns.**
