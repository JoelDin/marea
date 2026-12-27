// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { messagesFor } from './messages.ts';

/** Reads the code itself: a text that is missing, left over or written outside the message files fails here. */
const SRC = join(import.meta.dirname, '..');
const ROOT = join(SRC, '../../..');
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const path = join(dir, f.name);
    if (f.isDirectory()) return f.name === 'node_modules' || f.name === 'dist' ? [] : walk(path);
    return /(?<!\.d|\.test|\.typetest)\.tsx?$/.test(f.name) ? [path] : [];
  });
const parse = (path: string) =>
  ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);

// The gallery is for development and `testing.ts` helps tests.
const screens = walk(SRC)
  .filter((p) => !/messages[\w.-]*\.ts$|Gallery\.tsx$|testing\.ts$/.test(p))
  .map(parse);
// The engine names texts too: reasons, factors, safety lines.
const engine = walk(join(ROOT, 'packages'))
  .filter((p) => !/testing|fixtures/.test(p))
  .map(parse);
const config = walk(join(ROOT, 'packages')).length
  ? readdirSync(join(ROOT, 'packages'), { recursive: true, encoding: 'utf8' })
      .filter((p) => p.endsWith('.json') && !/node_modules|package\.json|tsconfig/.test(p))
      .map((p) => readFileSync(join(ROOT, 'packages', p), 'utf8'))
  : [];

const visit = (node: ts.Node, see: (n: ts.Node) => void): void => {
  see(node);
  ts.forEachChild(node, (c) => visit(c, see));
};
const at = (n: ts.Node) => {
  const file = n.getSourceFile();
  return `${relative(SRC, file.fileName)}:${file.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
};
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `app.layer.${id}` stands for every text that fits. */
const pattern = (n: ts.TemplateExpression) =>
  escape(n.head.text) + n.templateSpans.map((s) => `[\\w.-]+${escape(s.literal.text)}`).join('');

const texts = messagesFor('es');
const keys = Object.keys(texts);
const PLURAL = /\.(one|other)$/;
const NAMESPACE = new RegExp(`^(${[...new Set(keys.map((k) => k.split('.')[0]!))].join('|')})\\.`);

describe('texts', () => {
  it('exist for every key that the code asks for', () => {
    const missing: string[] = [];
    /** The key, or both sides of a condition. */
    const check = (arg: ts.Expression, plural: boolean): void => {
      if (ts.isConditionalExpression(arg)) {
        check(arg.whenTrue, plural);
        check(arg.whenFalse, plural);
      } else if (ts.isStringLiteralLike(arg)) {
        if (!Object.hasOwn(texts, plural ? `${arg.text}.other` : arg.text))
          missing.push(`${at(arg)} ${arg.text}`);
      } else if (ts.isTemplateExpression(arg)) {
        const fits = new RegExp(`^${pattern(arg)}$`);
        if (!keys.some((k) => fits.test(k))) missing.push(`${at(arg)} ${arg.getText()}`);
      }
    };
    for (const file of screens)
      visit(file, (n) => {
        // A text sent as data: { key: 'offline.age' }.
        if (
          ts.isPropertyAssignment(n) &&
          n.name.getText() === 'key' &&
          NAMESPACE.test(n.initializer.getText().slice(1))
        )
          check(n.initializer, false);
        if (!ts.isCallExpression(n) || !n.arguments[0]) return;
        const name = ts.isPropertyAccessExpression(n.expression)
          ? n.expression.name.text
          : n.expression.getText();
        if (name === 't' || name === 'plural') check(n.arguments[0], name === 'plural');
      });
    expect(missing).toEqual([]);
  });

  it('are all used somewhere', () => {
    const exact = new Set<string>();
    const patterns = new Set<string>();
    for (const file of [...screens, ...engine])
      visit(file, (n) => {
        if (ts.isStringLiteralLike(n)) exact.add(n.text);
        // Without a fixed beginning it would excuse everything.
        else if (ts.isTemplateExpression(n) && /^[a-z]+\./.test(n.head.text)) patterns.add(pattern(n));
      });
    for (const text of config) for (const [, s] of text.matchAll(/"([a-z]+\.[\w.-]+)"/g)) exact.add(s!);
    const fits = [...patterns].map((p) => new RegExp(`^${p}$`));
    const used = (k: string) => exact.has(k) || fits.some((f) => f.test(k));
    expect(keys.filter((k) => !used(k) && !(PLURAL.test(k) && used(k.replace(PLURAL, ''))))).toEqual([]);
  });

  it('are never written in the screens', () => {
    const SPOKEN =
      /^(aria-(label|description|valuetext|roledescription)|label|title|alt|placeholder|detail|help|error|unit|spoken|confirmLabel|cancelLabel|newTab|headline|cause|after|when|place|line|message)$/;
    // Names and units are the same in every language.
    const NAMES = /\b(Marea|SIL OFL 1\.1|cm|kg|OpenStreetMap|PNOA|IGN)\b/g;
    const words = (s: string) => /\p{L}{2,}/u.test(s.replace(/&\w+;/g, '').replace(NAMES, ''));
    const found: string[] = [];
    const look = (n: ts.Node): void => {
      if (ts.isStringLiteralLike(n)) {
        if (words(n.text)) found.push(`${at(n)} ${n.text}`);
      } else if (ts.isTemplateExpression(n)) {
        if (words([n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(' ')))
          found.push(`${at(n)} ${n.getText()}`);
      } else if (ts.isConditionalExpression(n)) {
        look(n.whenTrue);
        look(n.whenFalse);
      } else if (ts.isBinaryExpression(n)) {
        if (n.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) look(n.left);
        look(n.right);
      } else if (ts.isParenthesizedExpression(n)) look(n.expression);
    };
    for (const file of screens.filter((f) => f.fileName.endsWith('.tsx')))
      visit(file, (n) => {
        if (ts.isJsxText(n) && words(n.text)) found.push(`${at(n)} ${n.text.trim()}`);
        else if (ts.isJsxExpression(n) && n.expression && !ts.isJsxAttribute(n.parent)) look(n.expression);
        else if (ts.isJsxAttribute(n) && SPOKEN.test(n.name.getText()) && n.initializer)
          look(
            ts.isJsxExpression(n.initializer) ? (n.initializer.expression ?? n.initializer) : n.initializer,
          );
        else if (ts.isPropertyAssignment(n) && SPOKEN.test(n.name.getText())) look(n.initializer);
      });
    expect(found.filter((f) => !NAMESPACE.test(f.slice(f.indexOf(' ') + 1)))).toEqual([]);
  });
});
