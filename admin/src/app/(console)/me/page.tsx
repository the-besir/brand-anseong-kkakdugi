'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Card, DeleteAccountModal, DevicePerms, PasswordModal, toast } from '@the-besir/ui';
import { api, inApp, logout, testPush, useMe } from '@the-besir/web/client';
import { AiConnCard } from '@/components/ai-conn-card';
import { AiSettingsCard } from '@/components/ai-settings-card';
import { ROLE } from '@/components/profile-menu';
import { canSeeMenu } from '@/lib/menus';
import { AI_CONNECT } from '../_dash/ui';

/**
 * 설정: 내 계정에만 해당하는 것들 (프로필 레이어 > 설정). 메뉴 권한과 상관없이 누구나 연다.
 * 다른 사람 계정 · 권한 관리는 '계정' 메뉴(/settings).
 */
export default function MySettingsPage() {
  const { me } = useMe();
  const [pw, setPw] = useState(false);
  const [del, setDel] = useState(false);
  if (!me) return null;
  const u = me.user;
  const role = u.kind === 'OPERATOR' ? ROLE.OPERATOR : ROLE[u.hqRole ?? ''];
  const rows: [string, string | null | undefined][] = [
    ['이름', u.name],
    ['역할', role],
    ['로그인 이메일', u.email],
  ];

  return (
    <div className="col" style={{ gap: 14, maxWidth: 640 }}>
      <Card
        title="내 정보"
        right={
          canSeeMenu(me.access, 'settings') ? (
            <Link className="btn sm ghost" href="/settings">
              계정 관리
            </Link>
          ) : undefined
        }
      >
        <div className="col" style={{ gap: 8 }}>
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="row" style={{ gap: 12 }}>
                <span className="mut sm" style={{ width: 96, flex: 'none' }}>
                  {k}
                </span>
                <span className="sm">{v}</span>
              </div>
            ))}
          <div className="xs mut">이름 · 이메일은 계정 관리 권한이 있는 분이 바꿔요.</div>
        </div>
      </Card>

      <Card title="비밀번호">
        <div className="row" style={{ gap: 10 }}>
          <span className="sm mut grow">로그인할 때 쓰는 비밀번호를 바꿔요.</span>
          <button className="btn sm" onClick={() => setPw(true)}>
            비밀번호 변경
          </button>
        </div>
      </Card>

      <Card title="휴대폰 권한">
        <DevicePerms />
      </Card>

      <Card title="알림">
        {inApp() ? (
          <div className="row" style={{ gap: 10 }}>
            <span className="sm mut grow">이 휴대폰으로 시험 알림을 보내 잘 오는지 확인해요.</span>
            <button className="btn sm" onClick={() => void testPush().then(toast)}>
              알림 시험
            </button>
          </div>
        ) : (
          <div className="sm mut">알림은 휴대폰 앱으로 와요. 알림 시험은 앱의 이 화면에서 할 수 있어요.</div>
        )}
      </Card>

      {canSeeMenu(me.access, 'ai') && <AiSettingsCard />}

      {AI_CONNECT && <AiConnCard />}

      <Card title="로그인">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => void logout()}>
            로그아웃
          </button>
          <span className="grow" />
          <button className="btn sm ghost mut" onClick={() => setDel(true)}>
            계정 삭제 요청
          </button>
        </div>
      </Card>

      {pw && (
        <PasswordModal
          onSave={(current, next) => api('auth/password', { body: { current, next } }).then(() => undefined)}
          onClose={() => setPw(false)}
        />
      )}
      {del && (
        <DeleteAccountModal
          onSend={(reason) => api('account/delete-request', { body: { reason } }).then(() => undefined)}
          onClose={() => setDel(false)}
        />
      )}
    </div>
  );
}
