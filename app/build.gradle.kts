plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appVersion: String = (project.findProperty("appVersion") as String?) ?: "1.0"
val appCode: Int = (project.findProperty("appCode") as String?)?.toIntOrNull() ?: 1

android {
    namespace = "app.ftl.betterqwen"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.ftl.betterqwen"
        minSdk = 29
        targetSdk = 34
        versionCode = appCode
        versionName = appVersion
    }

    signingConfigs {
        create("ftl") {
            storeFile = rootProject.file("keystore/ftl.jks")
            storePassword = "android"
            keyAlias = "ftl"
            keyPassword = "android"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("ftl")
        }
        release {
            signingConfig = signingConfigs.getByName("ftl")
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
