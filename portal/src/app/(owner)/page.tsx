import { Card, Empty, Kpi } from '@the-besir/ui';

/** 점주 홈. 로그인·매장 연결 후 실제 데이터로 바꾼다. */
export default function OwnerHomePage() {
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="grid g2">
        <Kpi label="오늘 매출" value="–" />
        <Kpi label="발주 마감" value="15:00" sub="취소도 3시 전까지" />
      </div>
      <Card title="확인할 일">
        <Empty>공지 · 서명 · 청구 알림이 여기에 표시돼요.</Empty>
      </Card>
    </div>
  );
}
