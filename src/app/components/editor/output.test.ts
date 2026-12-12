import { describe, expect, it } from 'vitest';
import { Descendant } from 'slate';
import { toPlainText } from './output';
import { BlockType } from './types';

const mention = (id: string, name: string) => ({
  type: BlockType.Mention,
  id,
  name,
  highlight: true,
  children: [{ text: '' }],
});

const para = (...children: unknown[]): Descendant[] =>
  [{ type: BlockType.Paragraph, children }] as Descendant[];

describe('toPlainText mentions', () => {
  it('writes the @room pill as @room, not as the room id', () => {
    // Clients without intentional mentions, and the legacy `.m.rule.roomnotif`, read the body.
    const body = toPlainText(
      para({ text: 'hey ' }, mention('#lobby:x.org', '@room'), { text: '' }),
      false,
    );
    expect(body).toBe('hey @room\n');
  });

  it('writes a user pill as the user id', () => {
    const body = toPlainText(
      para({ text: 'hi ' }, mention('@a:x.org', 'Alice'), { text: '' }),
      false,
    );
    expect(body).toBe('hi @a:x.org\n');
  });
});
