plugins {
    id("com.android.application")
}

val appVersion: String = (project.findProperty("appVersion") as String?) ?: "1.0"
val appCode: Int = (project.findProperty("appCode") as String?)?.toIntOrNull() ?: 1
val shrink: Boolean = (project.findProperty("shrink") as String?)?.toBoolean() ?: true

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
            isMinifyEnabled = shrink
            isShrinkResources = shrink
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        if (shrink) localeFilters += "en"
    }

    packaging {
        dex {
            useLegacyPackaging = shrink
        }
        resources {
            if (shrink) {
                excludes += setOf(
                    "META-INF/*.version",
                    "META-INF/**/*.kotlin_module",
                    "kotlin/**",
                    "DebugProbesKt.bin",
                    "kotlin-tooling-metadata.json"
                )
            }
        }
    }

    dependenciesInfo {
        includeInApk = !shrink
        includeInBundle = !shrink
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
