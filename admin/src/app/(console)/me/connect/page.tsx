'use client';

import { AiConnCard } from '@/components/ai-conn-card';
import { AI_CONNECT } from '../../_dash/ui';
import { MeSub } from '../sub';

/** 마이페이지 › AI 연결 */
export default function MyConnectPage() {
  return <MeSub title="AI 연결">{AI_CONNECT ? <AiConnCard /> : <div className="empty">AI 연결은 아직 열려 있지 않아요</div>}</MeSub>;
}
