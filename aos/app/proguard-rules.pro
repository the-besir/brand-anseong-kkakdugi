# bridge.js 가 부르는 window.KKAndroid.postMessage
-keepclassmembers class com.anseongkkakdugi.app.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}

# 깍두기 항상 듣기: Porcupine 는 네이티브(JNI)에서 자바 클래스를 찾는다
-keep class ai.picovoice.** { *; }
