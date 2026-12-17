import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// 푸시 알림(FCM): Firebase 콘솔에서 받은 app/google-services.json 이 있을 때만 켠다 (없으면 푸시 없이 빌드된다)
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

// 업로드 키 (aos/keystore.properties, 레포에 넣지 않는다). 없으면 release 는 서명 없이 만들어진다
val keystore = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

// 깍두기 항상 듣기의 Porcupine 키 (aos/wake.properties, 레포에 넣지 않는다). 없으면 휴대폰 안 음성 인식으로 듣는다
val wake = Properties().apply {
    val f = rootProject.file("wake.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.anseongkkakdugi.app"
    compileSdk = 36

    defaultConfig {
        minSdk = 26
        targetSdk = 36
        versionCode = 10
        versionName = "1.0.0"
    }

    // 앱 두 개 (2026-12-15 결정): hq = 안성깍두기 본사(admin), owner = 안성깍두기 점주(portal)
    flavorDimensions += "app"
    productFlavors {
        create("hq") {
            dimension = "app"
            applicationId = "com.anseongkkakdugi.hq"
            resValue("string", "app_name", "안성깍두기 본사")
            // 홈 화면 아이콘 아래 이름 (길면 잘린다)
            resValue("string", "launcher_name", "안성깍두기 본사")
            buildConfigField("String", "START_URL", "\"https://hq.anseongkkakdugi.com\"")
            buildConfigField("String", "HOSTS", "\"hq.anseongkkakdugi.com\"")
            buildConfigField("String", "PICOVOICE_ACCESS_KEY", "\"${wake.getProperty("picovoiceAccessKey", "")}\"")
        }
        create("owner") {
            dimension = "app"
            applicationId = "com.anseongkkakdugi.owner"
            resValue("string", "app_name", "안성깍두기 점주")
            // 홈 화면 아이콘 아래 이름 (길면 잘린다)
            resValue("string", "launcher_name", "안성깍두기 점주")
            buildConfigField("String", "START_URL", "\"https://ow.anseongkkakdugi.com\"")
            buildConfigField("String", "HOSTS", "\"ow.anseongkkakdugi.com\"")
        }
    }

    signingConfigs {
        if (keystore.isNotEmpty()) {
            create("release") {
                storeFile = rootProject.file(keystore.getProperty("storeFile"))
                storePassword = keystore.getProperty("storePassword")
                keyAlias = keystore.getProperty("keyAlias")
                keyPassword = keystore.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }

    // app-bridge/bridge.js 를 iOS 와 같이 쓴다
    sourceSets["main"].assets.srcDir("../../app-bridge")

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.11.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.browser:browser:1.9.0")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")
    // 깍두기 항상 듣기 호출어 엔진 (본사 앱만)
    "hqImplementation"("ai.picovoice:porcupine-android:3.0.3")
}
