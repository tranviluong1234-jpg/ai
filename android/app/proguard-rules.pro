# Add project specific ProGuard rules here.
# Keep Capacitor and ViLuong JavaScriptInterface classes intact in Release builds.

-keepclassmembers class com.viluong.business.ViLuongBridge {
    @android.webkit.JavascriptInterface <methods>;
    public *;
}

-keep class com.viluong.business.** { *; }
-keepclassmembers class com.viluong.business.** { *; }

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
