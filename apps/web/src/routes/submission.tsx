import { useQuery } from '@tanstack/react-query';
import {
  can,
  isClosed,
  isOpenForDecision,
  LATE_AFTER_WORKING_DAYS,
  Permission,
  type Person,
  ROLE_LABEL,
  type SubmissionDetail,
  SubmissionStatus,
} from '@tarnfield/shared';
import { useState } from 'react';
import { useParams } from 'react-router';
import { PRIMARY_BUTTON } from '@/components/buttons';
import { PageFailure } from '@/components/failure';
import { ARRIVES, BULLETS, Notice, Problem, Sheet, SHEET } from '@/components/frame';
import { StatusText } from '@/components/labels';
import { SubmissionSkeleton } from '@/components/loading';
import { Advice, Checks } from '@/components/submission/advice';
import { BrokerEmails } from '@/components/submission/broker-emails';
import { Decision } from '@/components/submission/decision';
import { Details } from '@/components/submission/details';
import { Documents } from '@/components/submission/documents';
import { History } from '@/components/submission/history';
import { Progress } from '@/components/submission/progress';
import { ScanCheck } from '@/components/submission/scan-check';
import type { Passage, Source } from '@/components/submission/source';
import { api } from '@/lib/api';
import { day, plural, usd, when } from '@/lib/format';
import { submissionQuery, useAction } from '@/lib/queries';

const Heading = ({ submission }: { submission: SubmissionDetail }) => (
  <header className="mb-6">
    <h1>{submission.insuredName}</h1>
    <p className="mb-1 text-soft">
      {submission.ref} from {submission.brokerName}, received {when(submission.receivedAt)}
    </p>
    <p className="mb-1 text-soft wrap-anywhere">
      {submission.brokerEmail}
      {submission.startDate && `. Cover starts ${day(submission.startDate)}`}
    </p>
    <StatusText
      status={submission.status}
      after={
        submission.status === SubmissionStatus.in_approval
          ? ` with the ${ROLE_LABEL[submission.assignedRole]}`
          : undefined
      }
    />
  </header>
);

function Failed({ submission, canWork }: { submission: SubmissionDetail; canWork: boolean }) {
  const retry = useAction(() => api.post(`submissions/${submission.id}/retry`));
  return (
    <Sheet title="The agents could not finish">
      <p>{submission.failure} Nothing was decided or sent.</p>
      <Problem error={retry.error} />
      {canWork && (
        <button
          className={PRIMARY_BUTTON}
          disabled={retry.isPending}
          onClick={() => retry.mutate()}
        >
          Try again
        </button>
      )}
    </Sheet>
  );
}

function Outcome({ submission: { status, decisions } }: { submission: SubmissionDetail }) {
  const final = decisions.at(-1);
  if (!final) return null;
  const isQuoted = status === SubmissionStatus.quoted;
  return (
    <section
      className={`${SHEET} ${ARRIVES} inset-ring-0! ${isQuoted ? 'bg-quote-tint' : 'bg-decline-tint'}`}
    >
      <h2>{isQuoted ? `Quoted at ${usd(final.premium)} a year` : 'Declined'}</h2>
      <p>{final.reason}</p>
      <p className="mb-0 text-ink-soft">
        {final.userName}, {ROLE_LABEL[final.role]}, {when(final.createdAt)}
      </p>
    </section>
  );
}

const PolicyRecord = ({ record }: { record: Record<string, unknown> }) => (
  <Sheet title="In the policy system">
    <p className="text-soft">
      What was sent to the stand-in for Tarnfield’s policy system once a person decided.
    </p>
    <pre className="max-h-80 overflow-auto rounded-card bg-desk p-4 font-mono text-sm">
      {JSON.stringify(record, null, 2)}
    </pre>
  </Sheet>
);

export function SubmissionPage({ person }: { person: Person }) {
  const { id = '' } = useParams();
  const { data: submission, error, refetch } = useQuery(submissionQuery(id));
  const [openId, setOpenId] = useState<string>();
  const [passage, setPassage] = useState<Passage | null>(null);
  const showSource = ({ documentId, quote }: Source) => {
    setOpenId(documentId);
    setPassage({ documentId, quote, shownAt: Date.now() });
  };
  if (!submission)
    return error ? (
      <PageFailure error={error} onRetry={() => void refetch()} />
    ) : (
      <SubmissionSkeleton />
    );

  const { status, preparation, policyRecord } = submission;
  const isPreparing = status === SubmissionStatus.preparing;
  const isOpen = isOpenForDecision(status);
  const canWork = can(person.role, Permission.workFiles);
  const scansToCheck =
    status === SubmissionStatus.needs_check
      ? submission.documents.filter(({ scan }) => scan && !scan.checkedBy)
      : [];
  const isJudged = preparation?.recommendation && (isOpen || isClosed(status));

  return (
    <div className="grid lg:grid-cols-[1.1fr_1fr]">
      <div className="w-full max-w-200 justify-self-end px-4 pt-10 pb-16 sm:px-8">
        <Heading submission={submission} />
        <Problem error={error} />
        {submission.isLate && (
          <Notice>
            The broker has waited more than {plural(LATE_AFTER_WORKING_DAYS, 'working day')} for us.
          </Notice>
        )}
        {submission.blockedFiles.map(({ id: fileId, name, threat }) => (
          <Notice key={fileId}>
            We blocked {name}. It {threat}, which is how viruses travel. We did not open it or keep
            it.
          </Notice>
        ))}
        {isPreparing && <Progress step={submission.step} />}
        {scansToCheck.map((scan) => (
          <ScanCheck key={scan.id} submissionId={submission.id} scan={scan} canWork={canWork} />
        ))}
        {status === SubmissionStatus.failed && <Failed submission={submission} canWork={canWork} />}
        {isClosed(status) && <Outcome submission={submission} />}
        {preparation && isJudged && (
          <Advice
            preparation={preparation}
            requiredRole={submission.requiredRole}
            onShow={showSource}
          />
        )}
        {preparation && isOpen && (
          <Decision
            // A new version, or a new holder, starts the form again.
            key={`${preparation.id}-${submission.assignedRole}`}
            submission={submission}
            preparation={preparation}
            person={person}
          />
        )}
        {preparation && isJudged && <Checks preparation={preparation} onShow={showSource} />}
        {preparation && !isJudged && !isPreparing && preparation.gaps.length > 0 && (
          <Sheet title="Still missing">
            <ul className={BULLETS}>
              {preparation.gaps.map(({ path, label }) => (
                <li key={path}>{label}</li>
              ))}
            </ul>
          </Sheet>
        )}
        {preparation && !isPreparing && (
          <Details
            key={preparation.id}
            submissionId={submission.id}
            preparation={preparation}
            canEdit={canWork && !isClosed(status)}
            onShow={showSource}
          />
        )}
        <BrokerEmails submission={submission} canWork={canWork} />
        {policyRecord && <PolicyRecord record={policyRecord} />}
        <History submission={submission} person={person} />
      </div>
      <Documents
        submissionId={submission.id}
        documents={submission.documents}
        openId={openId}
        passage={passage}
        onOpen={setOpenId}
      />
    </div>
  );
}
