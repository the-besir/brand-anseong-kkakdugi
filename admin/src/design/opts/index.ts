import type { OptDef } from '../options';
import { OPTS as dash } from './dash';
import { OPTS as brief } from './brief';
import { OPTS as ai } from './ai';
import { OPTS as cal } from './cal';
import { OPTS as stores } from './stores';
import { OPTS as logi } from './logi';
import { OPTS as mkt } from './mkt';
import { OPTS as sv } from './sv';
import { OPTS as notice } from './notice';
import { OPTS as open } from './open';
import { OPTS as contract } from './contract';
import { OPTS as area } from './area';
import { OPTS as comp } from './comp';
import { OPTS as acct } from './acct';
import { OPTS as approvals } from './approvals';
import { OPTS as routines } from './routines';
import { OPTS as conn } from './conn';
import { OPTS as settings } from './settings';
import { OPTS as me } from './me';
import { OPTS as sales } from './sales';
import { OPTS as krea } from './krea';
import { OPTS as mktReply } from './mkt-reply';
import { OPTS as mktPost } from './mkt-post';
import { OPTS as mktLinks } from './mkt-links';
import { OPTS as mktAcct } from './mkt-acct';
import { OPTS as consult } from './consult';
import { OPTS as shellM } from './shell-m';
import { OPTS as logiTabs } from './logi-tabs';

/** 화면별 선택지 파일을 모은다. 화면마다 파일이 따로라 여러 화면을 동시에 고쳐도 겹치지 않는다 */
export const PAGE_OPTS: Record<string, OptDef> = {
  ...krea,
  ...dash,
  ...sales,
  ...brief,
  ...ai,
  ...cal,
  ...stores,
  ...logi,
  ...mkt,
  ...sv,
  ...notice,
  ...open,
  ...contract,
  ...area,
  ...comp,
  ...acct,
  ...approvals,
  ...routines,
  ...conn,
  ...settings,
  ...me,
  ...mktReply,
  ...mktPost,
  ...mktLinks,
  ...mktAcct,
  ...consult,
  ...shellM,
  ...logiTabs,
};
