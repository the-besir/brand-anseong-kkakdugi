// 캘린더 화면용 날짜 도우미 · 앱 일정(계약 만료 · 로열티 · 법정/세무) · 구글 캘린더 스타일(기존 본사앱 GC_CSS 그대로)

export interface CalStore {
  id: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
  contractStart: string | null;
  contractEnd: string | null;
}

export interface AppEvent {
  date: string;
  title: string;
  c: 'yel' | 'blu' | 'red' | 'grn';
}

/** 본사 일정 (server calendar API). 종일이면 start · end 는 날짜(끝 포함), 아니면 'YYYY-MM-DDTHH:mm' */
export interface CalEv {
  id: string;
  title: string;
  allDay: boolean;
  start: string;
  end: string;
  location: string | null;
  description: string | null;
  color: string | null;
  google: boolean;
  syncError: string | null;
}

/** 하루 칸에 그리는 일정 한 줄 (앱 일정 + 본사 일정) */
export interface CalItem {
  app?: 1;
  ev?: CalEv;
  g?: 1;
  i?: number;
  title: string;
  allDay: boolean;
  time?: string;
  sort: string;
  col: string;
  loc?: string;
}

const KSTD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' });
export const dstr = (d: Date) => KSTD.format(d);
export const today = () => dstr(new Date());
export const addDays = (ds: string, n: number) => dstr(new Date(new Date(`${ds}T12:00:00+09:00`).getTime() + n * 86_400_000));
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const dow = (ds: string) => new Date(`${ds}T12:00:00+09:00`).getUTCDay();
export const dLabel = (ds: string) => {
  const [, m, d] = ds.split('-').map(Number);
  return `${m}/${d}(${DOW[dow(ds)]})`;
};
export const addYm = (ym: string, n: number) => {
  let [y, m] = ym.split('-').map(Number);
  m += n;
  while (m < 1) {
    m += 12;
    y--;
  }
  while (m > 12) {
    m -= 12;
    y++;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
};
export const dDiff = (a: string, b: string) =>
  Math.round((new Date(`${b}T12:00:00+09:00`).getTime() - new Date(`${a}T12:00:00+09:00`).getTime()) / 86_400_000);

/** 법정 · 세무 일정 (기존 본사앱 lawEvents 고정 목록 + 가맹점 계약 만료 기준 통지 기간) */
export function lawEvents(from: string, to: string, stores: CalStore[]) {
  const E: (AppEvent & { k: 'law' | 'tax' })[] = [];
  const y0 = Number(from.slice(0, 4)),
    y1 = Number(to.slice(0, 4));
  for (let y = y0; y <= y1; y++) {
    E.push({ date: `${y}-03-31`, title: '광고 · 판촉비 집행 내역 가맹점 통보 마감 (지난해분)', c: 'yel', k: 'law' });
    E.push({ date: `${y}-03-31`, title: '법인세 신고 · 납부 마감', c: 'blu', k: 'tax' });
    E.push({ date: `${y}-04-30`, title: '정보공개서 정기 변경등록 마감 (사업연도 종료 후 120일)', c: 'yel', k: 'law' });
    ['01-25', '04-25', '07-25', '10-25'].forEach((d, i) =>
      E.push({ date: `${y}-${d}`, title: `부가세 ${i % 2 ? '예정' : '확정'} 신고 · 납부`, c: 'blu', k: 'tax' }),
    );
    for (let m = 1; m <= 12; m++) E.push({ date: `${y}-${String(m).padStart(2, '0')}-10`, title: '원천세 신고 · 납부', c: 'blu', k: 'tax' });
  }
  stores
    .filter((s) => s.status !== 'CLOSED' && s.type === 'FRANCHISE' && s.contractEnd)
    .forEach((s) => {
      const end = s.contractEnd!;
      E.push({ date: addDays(end, -180), title: `${s.name} 계약 갱신 · 조건 변경 통지 기간 시작 (만료 180일 전)`, c: 'yel', k: 'law' });
      E.push({ date: addDays(end, -90), title: `${s.name} 갱신 거절 · 조건 변경 서면 통지 마감 (만료 90일 전)`, c: 'red', k: 'law' });
      E.push({ date: end, title: `${s.name} 가맹계약 만료`, c: 'yel', k: 'law' });
    });
  // 창업 문의(가맹금 수령 가능일) · 필수품목 협의 마감은 해당 API 가 생기면 붙인다
  return E.filter((e) => e.date >= from && e.date <= to).sort((a, b) => a.date.localeCompare(b.date));
}

/** 앱 일정: 계약 만료 · 로열티 납부일 · 법정/세무 일정 (한 달치) */
export function appEvents(ym: string, stores: CalStore[], royaltyDueDay: number | null) {
  const E: AppEvent[] = [];
  stores.forEach((s) => {
    if (s.type !== 'PARTNER' && s.contractEnd && s.contractEnd.slice(0, 7) === ym)
      E.push({ date: s.contractEnd, title: `${s.name} 가맹계약 만료`, c: 'yel' });
  });
  // 로열티 납부일은 회계(2차 기능)를 켰을 때만
  if (royaltyDueDay != null) E.push({ date: `${ym}-${String(royaltyDueDay || 10).padStart(2, '0')}`, title: '로열티 납부일', c: 'blu' });
  lawEvents(`${ym}-01`, `${ym}-31`, stores)
    .filter((e) => !/가맹계약 만료$/.test(e.title))
    .forEach((e) => E.push({ date: e.date, title: e.title, c: e.c === 'blu' ? 'blu' : 'yel' }));
  return E;
}

export const GC_COL: Record<string, string> = {
  '': '#039be5',
  '1': '#7986cb',
  '2': '#33b679',
  '3': '#8e24aa',
  '4': '#e67c73',
  '5': '#f6bf26',
  '6': '#f4511e',
  '7': '#039be5',
  '8': '#616161',
  '9': '#3f51b5',
  '10': '#0b8043',
  '11': '#d50000',
};
export const GC_NAME: Record<string, string> = {
  '7': '공작',
  '1': '라벤더',
  '2': '세이지',
  '3': '포도',
  '4': '플라밍고',
  '5': '바나나',
  '6': '귤',
  '8': '흑연',
  '9': '블루베리',
  '10': '바질',
  '11': '토마토',
};

/** 기존 본사앱이 캘린더 화면에서만 넣던 스타일 (kk.css 에 없는 gc-* 클래스) */
export const GC_CSS =
  '.gc-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}.gc-create{display:inline-flex;align-items:center;gap:8px;border:0;background:var(--bg2);box-shadow:0 1px 3px rgba(0,0,0,.18);border-radius:16px;padding:10px 18px 10px 12px;font-weight:700;font-size:14px;cursor:pointer;color:var(--tx)}.gc-create svg{display:none}.gc-plus{font-size:26px;line-height:20px;font-weight:300;background:linear-gradient(135deg,#ea4335,#fbbc05 40%,#34a853 70%,#4285f4);-webkit-background-clip:text;color:transparent}.gc-nav{border:0;background:none;width:34px;height:34px;border-radius:50%;font-size:20px;cursor:pointer;color:var(--tx)}.gc-nav:hover{background:var(--bg3)}.gc-title{font-size:21px;font-weight:600;letter-spacing:-.02em;margin-left:4px}' +
  '.gc-card{padding:0;overflow:hidden}.gc-dow{display:grid;grid-template-columns:repeat(7,1fr);border-bottom:1px solid var(--line)}.gc-dow div{text-align:center;font-size:11px;font-weight:600;color:var(--mut);padding:8px 0 6px}.gc-dow .sun{color:#d93025}.gc-dow .sat{color:#1a73e8}' +
  '.gc-grid{display:grid;grid-template-columns:repeat(7,1fr);min-height:620px}.gc-cell{border-right:1px solid var(--line);border-bottom:1px solid var(--line);padding:4px 4px 2px;min-width:0;cursor:pointer;overflow:hidden}.gc-cell:nth-child(7n){border-right:0}.gc-cell:hover{background:rgba(0,0,0,.02)}.gc-cell.out .gc-dn{color:var(--mut2)}.gc-cell.sel{background:rgba(26,115,232,.06)}' +
  '.gc-dn{width:24px;height:24px;margin:0 auto 2px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:600}.gc-dn.today{background:#1a73e8;color:#fff}.gc-dn.sun{color:#d93025}.gc-dn.today.sun{color:#fff}' +
  '.gc-ev{display:flex;align-items:center;gap:5px;font-size:12px;padding:1px 4px;border-radius:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:1px;cursor:pointer}.gc-ev:hover{background:var(--bg3)}.gc-ev i{flex:0 0 8px;height:8px;border-radius:50%}.gc-t{color:var(--mut);font-size:11.5px}.gc-ev.all{color:#fff;font-weight:600;display:block}.gc-more{font-size:11.5px;font-weight:600;color:var(--mut);padding:1px 4px;border-radius:4px}.gc-more:hover{background:var(--bg3)}' +
  '.gc-bar{font-size:10px;color:#fff;border-radius:3px;padding:0 3px;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:15px}' +
  '.gc-daylist{background:var(--bg2);border-radius:20px;margin-top:12px;padding:14px 16px}.gc-dlh{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.gc-li{display:flex;align-items:center;gap:10px;padding:10px 4px;border-bottom:1px solid var(--line);cursor:pointer}.gc-li:last-child{border-bottom:0}.gc-li i{flex:0 0 10px;height:10px;border-radius:50%}.gc-lt{font-size:12.5px;color:var(--mut);width:46px;flex:0 0 46px}' +
  '.gc-ld{display:flex;gap:14px;padding:10px 16px;border-bottom:1px solid var(--line)}.gc-ldd{width:70px;flex:0 0 70px;display:flex;align-items:baseline;gap:6px}.gc-ldd b{font-size:22px;font-weight:500}.gc-ldd span{font-size:11px;color:var(--mut)}.gc-ld.today .gc-ldd b{color:#fff;background:#1a73e8;border-radius:50%;width:34px;height:34px;display:grid;place-items:center;font-size:17px}' +
  '.gc-wk{--px:44px}.gc-wh,.gc-wall,.gc-wb{display:grid;grid-template-columns:58px repeat(var(--cols),1fr)}.gc-wh div{text-align:center;padding:8px 0;cursor:pointer}.gc-wh span{display:block;font-size:11px;color:var(--mut);font-weight:600}.gc-wh b{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:50%;font-size:22px;font-weight:500}.gc-wh .today b{background:#1a73e8;color:#fff}.gc-wh .today span{color:#1a73e8}' +
  '.gc-wall{border-bottom:1px solid var(--line2)}.gc-wall>div{padding:2px;min-height:24px;border-left:1px solid var(--line)}.gc-wall>div:first-child{border-left:0;font-size:10px;text-align:right;padding:6px 6px 0 0}.gc-wb{max-height:640px;overflow-y:auto;position:relative}.gc-axis div{height:44px;font-size:10px;color:var(--mut);text-align:right;padding-right:6px;transform:translateY(-6px)}.gc-col{position:relative;border-left:1px solid var(--line);cursor:pointer}.gc-hr{height:44px;border-top:1px solid var(--line)}' +
  '.gc-blk{position:absolute;left:2px;right:4px;border-radius:6px;color:#fff;padding:3px 6px;font-size:11.5px;overflow:hidden;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.2)}.gc-blk b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gc-blk span{font-size:11px;opacity:.9}.gc-now{position:absolute;left:0;right:0;height:2px;background:#ea4335}.gc-now:before{content:"";position:absolute;left:-6px;top:-5px;width:12px;height:12px;border-radius:50%;background:#ea4335}' +
  '.gc-pop .gc-ph{display:flex;align-items:center;gap:12px}.gc-pop .gc-ph i{width:16px;height:16px;border-radius:4px}.gc-pop .gc-ph b{font-size:21px;font-weight:500}.gc-pr{margin-top:10px;font-size:14px;line-height:1.5}' +
  '.gc-tin{font-size:22px!important;border:0!important;border-bottom:2px solid #1a73e8!important;border-radius:0!important;padding:6px 2px!important;background:transparent!important;width:100%}.gc-dt{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.gc-dt input{width:auto;flex:1 1 120px}.gc-edit textarea,.gc-edit input{width:100%}.gc-edit input[type=checkbox]{width:auto;margin:0}.gc-cols{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}.gc-cols button{width:22px;height:22px;border-radius:50%;border:2px solid transparent;cursor:pointer}.gc-cols button.on{border-color:var(--tx);box-shadow:0 0 0 2px var(--bg2) inset}' +
  '@media(max-width:860px){.gc-grid{min-height:0;grid-auto-rows:minmax(74px,auto)}.gc-cell{padding:3px 2px}.gc-title{font-size:18px;flex-basis:100%;order:-1;margin:0 0 4px}.gc-create{padding:8px 14px 8px 10px}.gc-wh b{width:32px;height:32px;font-size:17px}.gc-wk{--px:40px}.gc-ld{padding:10px 12px}}';
