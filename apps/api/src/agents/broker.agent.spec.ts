import { describe, expect, it } from 'vitest';
import { emailProblem } from './broker.agent.js';

const gaps = [{ path: 'location:Dayton:yearBuilt', label: 'Year built for Dayton' }];
const email = (body: string) => ({ subject: 'A few details needed', body });

describe('emailProblem', () => {
  it('lets a plain request go', () => {
    expect(emailProblem(email('We still need:\n- Year built for Dayton'), gaps)).toBeNull();
  });
  it.each([
    ['We still need a few things.', 'leaves out'],
    ['- Year built for Dayton\nWe can offer cover once we have it.', 'decision'],
    ['- Year built for Dayton\nExpect about $40,000.', 'price'],
    ['- Year built for Dayton\nSee https://example.com', 'link'],
  ])('holds "%s"', (body, why) => expect(emailProblem(email(body), gaps)).toContain(why));
});
