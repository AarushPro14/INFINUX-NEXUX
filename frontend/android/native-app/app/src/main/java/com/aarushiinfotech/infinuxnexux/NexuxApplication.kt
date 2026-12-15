package com.aarushiinfotech.infinuxnexux

import android.app.Application
import com.onesignal.OneSignal

class NexuxApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        instance = this
        if (BuildConfig.ONESIGNAL_APP_ID.isNotBlank()) {
            OneSignal.initWithContext(this, BuildConfig.ONESIGNAL_APP_ID)
        }
    }

    companion object {
        lateinit var instance: NexuxApplication
            private set
    }
}
