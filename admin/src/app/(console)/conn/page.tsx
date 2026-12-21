'use client';

import { useCallback, useEffect, useState } from 'react';
import { CONN_KINDS, CONN_STATUS_LABEL, connLabels, type ConnField, type ConnKind, type ConnStatus } from '@the-besir/shared';
import { Card, Empty, Modal, PasswordInput, Select, toast, SkTable } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { OpenubLogin, useOperator } from '@/components/openub-login';
import { useSkin } from '@/design/skin';
import { ConnN } from './v2/conn-n';

interface Conn {
  id: string;
  /** 시트에서 옮긴 계정 중에는 아직 CONN_KINDS 에 없는 종류도 있다 */
  kind: string;
  scope: string;
  storeName: string | null;
  username: string | null;
  hasPassword: boolean;
  config: Record<string, string>;
  status: ConnStatus;
  message: string | null;
  checkedAt: string | null;
  updatedAt: string;
}

interface Store {
  id: string;
  name: string;
  type: string;
  status: string;
}

type Form = { kind: ConnKind; scope: string; username: string; password: string; config: Record<string, string>; isNew: boolean };

const STATUS_CLS: Record<ConnStatus, string> = {
  unchecked: 'yel',
  connected: 'grn',
  login_failed: 'red',
  expired: 'red',
  revoked: 'mut',
  not_set: 'mut',
};

const KIND_OPTS = (Object.keys(CONN_KINDS) as ConnKind[]).map((k) => ({ value: k, label: CONN_KINDS[k].label }));

const known = (k: string): k is ConnKind => k in CONN_KINDS;
const kindLabel = (k: string) => (known(k) ? CONN_KINDS[k].label : k);

const fieldLabel = (kind: string, key: string, value: string) => {
  const f = known(kind) ? CONN_KINDS[kind].fields.find((x) => x.key === key) : undefined;
  const opt = f && 'options' in f ? f.options.find((o) => o.value === value) : undefined;
  return `${f?.label ?? key} ${opt?.label ?? value}`;
};

/** 바로가기: 자주 여는 외부 관리 사이트 (기존 본사앱 연동 화면의 바로가기) */
const SHORTCUTS: { group: string; links: [string, string][] }[] = [
  {
    group: 'POS · 물류',
    links: [
      ['키움포스 관리자', 'https://m.kiwoompaypos.co.kr/login?ReturnUrl=%2fmain'],
      ['오케이포스 (본점 · 동탄)', 'https://kis.okpos.co.kr'],
      ['오케이포스 (오창)', 'https://nice.okpos.co.kr'],
      ['제때 물류', 'https://ebiz.jette.co.kr'],
    ],
  },
  {
    group: '리뷰 · SNS',
    links: [
      ['네이버 스마트플레이스', 'https://new.smartplace.naver.com'],
      ['카카오톡 채널 관리자센터', 'https://center-pf.kakao.com'],
      ['인스타그램', 'https://www.instagram.com/ggagdugi.official'],
      ['스레드', 'https://www.threads.com/@ggagdugi.official'],
      ['Meta 비즈니스 스위트', 'https://business.facebook.com'],
    ],
  },
  {
    group: '구글 · 우리 사이트',
    links: [
      ['구글 캘린더', 'https://calendar.google.com'],
      ['구글 드라이브', 'https://drive.google.com'],
      ['브랜드 홈페이지', 'https://landing.anseongkkakdugi.com'],
      ['점주 앱 (웹)', 'https://ow.anseongkkakdugi.com'],
    ],
  },
];

/** 연동: 시안 전환. 2차('n')는 v2/conn-n.tsx, 그 밖에는 옛 화면 그대로 */
export default function ConnPage() {
  const skin = useSkin();
  return skin === 'n' ? <ConnN /> : <ConnLegacy />;
}

