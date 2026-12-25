plugins {
    alias(libs.plugins.android.application)
}

// Alvéa's repository has the key, and builds this app with it (its workflow "Widget Android").
val signing: String? = System.getenv("ALVEA_KEYSTORE")

android {
    namespace = "hestia.app"
    compileSdk = 37

    defaultConfig {
        applicationId = "io.github.kikitobk.hestia"
        minSdk = 28
        targetSdk = 36
        versionCode = (System.getenv("ALVEA_VERSION") ?: "1").toInt()
        versionName = "1.$versionCode"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "SITE", "\"https://kikitobk.github.io\"")
    }

    buildFeatures.buildConfig = true

    // An update only installs over an app signed with the same key: it is kept out of the repository.
    if (signing != null) signingConfigs.create("alvea") {
        storeFile = file(signing)
        storePassword = System.getenv("ALVEA_KEYSTORE_PASSWORD")
        keyAlias = "alvea"
        keyPassword = System.getenv("ALVEA_KEYSTORE_PASSWORD")
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("alvea") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // Its pages are the site's own; the archives' run apart from the app.
    lint.disable += setOf("SetJavaScriptEnabled", "GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi", "InsecureBaseConfiguration")
}

dependencies {
    implementation(libs.androidx.core)
    implementation(libs.androidx.webkit)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.junit)
}
