import { MatrixEvent } from 'matrix-js-sdk';
import { describeRuleChange, PolicyKind } from '../../utils/policyLists';

const KIND_NOUN: Record<PolicyKind, string> = {
  [PolicyKind.User]: 'users',
  [PolicyKind.Room]: 'rooms',
  [PolicyKind.Server]: 'servers',
};

type PolicyRuleChangeTextProps = {
  mEvent: MatrixEvent;
  codeClassName?: string;
};

/** The words after the sender's name for a policy rule event, as Element words them. */
export function PolicyRuleChangeText({ mEvent, codeClassName }: PolicyRuleChangeTextProps) {
  const change = describeRuleChange(mEvent.getType(), mEvent.getContent(), mEvent.getPrevContent());
  if (!change) {
    return null;
  }

  const noun = KIND_NOUN[change.kind];
  const code = (value: string) => <code className={codeClassName}>{value}</code>;
  const forReason = (reason: string) => (reason ? ` for ${reason}` : '');

  switch (change.change) {
    case 'added':
      return (
        <>
          {` created a rule banning ${noun} matching `}
          {code(change.entity)}
          {forReason(change.reason)}
        </>
      );
    case 'updated':
      return (
        <>
          {` updated the rule banning ${noun} matching `}
          {code(change.entity)}
          {forReason(change.reason)}
        </>
      );
    case 'changed':
      return (
        <>
          {` changed a rule that was banning ${noun} matching `}
          {code(change.oldEntity)}
          {' to matching '}
          {code(change.entity)}
          {forReason(change.reason)}
        </>
      );
    case 'removed':
      return (
        <>
          {` removed the rule banning ${noun} matching `}
          {code(change.entity)}
        </>
      );
    default:
      return <>{' updated an invalid ban rule'}</>;
  }
}