/** 연동(옛 화면): POS · 물류 등 외부 계정. 비밀번호는 서버에 암호화돼 저장되고 화면에는 저장 여부만 보인다 */
function ConnLegacy() {
  const { me } = useMe();
  const canWrite = me?.access.conn === 'WRITE';
  const [rows, setRows] = useState<Conn[] | null>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [edit, setEdit] = useState<Form | null>(null);

  const reload = useCallback(() => {
    api<Conn[]>('connections')
      .then(setRows)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(reload, [reload]);
  useEffect(() => {
    api<Store[]>('stores')
      .then((s) => setStores(s.filter((x) => x.type !== 'PARTNER' && x.status !== 'CLOSED')))
      .catch(() => {});
  }, []);

  const remove = async (c: Conn) => {
    if (!confirm(`${kindLabel(c.kind)} ${c.storeName ?? '본사'} 계정을 지울까요? 저장된 비밀번호도 같이 지워지고, 이 계정으로 하던 수집이 멈춰요.`)) return;
    try {
      await api(`connections/${c.id}`, { method: 'DELETE' });
      toast('연동 정보를 지웠어요.');
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  // 수집 작업을 만든다. 처리기가 로그인해 받으면 상태가 '연결됨'으로 바뀐다
  // 오케이포스: 그 매장 어제 매출, 키움: 키움 매장 전체 어제 매출, 제때: 배송일 앞뒤 3일 발주
  const collect = async (c: Conn) => {
    const d = new Date(Date.now() + 9 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
    try {
      if (c.kind === 'jette') {
        await api('jette/collect', { body: {} });
        toast('제때 발주를 받는 중이에요. 잠시 뒤 새로고침해 상태를 확인해 주세요.');
        return;
      }
      await api('pos/collect', {
        body: c.kind === 'kiwoom_pos' && c.scope === 'hq' ? { date: d, vendor: 'kiwoom' } : { date: d, storeId: c.scope },
      });
      toast(`${c.storeName ?? '키움 매장'} ${d} 매출을 받는 중이에요. 잠시 뒤 새로고침해 상태를 확인해 주세요.`);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row">
        <span className="mut sm">비밀번호는 암호화해 저장하고, 화면·기록 어디에도 다시 보여 주지 않아요. 바꿀 때만 새로 넣어 주세요.</span>
        <span className="grow" />
        {canWrite && (
          <button className="btn sm" onClick={() => setEdit({ kind: 'okpos', scope: '', username: '', password: '', config: {}, isNew: true })}>
            + 계정 추가
          </button>
        )}
      </div>

      <Card>
        {!rows ? (
          <SkTable rows={6} cols={6} title={false} card={false} />
        ) : rows.length === 0 ? (
          <Empty>아직 저장된 계정이 없어요. ‘계정 추가’로 POS · 물류 계정을 넣어 주세요.</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th align="left">서비스</th>
                  <th align="left">매장</th>
                  <th align="left">아이디</th>
                  <th align="left">추가 정보</th>
                  <th align="left">비밀번호</th>
                  <th align="left">상태</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <b>{kindLabel(c.kind)}</b>
                    </td>
                    <td className="sm">{c.storeName ?? '본사'}</td>
                    <td className="sm">{c.username ?? '–'}</td>
                    <td className="xs mut">
                      {Object.entries(c.config)
                        .map(([k, v]) => fieldLabel(c.kind, k, v))
                        .join(' · ') || '–'}
                    </td>
                    <td className="sm">{c.kind === 'openub' ? <span className="mut">필요 없음</span> : c.hasPassword ? '저장됨' : <span className="red">없음</span>}</td>
                    <td className="sm">
                      <span className={STATUS_CLS[c.status] ?? 'mut'}>{CONN_STATUS_LABEL[c.status] ?? c.status}</span>
                      {c.message && <div className="xs mut">{c.message}</div>}
                    </td>
                    <td align="right" style={{ whiteSpace: 'nowrap' }}>
                      {canWrite && known(c.kind) && (
                        <>
                          {['okpos', 'kiwoom_pos', 'jette'].includes(c.kind) && c.hasPassword && (
                            <>
                              <button className="btn sm ghost" onClick={() => void collect(c)}>
                                {c.kind === 'jette' ? '발주 받기' : '어제 매출 받기'}
                              </button>{' '}
                            </>
                          )}
                          {c.kind === 'openub' && c.username && (
                            <>
                              <OpenubLogin label="로그인" className="btn sm ghost" />{' '}
                            </>
                          )}
                          <button
                            className="btn sm ghost"
                            onClick={() =>
                              known(c.kind) && setEdit({ kind: c.kind, scope: c.scope, username: c.username ?? '', password: '', config: c.config, isNew: false })
                            }
                          >
                            수정
                          </button>{' '}
                          <button className="btn sm ghost" onClick={() => void remove(c)}>
                            삭제
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="바로가기">
        <div className="col" style={{ gap: 10 }}>
          {SHORTCUTS.map((g) => (
            <div key={g.group}>
              <div className="xs mut" style={{ marginBottom: 6 }}>
                {g.group}
              </div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {g.links.map(([label, href]) => (
                  <a key={href} className="btn sm" href={href} target="_blank" rel="noreferrer">
                    {label}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {edit && (
        <ConnForm
          form={edit}
          stores={stores}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function ConnForm({ form, stores, onClose, onSaved }: { form: Form; stores: Store[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(form);
  // 오픈업은 운영사(더비서) 계정: 운영사에게만 고를 수 있게
  const operator = useOperator();
  const kindOpts = operator ? KIND_OPTS : KIND_OPTS.filter((o) => o.value !== 'openub');
  const [busy, setBusy] = useState(false);
  const def = CONN_KINDS[f.kind];
  const scope = def.scope === 'hq' ? 'hq' : f.scope;

  const save = async () => {
    setBusy(true);
    try {
      await api('connections', {
        method: 'PUT',
        body: { kind: f.kind, scope, username: f.username, password: f.password || undefined, config: f.config },
      });
      toast('저장했어요. 다음 수집 때 로그인을 확인해요.');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={f.isNew ? '계정 추가' : `${def.label} 계정 수정`}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          <button className="btn pri" disabled={busy} onClick={() => void save()}>
            저장
          </button>
        </>
      }
    >
      <div className="col" style={{ gap: 10 }}>
        <div className="grid g2">
          <div>
            <label>서비스</label>
            <Select
              value={f.kind}
              disabled={!f.isNew}
              onChange={(kind) => setF({ ...f, kind, config: {} })}
              options={kindOpts}
            />
          </div>
          <div>
            <label>매장</label>
            {def.scope === 'hq' ? (
              <input value="본사 (전체 매장 공통)" readOnly />
            ) : (
              <Select
                value={f.scope || null}
                disabled={!f.isNew}
                placeholder="매장 선택"
                onChange={(s) => setF({ ...f, scope: s })}
                options={(def.scope === 'any' ? [{ value: 'hq', label: '본사' }] : []).concat(stores.map((s) => ({ value: s.id, label: s.name })))}
              />
            )}
          </div>
        </div>
        <div className="xs mut">{def.hint}</div>
        {(def.fields as readonly ConnField[]).filter((fd) => !(fd.storeOnly && scope === 'hq')).map((fd) => (
          <div key={fd.key}>
            <label>{fd.label}</label>
            {fd.options ? (
              <Select
                value={f.config[fd.key] || null}
                placeholder={`${fd.label} 선택`}
                onChange={(v) => setF({ ...f, config: { ...f.config, [fd.key]: v } })}
                options={[...fd.options]}
              />
            ) : (
              <input value={f.config[fd.key] ?? ''} onChange={(e) => setF({ ...f, config: { ...f.config, [fd.key]: e.target.value } })} />
            )}
          </div>
        ))}
        <div className="grid g2">
          <div>
            <label>{connLabels(f.kind).user}</label>
            <input autoComplete="off" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
          </div>
          {f.kind !== 'openub' && <div>
            <label>{connLabels(f.kind).secret}</label>
            <PasswordInput
              autoComplete="new-password"
              placeholder={f.isNew ? '' : '바꿀 때만 입력'}
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
            />
          </div>}
        </div>
      </div>
    </Modal>
  );
}
