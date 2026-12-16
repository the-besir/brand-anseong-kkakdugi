'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

interface AiConns {
  url: string | null;
  connections: { clientId: string; name: string; since: string; lastUsedAt: string | null }[];
}

const dt = (v: string | null) => {
  if (!v) return '—';
  const d = new Date(v);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * AI 연결: 브랜드의 Claude · ChatGPT 계정(구독)에 '안성깍두기 본사' 커넥터(MCP)를 붙인다.
 * AI 앱에서 커넥터 주소를 넣으면 이 서버 로그인 화면이 열리고, 본사 계정으로 로그인하면 그 계정 권한으로 연결된다.
 */
export function AiConnCard() {
  const [d, setD] = useState<AiConns | null>(null);
  const load = useCallback(() => {
    api<AiConns>('ai/connections')
      .then(setD)
      .catch(() => setD({ url: null, connections: [] }));
  }, []);
  useEffect(load, [load]);
  const cut = async (c: AiConns['connections'][number]) => {
    if (!confirm(`${c.name} 연결을 끊을까요? AI 앱에서 다시 연결해야 써요.`)) return;
    try {
      await api(`ai/connections/${encodeURIComponent(c.clientId)}`, { method: 'DELETE' });
      toast('끊었어요. 1시간 안에 완전히 끊겨요');
      load();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <Card title="AI 연결 (Claude · ChatGPT)">
      {!d ? null : !d.url ? (
        <div className="sm mut">서버에 MCP_URL 이 없어 AI 연결이 꺼져 있어요.</div>
      ) : (
        <div className="col" style={{ gap: 10 }}>
          <div className="sm">
            브랜드 AI 계정에 아래 주소를 커넥터로 추가하고, 열리는 화면에서 본사 계정으로 로그인하세요. 그 계정의 메뉴 권한 안에서 매출 · 리뷰 · 브리핑을 읽고 AI 본사 업무 지시를 처리해요.
          </div>
          <div className="row" style={{ gap: 6 }}>
            <input readOnly value={d.url} className="grow" onFocus={(e) => e.currentTarget.select()} />
            <button
              className="btn sm"
              onClick={() => {
                void navigator.clipboard?.writeText(d.url!);
                toast('복사했어요');
              }}
            >
              복사
            </button>
          </div>
          <div className="xs mut">
            Claude: 설정 → 커넥터 → 커스텀 커넥터 추가 · ChatGPT: 설정 → 앱과 커넥터 → 고급 설정에서 개발자 모드 켜기 → 커넥터 만들기
          </div>
          {d.connections.length ? (
            <table>
              <thead>
                <tr>
                  <th>연결된 AI (내 계정)</th>
                  <th>연결</th>
                  <th>마지막 사용</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.connections.map((c) => (
                  <tr key={c.clientId}>
                    <td>{c.name}</td>
                    <td>{dt(c.since)}</td>
                    <td>{dt(c.lastUsedAt)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="btn sm ghost" onClick={() => void cut(c)}>
                        끊기
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="xs mut">내 계정으로 연결된 AI 가 아직 없어요.</div>
          )}
        </div>
      )}
    </Card>
  );
}
