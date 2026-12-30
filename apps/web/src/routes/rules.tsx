import { useQuery } from '@tanstack/react-query';
import { can, Permission, type Person } from '@tarnfield/shared';
import { useState } from 'react';
import { AccessTable } from '@/components/access-table';
import { SECONDARY_BUTTON } from '@/components/buttons';
import { PageFailure } from '@/components/failure';
import { BULLETS, Page } from '@/components/frame';
import { ReasonsToRefer, WhatWeInsure, WhoDecides } from '@/components/guide';
import { GuideEditor } from '@/components/guide-editor';
import { RulesSkeleton } from '@/components/loading';
import { when } from '@/lib/format';
import { rulesQuery } from '@/lib/queries';

export function RulesPage({ person }: { person: Person }) {
  const { data, error, refetch } = useQuery(rulesQuery);
  const [isEditing, setIsEditing] = useState(false);
  if (!data)
    return error ? <PageFailure error={error} onRetry={() => void refetch()} /> : <RulesSkeleton />;
  const { rules, version, history } = data;
  return (
    <Page
      title="Appetite guide"
      lead={`What Tarnfield wants to insure, what must be referred, and who decides. Version ${version}.`}
    >
      <WhoDecides rules={rules} role={person.role} />
      <ReasonsToRefer rules={rules} />
      <WhatWeInsure rules={rules} />

      <section className="mb-10">
        <h2>Changes to the guide</h2>
        <ul className={BULLETS}>
          {history.map(({ version: number, reason, author, createdAt }) => (
            <li key={number}>
              <strong>Version {number}</strong> {reason}.{' '}
              <span className="text-soft">
                {author}, {when(createdAt)}
              </span>
            </li>
          ))}
        </ul>
        {!can(person.role, Permission.changeRules) && (
          <p className="mt-3 text-soft">Only the Chief Underwriting Officer can change it.</p>
        )}
        {can(person.role, Permission.changeRules) && !isEditing && (
          <button className={`${SECONDARY_BUTTON} mt-4`} onClick={() => setIsEditing(true)}>
            Change the guide
          </button>
        )}
      </section>
      {isEditing && <GuideEditor key={version} view={data} onClose={() => setIsEditing(false)} />}
      <AccessTable role={person.role} />
    </Page>
  );
}
