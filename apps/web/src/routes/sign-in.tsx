import { useQuery } from '@tanstack/react-query';
import { ROLE_LABEL } from '@tarnfield/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { ArrivingWords } from '@/components/arriving-words';
import { PRIMARY_BUTTON, TEXT_LINK } from '@/components/buttons';
import { RADIO, TextField } from '@/components/form';
import { ARRIVES, delay, Problem, SHEET } from '@/components/frame';
import { PeopleSkeleton } from '@/components/loading';
import { api } from '@/lib/api';
import { peopleQuery, useAction } from '@/lib/queries';

export function SignInPage() {
  const people = useQuery(peopleQuery);
  const [chosen, setChosen] = useState<string>();
  const [password, setPassword] = useState('');
  const email = chosen ?? people.data?.[0]?.email ?? '';
  const signIn = useAction(() => api.post('session', { email, password }));

  return (
    <main className="mx-auto grid min-h-screen max-w-260 gap-6 px-6 py-8 max-lg:content-start lg:grid-cols-[1fr_420px] lg:items-center lg:gap-16">
      <div>
        <h1 className="text-5xl sm:text-7xl sm:tracking-[-0.04em]">
          <ArrivingWords text="Tarnfield submissions" />
        </h1>
        <p className="max-w-[26ch] text-xl leading-snug text-soft">
          Every broker submission, read and checked, ready for an underwriter to decide.
        </p>
        <p>
          Are you a broker?{' '}
          <Link to="/checklist" className={TEXT_LINK}>
            See what to send us
          </Link>
        </p>
      </div>
      <form
        className={`${SHEET} ${ARRIVES}`}
        style={delay(2)}
        onSubmit={(e) => {
          e.preventDefault();
          signIn.mutate();
        }}
      >
        <fieldset className="mb-4">
          <legend className="mb-2">Pick a test account</legend>
          {people.isPending && <PeopleSkeleton />}
          <div className="divide-y divide-rule">
            {people.data?.map(({ email: address, name, role }) => (
              <label key={address} className="flex cursor-pointer items-center gap-3 py-2">
                <input
                  type="radio"
                  name="person"
                  className={RADIO}
                  checked={address === email}
                  onChange={() => setChosen(address)}
                />
                <span className="leading-tight">
                  <strong className="block">{name}</strong>
                  <span className="text-sm text-soft">{ROLE_LABEL[role]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {!people.data && <Problem error={people.error} onRetry={people.refetch} />}
        <TextField
          label="Username"
          type="email"
          autoComplete="username"
          value={email}
          onChange={setChosen}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
        />
        <Problem error={signIn.error} />
        <button className={PRIMARY_BUTTON} disabled={signIn.isPending || !email}>
          Sign in
        </button>
      </form>
    </main>
  );
}
