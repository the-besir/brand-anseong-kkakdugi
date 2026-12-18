'use client';

import { Card, DevicePerms } from '@the-besir/ui';
import { MeSub } from '../sub';

/** 마이페이지 › 휴대폰 권한 */
export default function MyPermsPage() {
  return (
    <MeSub title="휴대폰 권한">
      <Card>
        <DevicePerms />
      </Card>
    </MeSub>
  );
}
