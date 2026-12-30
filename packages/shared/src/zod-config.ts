import { z } from 'zod';

// The site's security policy blocks code built from text, so zod must not try it.
z.config({ jitless: true });
