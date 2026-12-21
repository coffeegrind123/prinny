import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../..', import.meta.url));

/** Whether a plain function component takes the `ref` prop React 19 hands it. */
const takesRef = (fn: ts.FunctionLikeDeclaration): boolean => {
  const props = fn.parameters[0]?.name;
  return (
    !!props &&
    ts.isObjectBindingPattern(props) &&
    props.elements.some((el) => (el.propertyName ?? el.name).getText() === 'ref')
  );
};

/**
 * Names of `<FocusTrap>` children, defined in the same source, that drop the ref FocusTrap clones
 * onto them. Without it the trap has no container and never activates, so neither Escape nor an
 * outside click closes the menu, and PopOut's full-window layer swallows every other click.
 */
const childrenDroppingRef = (source: string): string[] => {
  const file = ts.createSourceFile(
    'x.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const refless = new Set<string>();
  const trapped: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name && !takesRef(node)) {
      refless.add(node.name.text);
    }
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) &&
      !takesRef(node.initializer)
    ) {
      refless.add(node.name.getText());
    }
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'FocusTrap') {
      node.children.forEach((child) => {
        if (ts.isJsxElement(child)) trapped.push(child.openingElement.tagName.getText());
        if (ts.isJsxSelfClosingElement(child)) trapped.push(child.tagName.getText());
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);

  return trapped.filter((name) => refless.has(name));
};

describe('FocusTrap children', () => {
  it('tells a component that drops the ref from one that forwards it', () => {
    const use = 'const x = <FocusTrap><M /></FocusTrap>;';
    expect(childrenDroppingRef(`function M({ a }) { return <div />; } ${use}`)).toEqual(['M']);
    expect(childrenDroppingRef(`const M = () => <div />; ${use}`)).toEqual(['M']);
    expect(childrenDroppingRef(`function M({ ref }) { return <div ref={ref} />; } ${use}`)).toEqual(
      [],
    );
    expect(
      childrenDroppingRef(`const M = forwardRef((p, ref) => <div ref={ref} />); ${use}`),
    ).toEqual([]);
  });

  it('all forward the ref', async () => {
    const paths = (await readdir(SRC, { recursive: true })).filter((path) => path.endsWith('.tsx'));
    const offenders = await Promise.all(
      paths.map(async (path) => {
        const source = await readFile(join(SRC, path), 'utf8');
        if (!source.includes('<FocusTrap')) return [];
        return childrenDroppingRef(source).map((name) => `${path}: ${name}`);
      }),
    );

    expect(offenders.flat()).toEqual([]);
  }, 60_000);
});
