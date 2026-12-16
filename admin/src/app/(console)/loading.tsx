import { Card, Empty } from '@the-besir/ui';

/** 화면을 옮기는 동안 (다음 화면을 아직 못 받았을 때) 바로 보여 준다 */
export default function Loading() {
  return (
    <Card>
      <Empty>불러오는 중…</Empty>
    </Card>
  );
}
