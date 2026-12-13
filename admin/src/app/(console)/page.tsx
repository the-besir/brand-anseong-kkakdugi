import { Card, Empty, Kpi } from '@the-besir/ui';

/** 대시보드. 실제 숫자는 2단계(기본 메뉴)·4단계(수집기)에서 연결한다. */
export default function DashboardPage() {
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="grid g4">
        <Kpi label="오늘 매출" value="–" sub="실시간 POS 연결 전" />
        <Kpi label="운영 매장" value="–" sub="직영 · 가맹" />
        <Kpi label="오늘 발주" value="–" sub="마감 15:00" />
        <Kpi label="승인 대기" value="–" sub="게시 · 답글 · 발주 입력" />
      </div>
      <Card title="매장별 실시간 매출">
        <Empty>POS 수집기가 연결되면 매장별 매출이 여기에 표시돼요.</Empty>
      </Card>
    </div>
  );
}
