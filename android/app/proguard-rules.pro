# Project-specific R8 / ProGuard rules.
# Capacitor's consumer ProGuard rules are merged automatically from :capacitor-android.

# Keep WebView JavaScript bridge methods intact.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve line numbers for Play Console crash deobfuscation while hiding original filenames.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
