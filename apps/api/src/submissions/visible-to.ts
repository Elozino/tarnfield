import {
  can,
  isClosed,
  Permission,
  type QueueItem,
  type Role,
  ROLE_LABEL,
  type SubmissionDetail,
  SubmissionStatus,
  isOpenForDecision,
} from '@tarnfield/shared';
import { AGENT_NAMES } from '../agents/agent-prompt.js';

/** Takes out of a list row what this role may not see. */
export function rowFor(role: Role, item: QueueItem): QueueItem {
  if (can(role, Permission.seeAdvice)) return item;
  // The headline of a prepared file is the agent's advice in one line.
  const isAdvice = isOpenForDecision(item.status) || isClosed(item.status);
  return {
    ...item,
    recommendation: null,
    indicativePremium: null,
    requiredRole: null,
    headline: isAdvice ? withoutAdvice(item) : item.headline,
  };
}

function withoutAdvice({ status, assignedRole }: QueueItem) {
  if (status === SubmissionStatus.quoted) return 'Quoted';
  if (status === SubmissionStatus.declined) return 'Declined';
  return `Complete, and with the ${ROLE_LABEL[assignedRole]}`;
}

/** An event that gives away what was recommended, or a decision still being weighed. */
const isJudgement = ({ actor, detail }: SubmissionDetail['events'][number]) =>
  actor === AGENT_NAMES.analyst || 'recommendation' in detail || 'why' in detail;

/** Takes out of a file what this role may not see. Done here, so it never leaves the server. */
export function detailFor(role: Role, detail: SubmissionDetail): SubmissionDetail {
  if (can(role, Permission.seeAdvice)) return detail;
  return {
    ...detail,
    ...rowFor(role, detail),
    preparation: detail.preparation && {
      ...detail.preparation,
      agentRecommendation: null,
      recommendation: null,
      indicativePremium: null,
      requiredRole: null,
      summary: '',
      reasons: [],
      concerns: [],
      checks: [],
      findings: [],
    },
    // Once it is decided, the reason is needed: a broker who asks is told.
    decisions: isClosed(detail.status) ? detail.decisions : [],
    events: detail.events.filter((event) => !isJudgement(event)),
    policyRecord: null,
  };
}
