package com.anseongkkakdugi.app

/**
 * "깍두기야" 로 불렀는지 (웹 admin/src/lib/wake-rules.ts 의 wakeMatch 와 같은 규칙을 줄인 것).
 * 휴대폰 음성 인식 엔진이 받아 적은 말에 쓴다. '안성깍두기'처럼 상호로 말한 것은 부른 게 아니다.
 */
object WakeWord {
    private val RE = Regex(
        "(깍\\s?두\\s?기|깍\\s?뚜\\s?기|까\\s?두\\s?기|까\\s?뚜\\s?기|각\\s?두\\s?기|각\\s?뚜\\s?기|깍\\s?둑\\s?이|깍\\s?두\\s?귀|꺅\\s?두\\s?기|깍\\s?드\\s?기|각\\s?드\\s?기|까\\s?드\\s?기)(야|아|씨)?",
    )
    private const val CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
    private const val JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
    private const val JONG = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"
    private val ALIKE = listOf("깍두기", "깍뚝이", "깍뚜기", "깍둑이").map { jamo(it) }

    fun jamo(s: String): String {
        val b = StringBuilder()
        for (ch in s) {
            val c = ch.code - 0xAC00
            if (c < 0 || c > 11171) { b.append(ch); continue }
            b.append(CHO[c / 588]).append(JUNG[(c % 588) / 28])
            if (c % 28 != 0) b.append(JONG[c % 28])
        }
        return b.toString()
    }

    fun lev(a: String, b: String): Int {
        val d = IntArray(b.length + 1) { it }
        for (i in 1..a.length) {
            var prev = d[0]
            d[0] = i
            for (j in 1..b.length) {
                val t = d[j]
                d[j] = minOf(d[j] + 1, d[j - 1] + 1, prev + if (a[i - 1] == b[j - 1]) 0 else 1)
                prev = t
            }
        }
        return d[b.length]
    }

    /** 불렀으면 true */
    fun match(t0: String): Boolean {
        val t = t0.trim().trimStart('"', '\'', '“', '”', '.', ',', '!', '?', '~', '-')
        if (t.isEmpty()) return false
        RE.find(t)?.let { m ->
            val before = t.substring(0, m.range.first)
            if (!Regex("안성\\s?$").containsMatchIn(before) && (m.groupValues[2].isNotEmpty() || before.isBlank())) return true
        }
        // 짧게 부른 말 하나 ('까뚜기야', '깍뚝이야')는 소리가 비슷하면
        val t2 = t.replace(Regex("[.,!?~\"'“”\\s]"), "")
        val toks = t.split(Regex("\\s+"))
        Regex("^(.{2,4}?)(이야|야|아)$").find(t2)?.let { m ->
            val head = jamo(m.groupValues[1])
            if (toks.size <= 3 && t2.length <= 6 && head.firstOrNull() in listOf('ㄱ', 'ㄲ', 'ㅋ') && ALIKE.any { lev(head, it) <= 2 }) return true
        }
        return false
    }
}
