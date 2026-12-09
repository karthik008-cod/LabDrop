# Keep JavascriptInterface bridge methods used by LabDrop web frontend
-keepattributes JavascriptInterface,Annotation,Signature,InnerClasses,EnclosingMethod
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

-keep class online.labdrop.app.MainActivity$WebAppInterface { *; }
-keep class online.labdrop.app.** { *; }
-keep class androidx.core.content.FileProvider { *; }

# Keep NanoHTTPD server classes and ZXing QR helpers
-keep class fi.iki.elonen.** { *; }
-keep class com.google.zxing.** { *; }
