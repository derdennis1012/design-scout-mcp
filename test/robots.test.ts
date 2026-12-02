import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAllowed, parseRobots } from '../src/robots.js';

const LANDBOOK = `User-agent: *
User-agent: ClaudeBot
Disallow: /admin/
Disallow: /*?search=*
Disallow: /*?category=*
Allow: /sections/
`;

test('disallowed query parameters are blocked, plain pages allowed', () => {
  const rules = parseRobots(LANDBOOK);
  assert.equal(isAllowed(rules, '/sections/hero'), true);
  assert.equal(isAllowed(rules, '/design/landing-page?category=a'), false);
  assert.equal(isAllowed(rules, '/admin/x'), false);
});

test('a specific user-agent group wins over *', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: design-scout-mcp\nAllow: /\n');
  assert.equal(isAllowed(rules, '/anything'), true);
});

test('longest rule wins and allow wins ties', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /a\nAllow: /a/b\nDisallow: /c\nAllow: /c\n');
  assert.equal(isAllowed(rules, '/a/b/x'), true);
  assert.equal(isAllowed(rules, '/a/x'), false);
  assert.equal(isAllowed(rules, '/c'), true);
});

test('$ anchors the end of a path and no groups means allowed', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /*.pdf$\n');
  assert.equal(isAllowed(rules, '/x.pdf'), false);
  assert.equal(isAllowed(rules, '/x.pdf?y=1'), true);
  assert.equal(isAllowed(parseRobots(''), '/x'), true);
});

test('content signals of the * group are exposed', () => {
  const rules = parseRobots('User-agent: *\nContent-Signal: search=yes,ai-train=no,use=reference\nAllow: /\n');
  assert.deepEqual(rules.contentSignals, { search: 'yes', 'ai-train': 'no', use: 'reference' });
});

test('user-agent matching is exact, not a substring', () => {
  const rules = parseRobots('User-agent: design\nDisallow: /\n\nUser-agent: *\nAllow: /\n');
  assert.equal(isAllowed(rules, '/x'), true);
});

test('empty user-agent lines are ignored', () => {
  const rules = parseRobots('User-agent:\nDisallow: /secret\n\nUser-agent: *\nDisallow: /other\n');
  assert.equal(isAllowed(rules, '/secret'), true);
  assert.equal(isAllowed(rules, '/other'), false);
});

test('percent escapes and missing leading slash are normalized', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /a%2fb\nDisallow: /~user\n');
  assert.equal(isAllowed(rules, '/a%2Fb'), false);
  assert.equal(isAllowed(rules, '/%7Euser/x'), false);
  assert.equal(isAllowed(rules, 'a%2fb'), false);
});

test('a pattern with many wildcards is matched in linear time', () => {
  const rules = parseRobots(`User-agent: *\nDisallow: ${'*a'.repeat(30)}b$\nAllow: /ok\n`);
  const path = '/' + 'a'.repeat(1000);
  const started = performance.now();
  assert.equal(isAllowed(rules, path), true);
  assert.ok(performance.now() - started < 50, 'no catastrophic backtracking');
});

test('wildcard and end anchor still follow RFC 9309', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /*.json$\nDisallow: /private*/x\nDisallow: /a*b*c\n');
  assert.equal(isAllowed(rules, '/data.json'), false);
  assert.equal(isAllowed(rules, '/data.json?x=1'), true);
  assert.equal(isAllowed(rules, '/data.jsonx'), true);
  assert.equal(isAllowed(rules, '/private-area/x'), false);
  assert.equal(isAllowed(rules, '/private-area/y'), true);
  assert.equal(isAllowed(rules, '/a-1-b-2-c-3'), false);
  assert.equal(isAllowed(rules, '/a-1-c-2-b'), true);
});
