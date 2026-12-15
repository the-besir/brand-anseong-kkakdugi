import { docHqFields, docSignRoles } from '@the-besir/shared';
import {
  TPL_BLANK,
  TPL_DISCLOSURE,
  TPL_FRANCHISE,
  TPL_NDA,
} from './templates.text';

/** 본사(갑) 서명자 기본값 (기존 본사앱 contractForm) */
export const HQ_SIGNER = '주식회사 푸름에프엔비 (대표 김영진)';
/** 가맹계약 기간 3년 (가맹계약서 제6조) */
export const FRANCHISE_YEARS = 3;

export interface Template {
  key: string;
  title: string;
  kind: '가맹' | '본사' | '기타';
  body: string;
  defaults: Record<string, string>;
}

/** 기존 본사앱 TEMPLATES 그대로 */
export const TEMPLATES: Template[] = [
  {
    key: 'franchise',
    title: '안성깍뚜기 가맹계약서',
    kind: '가맹',
    body: TPL_FRANCHISE,
    defaults: {
      '계약 형태': '신규',
      가입비: '22,000,000원',
      교육비: '3,300,000원',
      계약이행보증금: '2,000,000원',
      로열티: '월 매출액의 2.2% (부가세 포함, 매월 5일까지 납부)',
      영업지역: '가맹점 중앙 기준 반경 500m (특수상권 제외)',
      '가맹비 비고': '정보공개서 기준',
      특약사항: '없음',
    },
  },
  {
    key: 'disclosure',
    title: '가맹계약서·정보공개서 사전 제공 확인서',
    kind: '가맹',
    body: TPL_DISCLOSURE,
    defaults: { '제공 방법': '전자문서(카카오톡 링크) 및 출력물' },
  },
  {
    key: 'nda',
    title: '비밀유지 서약서',
    kind: '본사',
    body: TPL_NDA,
    defaults: {},
  },
  {
    key: 'blank',
    title: '일반 계약서',
    kind: '기타',
    body: TPL_BLANK,
    defaults: {},
  },
];

export const templateOf = (key: string) => TEMPLATES.find((t) => t.key === key);

export const templateList = () =>
  TEMPLATES.map((t) => ({
    key: t.key,
    title: t.title,
    kind: t.kind,
    hqFields: docHqFields(t.body),
    roles: docSignRoles(t.body),
    defaults: t.defaults,
  }));
