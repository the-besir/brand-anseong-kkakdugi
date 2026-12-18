'use client';

import { Card } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';
import { ROLE } from '@/components/profile-menu';
import { MeSub } from '../sub';

/** 마이페이지 › 내 정보 */
export default function MyAccountPage() {
  const { me } = useMe();
  if (!me) return null;
  const u = me.user;
  const role = u.kind === 'OPERATOR' ? ROLE.OPERATOR : ROLE[u.hqRole ?? ''];
  const rows: [string, string | null | undefined][] = [
    ['이름', u.name],
    ['역할', role],
    ['로그인 이메일', u.email],
  ];
  return (
    <MeSub title="내 정보">
      <Card>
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
    </MeSub>
  );
}
