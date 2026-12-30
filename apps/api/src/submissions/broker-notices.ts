import { Action } from '@tarnfield/shared';

const SIGNED = 'Tarnfield submissions team';
const THANKS = (insuredName: string) => `Hello,\n\nThank you for sending ${insuredName}.`;

/** What the broker is told once a person has decided. */
export const NOTICE: Record<Action, (insuredName: string) => { subject: string; body: string }> = {
  [Action.quote]: (insuredName) => ({
    subject: `${insuredName}: we would like to quote`,
    body: `${THANKS(insuredName)} An underwriter has reviewed the submission and Tarnfield would like to offer terms. The quote will follow from our policy system.\n\n${SIGNED}`,
  }),
  [Action.decline]: (insuredName) => ({
    subject: `${insuredName}: our decision`,
    body: `${THANKS(insuredName)} An underwriter has reviewed the submission and Tarnfield is not able to offer terms this time. If you would like to know the reason, reply to this email and we will tell you.\n\n${SIGNED}`,
  }),
  [Action.refer]: (insuredName) => ({
    subject: `${insuredName}: with a senior colleague`,
    body: `${THANKS(insuredName)} We have what we need, and the submission is now with a more senior colleague for review. We will be in touch once they have decided.\n\n${SIGNED}`,
  }),
};
