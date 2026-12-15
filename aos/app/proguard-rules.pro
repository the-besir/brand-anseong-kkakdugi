# bridge.js 가 부르는 window.KKAndroid.postMessage
-keepclassmembers class com.anseongkkakdugi.app.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
