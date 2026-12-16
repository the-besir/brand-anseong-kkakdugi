plugins {
    id("com.android.application") version "8.13.2" apply false
    id("org.jetbrains.kotlin.android") version "2.2.21" apply false
    // 푸시 알림(FCM). app/google-services.json 이 있을 때만 app 에서 켠다
    id("com.google.gms.google-services") version "4.4.2" apply false
}
