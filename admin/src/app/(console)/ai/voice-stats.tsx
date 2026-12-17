'use client';

import { useCallback, useEffect, useState } from 'react';
import type { VoiceLogRow, VoiceSummary } from '@the-besir/shared';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { download } from './voice-test';

const pct = (a: number, b: number) =>
  b ? `${Math.round((a / b) * 1000) / 10}%` : '-';
const cerTxt = (v: number | null) =>
  v == null ? '-' : `${Math.round(v * 1000) / 10}%`;
const eng = (e: string) => (e === 'sr' ? '브라우저' : '서버 Gemini');
const dt = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Seoul',
  });
const KIND: Record<string, string> = {
  wake: '호출어로 부름',
  tap: '버튼으로 부름',
  cmd: '명령',
  dictate: '입력창 받아쓰기',
  empty: '못 들음',
  close: '잘못 불렀어 · 닫아',
  again: '다시 말해 줘',
  fix: '사람이 고침',
  test: '인식률 시험',
};

/**
 * 서버에 쌓인 음성 기록 요약 (api/v1/ai/voice-log/summary). 대표 · 운영자는 모든 계정, 그 밖에는 내 기록만.
 * 실사용: 받아 적은 말 대비 못 들음 · 다시 말해 · 고친 비율, 호출 대비 '잘못 불렀어'(잘못 켜짐 추정).
 */
export function VoiceStats({ reload }: { reload: number }) {
  const [days, setDays] = useState(30);
  const [S, setS] = useState<VoiceSummary | null>(null);
  const load = useCallback(
    () => api<VoiceSummary>(`ai/voice-log/summary?days=${days}`).then(setS),
    [days],
  );
  useEffect(() => {
    load().catch((e: Error) => toast(e.message));
  }, [load, reload]);

  const exportCsv = async () => {
    try {
      const R = await api<VoiceLogRow[]>(`ai/voice-log?days=${days}`);
      const q = (c: unknown) => `"${String(c ?? '').replace(/"/g, '""')}"`;
      const rows = [
        [
          '시각',
          '사람',
          '종류',
          '받아쓰기',
          '기기',
          '들은 말',
          '고친 말',
          '정답 문장',
          '정답',
          '오류율(원문)',
          '오류율(보정)',
          '받아쓰기 ms',
          '시험 묶음',
          '장소',
        ],
        ...R.map((r) => [
          dt(r.at),
          r.userName,
          KIND[r.kind] ?? r.kind,
          eng(r.engine),
          r.device,
          r.raw,
          r.fixed,
          r.expected === 'dictate' ? '' : r.expected,
          r.ok == null ? '' : r.ok ? 'O' : 'X',
          cerTxt(r.cer),
          cerTxt(r.cerFixed),
          r.ms,
          r.runId,
          r.place,
        ]),
      ];
      download(
        `음성기록_${days}일_${new Date().toISOString().slice(0, 10)}.csv`,
        '﻿' + rows.map((r) => r.map(q).join(',')).join('\n'),
      );
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <div className="card" style={{ marginTop: 6 }}>
      <div className="row" style={{ gap: 8, alignItems: 'baseline' }}>
        <h3 className="grow" style={{ margin: 0 }}>
          실사용 · 시험 기록{' '}
          <span className="xs mut" style={{ fontWeight: 500 }}>
            {S?.scope === 'all' ? '모든 계정' : '내 기록'} · 서버
          </span>
        </h3>
        <select
          style={{ width: 'auto' }}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>
              최근 {d}일
            </option>
          ))}
        </select>
        <button className="btn sm" onClick={() => void exportCsv()}>
          엑셀(CSV) 받기
        </button>
      </div>

      <div className="sm" style={{ margin: '12px 0 6px', fontWeight: 700 }}>
        실제로 쓴 기록
      </div>
      {S?.use.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>받아쓰기 · 기기</th>
                <th>부름 (호출어 · 버튼)</th>
                <th>받아 적음</th>
                <th>못 들음</th>
                <th>다시 말해 줘</th>
                <th>사람이 고침</th>
                <th>잘못 켜짐 추정</th>
              </tr>
            </thead>
            <tbody>
              {S.use.map((u) => {
                const said = u.cmd + u.dictate;
                return (
                  <tr key={u.engine + u.device}>
                    <td className="sm">
                      {eng(u.engine)} · {u.device}
                    </td>
                    <td>
                      {u.wake + u.tap}{' '}
                      <span className="xs mut">
                        ({u.wake} · {u.tap})
                      </span>
                    </td>
                    <td>{said}</td>
                    <td>
                      {pct(u.empty, said + u.empty)}{' '}
                      <span className="xs mut">{u.empty}</span>
                    </td>
                    <td>
                      {pct(u.again, said)}{' '}
                      <span className="xs mut">{u.again}</span>
                    </td>
                    <td>
                      {pct(u.fix, said)}{' '}
                      <span className="xs mut">
                        {u.fix}
                        {u.fixCer != null
                          ? ` · 오류율 ${cerTxt(u.fixCer)}`
                          : ''}
                      </span>
                    </td>
                    <td>
                      {pct(u.close, u.wake)}{' '}
                      <span className="xs mut">{u.close}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">아직 음성으로 쓴 기록이 없어요</div>
      )}

      <div className="sm" style={{ margin: '16px 0 6px', fontWeight: 700 }}>
        인식률 시험
      </div>
      {S?.tests.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>시각</th>
                <th>사람</th>
                <th>받아쓰기 · 기기</th>
                <th>장소</th>
                <th>명령 정답률</th>
                <th>오류율 원문 → 보정</th>
                <th>호출 성공</th>
                <th>받아쓰기 시간</th>
              </tr>
            </thead>
            <tbody>
              {S.tests.map((t) => (
                <tr key={t.runId}>
                  <td className="xs">{dt(t.at)}</td>
                  <td className="sm">{t.userName}</td>
                  <td className="sm">
                    {eng(t.engine)} · {t.device}
                  </td>
                  <td className="sm">{t.place}</td>
                  <td>
                    <b>{pct(t.ok, t.n)}</b>{' '}
                    <span className="xs mut">
                      {t.ok}/{t.n}
                    </span>
                  </td>
                  <td>
                    {cerTxt(t.cer)} → {cerTxt(t.cerFixed)}
                  </td>
                  <td>
                    {t.wakeN
                      ? `${pct(t.wakeOk, t.wakeN)} (${t.wakeOk}/${t.wakeN})`
                      : '-'}
                  </td>
                  <td>
                    {t.ms == null ? '-' : `${(t.ms / 1000).toFixed(1)}초`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          아직 시험 기록이 없어요. 위 ‘인식률 시험’을 해 보세요
        </div>
      )}
      <div className="note" style={{ marginTop: 8 }}>
        못 들음 = 부른 뒤 아무 말도 받아 적지 못함. 사람이 고침 = 최근 음성 인식
        기록에서 ‘고치기’로 바로잡은 말. 잘못 켜짐 추정 = 호출어로 켜진 뒤 “잘못
        불렀어 · 닫아”로 닫은 비율.
      </div>
    </div>
  );
}
