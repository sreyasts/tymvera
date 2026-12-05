-keepattributes JavascriptInterface,*Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class app.web.tymvera.twa.MainActivity$Bridge { *; }
-keep class app.web.tymvera.twa.ReminderReceiver { *; }
-keep class app.web.tymvera.twa.UpdateDownloadReceiver { *; }
