'use client';

import { useState } from 'react';
import { toast } from '@the-besir/ui';
import {
  delVoiceLog,
  fixRules,
  logFix,
  setFixRules,
  useWake,
  voiceLog,
} from '@/components/wake';
import { VoiceAppCard } from './voice-app';
import { VoiceEnroll } from './voice-enroll';
import { VoiceStats } from './voice-stats';
import { VoiceTest } from './voice-test';
import {
  playChime,
  playShort,
  setTts,
  speakText,
  ttsBright,
  ttsRate,
  ttsVoice,
  useVoice,
  voiceFast,
  VOICES,
} from '../_dash/voice';

const kstToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(
    new Date(),
  );
const dtLabel = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Seoul',
  });

/**
 * AI 비서 > 음성 설정 (기존 voiceTab). 설정 · 사전 · 기록은 이 기기에 둔다(기존은 본사 문서 D.settings).
 */
export function VoiceTab() {
  useVoice();
  useWake();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [saved, setSaved] = useState(0);
  const [snd, setSnd] = useState('');
  // 부를 때 나는 소리(효과음 · "네, 말씀하세요")가 나는지, 안 나면 왜인지
  const soundTest = async () => {
    setSnd('효과음 재생 중…');
    const c = await playChime();
    setSnd('“네, 말씀하세요” 재생 중…');
    const g = await playShort('네, 말씀하세요');
    const how = { ai: 'AI 목소리', device: '기기 목소리', chime: '', none: '' };
    setSnd(
      `효과음: ${c.ok ? '✅ 남' : '❌ ' + c.err} · 첫 대답: ${
        g.ok ? `✅ ${how[g.how]}` : '❌ ' + g.err
      }${g.fetchMs != null ? ` (목소리 준비 ${g.fetchMs}ms)` : ''}${
        g.ok && g.err ? ` · 참고: ${g.err}` : ''
      }`,
    );
  };
  const R = fixRules();
  const Lg = voiceLog().slice().reverse().slice(0, 40);
  const rt = ttsRate();

  const add = () => {
    const f = from.trim(),
      t = to.trim();
    if (!f || !t) return toast('두 칸을 모두 넣어 주세요');
    setFixRules([...R, { from: f, to: t, at: kstToday() }]);
    setFrom('');
    setTo('');
  };
  const fixLog = (at: string) => {
    const l = voiceLog().find((x) => x.at === at);
    if (!l) return;
    const right = prompt(
      `이렇게 들렸어요: “${l.raw}”\n원래 하신 말을 적어 주세요.`,
      l.fixed,
    )?.trim();
    if (!right || right === l.fixed) return;
    logFix(l.fixed, right);
    if (R.some((r) => r.from === l.fixed && r.to === right))
      return toast('이미 있는 규칙이에요');
    setFixRules([...R, { from: l.fixed, to: right, at: kstToday() }]);
    toast('보정 규칙을 배웠어요');
  };

  return (
    <>
      <VoiceAppCard />
      <VoiceEnroll />
      <div className="card ai-set" style={{ marginTop: 6 }}>
        <div className="card-h">
          <div className="card-t">
            <h3>읽어주는 목소리</h3>
            <p>브리핑 · 대답을 읽어 줄 때 쓰는 AI 여성 목소리예요. 이 기기에만 저장돼요.</p>
          </div>
        </div>
        <label className="set-row">
          <span className="set-l">
            <b>목소리</b>
            <small>바꾸면 바로 들려 드려요</small>
          </span>
          <select
            value={ttsVoice()}
            onChange={(e) => {
              setTts('ttsVoice', e.target.value);
              void speakText(
                '안녕하세요 대표님! 이 목소리로 읽어 드릴게요. 오늘도 힘내세요!',
                '목소리 들어보기',
              );
            }}
          >
            {Object.entries(VOICES).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="set-row">
          <span className="set-l">
            <b>속도</b>
            <small>빠를수록 짧게 끝나요</small>
          </span>
          <select
            value={rt}
            onChange={(e) => setTts('ttsRate', Number(e.target.value))}
          >
            {[1, 1.1, 1.2, 1.3, 1.4, 1.5].map((x) => (
              <option key={x} value={x}>
                {x === 1 ? '보통' : x + '배'}
              </option>
            ))}
          </select>
        </label>
        <label className="set-row">
          <span className="set-l">
            <b>밝은 톤</b>
            <small>조금 더 높고 밝게 읽어요</small>
          </span>
          <input
            type="checkbox"
            className="set-chk"
            checked={ttsBright()}
            onChange={(e) => setTts('ttsBright', e.target.checked)}
          />
        </label>
        <label className="set-row">
          <span className="set-l">
            <b>“깍두기야” 대답</b>
            <small>기기 목소리는 바로, AI 목소리는 3~5초 더 걸려요</small>
          </span>
          <select
            value={voiceFast() ? '1' : '0'}
            onChange={(e) => {
              setTts('voiceFast', e.target.value === '1');
              toast(
                e.target.value === '1'
                  ? '깍두기야 대화는 기기 목소리로 바로 대답해요'
                  : '깍두기야 대화도 AI 목소리로 대답해요 (3~5초 더 걸려요)',
                3000,
              );
            }}
          >
            <option value="1">빠르게 (기기 목소리)</option>
            <option value="0">AI 목소리 (조금 느림)</option>
          </select>
        </label>
        <div className="ai-acts">
          <button
            className="btn"
            onClick={() =>
              void speakText(
                '네, 대표님! 오창점 10월 매출은 1,644만 원이에요. 작년 같은 달보다 6.5퍼센트 줄었어요.',
                '목소리 들어보기',
              )
            }
          >
            🔊 들어보기
          </button>
          <button className="btn" onClick={() => void soundTest()}>
            🔔 부를 때 소리 시험
          </button>
        </div>
        {snd && (
          <div className="note sm" style={{ marginTop: 10 }}>
            {snd}
            <span className="xs mut">
              {' '}
              · 아이폰은 무음 스위치 · 볼륨도 확인해 주세요
            </span>
          </div>
        )}
      </div>
      <div className="grid g2 ai-voice2" style={{ marginTop: 6 }}>
        <div className="card">
          <div className="card-h">
            <div className="card-t">
              <h3>
                음성 보정 사전 <span className="tag">{R.length}개</span>
              </h3>
              <p>
                이렇게 들리면 → 이렇게 고쳐서 알아들어요. 최근 기록의
                &apos;고치기&apos;로도 추가돼요.
              </p>
            </div>
          </div>
          <div className="ai-fix-add">
            <input
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              placeholder="들린 말 (예: 주구미)"
            />
            <span className="mut">→</span>
            <input
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="고칠 말 (예: 쭈꾸미)"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) add();
              }}
            />
            <button className="btn pri" onClick={add}>
              추가
            </button>
          </div>
          {R.length ? (
            <table style={{ marginTop: 10 }}>
              <tbody>
                {R.map((r, i) => (
                  <tr key={i}>
                    <td>{r.from}</td>
                    <td className="mut">→</td>
                    <td>
                      <b>{r.to}</b>
                    </td>
                    <td className="xs mut">{r.at ?? ''}</td>
                    <td>
                      <button
                        className="btn sm ghost"
                        onClick={() => setFixRules(R.filter((_, k) => k !== i))}
                      >
                        삭제
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty">
              아직 직접 추가한 규칙이 없어요. 기본 보정(쭈꾸미 · 발주 · 로열티 ·
              매장 이름 · 숫자)은 이미 들어 있어요.
            </div>
          )}
          <div className="note" style={{ marginTop: 10 }}>
            기본으로 고치는 것: 주꾸미/쭈구미→쭈꾸미, 발추→발주, 로얄티→로열티,
            부리핑→브리핑, 감행계약서→가맹계약서, 지엘시티→지웰시티,
            5창점→오창점, 다섯 통→5통, 열 개→10개, 5동→5통, 띄어 쓴 매장 이름
            붙이기
          </div>
        </div>
        <div className="card">
          <div className="card-h">
            <div className="card-t">
              <h3>최근 음성 인식 기록</h3>
              <p>이 기기에서 들은 말 40개. 잘못 알아들었으면 &apos;고치기&apos;</p>
            </div>
          </div>
          {Lg.length ? (
            <div className="tw">
            <table className="ai-tbl">
              <thead>
                <tr>
                  <th>시각</th>
                  <th>들은 말</th>
                  <th>고친 말</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {Lg.map((l) => (
                  <tr key={l.at}>
                    <td className="xs">{dtLabel(l.at)}</td>
                    <td className="sm">{l.raw}</td>
                    <td className={`sm ${l.raw !== l.fixed ? 'grn' : ''}`}>
                      {l.fixed}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button
                        className="btn sm ghost"
                        onClick={() => fixLog(l.at)}
                      >
                        고치기
                      </button>
                      <button
                        className="btn sm ghost"
                        onClick={() => delVoiceLog(l.at)}
                        aria-label="기록 지우기"
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          ) : (
            <div className="empty">아직 음성으로 시킨 기록이 없어요</div>
          )}
        </div>
      </div>
      <VoiceTest
        onSaved={() => setTimeout(() => setSaved((n) => n + 1), 1500)}
      />
      <VoiceStats reload={saved} />
    </>
  );
}
