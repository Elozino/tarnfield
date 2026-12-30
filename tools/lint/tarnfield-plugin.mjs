// Project lint rule, loaded by oxlint through `jsPlugins` in .oxlintrc.json.

const EQUALITY = new Set(['===', '!==', '==', '!=']);
const Node = { Literal: 'Literal', UnaryExpression: 'UnaryExpression' };
const TYPEOF = 'typeof';

/** Comparing with `''` is an emptiness check, not a domain value, so it stays allowed. */
const isName = (node) =>
  node?.type === Node.Literal && typeof node.value === 'string' && node.value.length > 0;
const isTypeof = (node) => node?.type === Node.UnaryExpression && node.operator === TYPEOF;

/** @type {import('oxlint/plugins-dev').Rule} */
const noStringLiteralComparison = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Compare with a named constant, so a misspelt value is a type error.' },
    messages: {
      literal: 'Compare with an enum member (e.g. `Role.manager`) instead of a string literal.',
    },
    schema: [],
  },
  create(context) {
    const report = (node) => context.report({ node, messageId: 'literal' });
    return {
      BinaryExpression(node) {
        if (!EQUALITY.has(node.operator) || isTypeof(node.left) || isTypeof(node.right)) return;
        if (isName(node.left)) report(node.left);
        else if (isName(node.right)) report(node.right);
      },
      SwitchCase(node) {
        if (isName(node.test) && !isTypeof(node.parent.discriminant)) report(node.test);
      },
    };
  },
};

export default {
  meta: { name: 'tarnfield' },
  rules: { 'no-string-literal-comparison': noStringLiteralComparison },
};
