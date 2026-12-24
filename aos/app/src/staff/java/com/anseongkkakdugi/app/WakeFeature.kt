package com.anseongkkakdugi.app

import org.json.JSONObject

/** 직원 앱에는 항상 듣기가 없다 (본사 앱 app/src/hq 의 WakeFeature 참고) */
object WakeFeature {
    const val supported = false

    fun onMessage(a: MainActivity, o: JSONObject) {
        a.runJs("window.__kkWakeState && window.__kkWakeState({supported:false})")
    }

    fun onVisible(a: MainActivity, v: Boolean) {}
}
