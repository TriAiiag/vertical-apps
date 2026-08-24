# Project specific ProGuard rules for Jayeon OS Native
-keepattributes *Annotation*,SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Capacitor & Cordova Plugin Keep Rules
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep interface com.getcapacitor.** { *; }
-keep class org.apache.cordova.** { *; }

# Javascript Interfaces for WebView
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep native models & SQLite
-keep class androidx.sqlite.db.** { *; }
-keep class com.jayeone.os.** { *; }

