import { FormEventHandler, useCallback, useState } from 'react';
import { Box, Button, Chip, Icon, Icons, Input, Spinner, Text, color, config } from 'folds';
import { Switch } from '../../../components/labelled-control';
import { SequenceCard } from '../../../components/sequence-card';
import { SequenceCardStyle } from '../styles.css';
import { SettingTile } from '../../../components/setting-tile';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { AsyncStatus, useAsyncCallback } from '../../../hooks/useAsyncCallback';
import { useAlive } from '../../../hooks/useAlive';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';
import {
  usePolicyListActions,
  usePolicyListRules,
  usePolicyListSettings,
} from '../../../hooks/usePolicyLists';
import {
  DEFAULT_RULE_REASON,
  entityProblem,
  PolicyKind,
  PolicyList,
  PolicyRule,
} from '../../../utils/policyLists';
import { errorMessage } from '../../../utils/errorMessage';

const KIND_LABEL: Record<PolicyKind, string> = {
  [PolicyKind.User]: 'Users',
  [PolicyKind.Server]: 'Servers',
  [PolicyKind.Room]: 'Rooms',
};

const KIND_SINGULAR: Record<PolicyKind, string> = {
  [PolicyKind.User]: 'user',
  [PolicyKind.Server]: 'server',
  [PolicyKind.Room]: 'room',
};

const KIND_ORDER = [PolicyKind.User, PolicyKind.Server, PolicyKind.Room];

function ErrorText({ children }: { children: string }) {
  return (
    <Text size="T200" style={{ color: color.Critical.Main }}>
      {children}
    </Text>
  );
}

function RuleChip({ listRoomId, rule }: { listRoomId: string; rule: PolicyRule }) {
  const { removeRule } = usePolicyListActions();
  const [state, remove] = useAsyncCallback(
    useCallback(() => removeRule(listRoomId, rule), [removeRule, listRoomId, rule]),
  );
  const removing = state.status === AsyncStatus.Loading;

  return (
    <Chip
      variant="Secondary"
      radii="Pill"
      title={rule.reason ? `${rule.entity}: ${rule.reason}` : rule.entity}
      after={
        removing ? (
          <Spinner variant="Secondary" size="100" />
        ) : (
          <Icon src={Icons.Cross} size="100" />
        )
      }
      onClick={() => remove()}
      disabled={removing}
      aria-label={`Remove the rule for ${rule.entity}`}
    >
      <Text size="T200" truncate>
        {rule.entity}
      </Text>
    </Chip>
  );
}

function RuleGroups({ list, removable }: { list: PolicyList; removable: boolean }) {
  return (
    <Box direction="Column" gap="200">
      {KIND_ORDER.map((kind) => {
        const rules = list.rules.filter((rule) => rule.kind === kind);
        if (rules.length === 0) {
          return null;
        }
        return (
          <Box key={kind} direction="Column" gap="100">
            <Text size="L400">{KIND_LABEL[kind]}</Text>
            {removable ? (
              <Box wrap="Wrap" gap="200">
                {rules.map((rule) => (
                  <RuleChip key={rule.stateKey} listRoomId={list.roomId} rule={rule} />
                ))}
              </Box>
            ) : (
              <Box direction="Column" gap="100">
                {rules.map((rule) => (
                  <Text key={`${rule.eventType}|${rule.stateKey}`} size="T200">
                    <code>{rule.entity}</code>
                    {rule.reason ? ` — ${rule.reason}` : ''}
                  </Text>
                ))}
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}

function AddRuleForm() {
  const { addRule } = usePolicyListActions();
  const alive = useAlive();
  const [entity, setEntity] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string>();

  const [state, add] = useAsyncCallback(
    useCallback((e: string, r: string) => addRule(e, r), [addRule]),
  );
  const adding = state.status === AsyncStatus.Loading;

  const handleSubmit: FormEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();
    if (adding) {
      return;
    }
    const value = entity.trim();
    const found = entityProblem(value);
    setProblem(found);
    if (found) {
      return;
    }
    add(value, reason).then(() => {
      if (alive()) {
        setEntity('');
        setReason('');
      }
    });
  };

  return (
    <Box as="form" direction="Column" gap="200" onSubmit={handleSubmit}>
      <Box gap="200" wrap="Wrap">
        <Box grow="Yes" direction="Column" style={{ minWidth: 180 }}>
          <Input
            name="policyEntity"
            value={entity}
            onChange={(evt) => setEntity(evt.currentTarget.value)}
            placeholder="@bot:* or example.org"
            aria-label="User, server or room to ban"
            variant="Secondary"
            radii="300"
            readOnly={adding}
          />
        </Box>
        <Box grow="Yes" direction="Column" style={{ minWidth: 140 }}>
          <Input
            name="policyReason"
            value={reason}
            onChange={(evt) => setReason(evt.currentTarget.value)}
            placeholder={`Reason (${DEFAULT_RULE_REASON})`}
            aria-label="Reason"
            variant="Secondary"
            radii="300"
            readOnly={adding}
          />
        </Box>
        <Button
          size="400"
          variant="Secondary"
          fill="Soft"
          outlined
          radii="300"
          type="submit"
          disabled={adding}
          before={adding && <Spinner variant="Secondary" size="200" />}
        >
          <Text size="B400">Ban</Text>
        </Button>
      </Box>
      {problem && <ErrorText>{problem}</ErrorText>}
      {state.status === AsyncStatus.Error && (
        <ErrorText>{`Could not add the rule: ${errorMessage(state.error)}`}</ErrorText>
      )}
    </Box>
  );
}

function PersonalList() {
  const mx = useMatrixClient();
  const { personalRoomId } = usePolicyListSettings();
  const lists = usePolicyListRules();
  const personal = lists.find((list) => list.roomId === personalRoomId);
  const room = personalRoomId ? mx.getRoom(personalRoomId) : null;
  const notJoined = !!personalRoomId && room?.getMyMembership() !== 'join';

  return (
    <SettingTile
      title="My Ban List"
      description="Users, servers and rooms you ban yourself. Use * for any run of characters and ? for one: @bot:* bans every user named bot. The first rule creates a private room named “My Ban List”; stay in it, or the list stops working."
    >
      <Box direction="Column" gap="300">
        <AddRuleForm />
        {notJoined && (
          <ErrorText>
            You are no longer in your ban list room. Adding a rule joins it again, or makes a new
            list if that fails.
          </ErrorText>
        )}
        {personal && personal.rules.length > 0 ? (
          <RuleGroups list={personal} removable />
        ) : (
          <Text size="T200" priority="300">
            You have not banned anyone.
          </Text>
        )}
      </Box>
    </SettingTile>
  );
}

function SubscribedList({ list }: { list: PolicyList }) {
  const mx = useMatrixClient();
  const { unsubscribeList, rejoinList } = usePolicyListActions();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const room = mx.getRoom(list.roomId);
  const joined = room?.getMyMembership() === 'join';
  const name = room?.name ?? list.roomId;

  const [unsubState, unsubscribe] = useAsyncCallback(
    useCallback(
      (leave: boolean) => unsubscribeList(list.roomId, leave),
      [unsubscribeList, list.roomId],
    ),
  );
  const [joinState, join] = useAsyncCallback(
    useCallback(() => rejoinList(list.roomId), [rejoinList, list.roomId]),
  );
  const busy =
    unsubState.status === AsyncStatus.Loading || joinState.status === AsyncStatus.Loading;

  const counts = KIND_ORDER.map((kind) => ({
    kind,
    count: list.rules.filter((rule) => rule.kind === kind).length,
  }))
    .filter(({ count }) => count > 0)
    .map(
      ({ kind, count }) =>
        `${count} ${count === 1 ? KIND_SINGULAR[kind] : KIND_LABEL[kind].toLowerCase()}`,
    )
    .join(', ');

  return (
    <Box direction="Column" gap="200" data-policy-list={list.roomId}>
      <Box alignItems="Center" gap="200" wrap="Wrap">
        <Box grow="Yes" direction="Column" style={{ minWidth: 0 }}>
          <Text size="T300" truncate>
            <b>{name}</b>
          </Text>
          <Text size="T200" priority="300" truncate>
            {joined ? counts || 'No rules' : 'Not joined: its rules are not in effect'}
            {' · '}
            {list.roomId}
          </Text>
        </Box>
        {!joined && (
          <Button
            size="300"
            variant="Primary"
            fill="Soft"
            radii="300"
            disabled={busy}
            onClick={() => join()}
          >
            <Text size="B300">Join</Text>
          </Button>
        )}
        {joined && list.rules.length > 0 && (
          <Button
            size="300"
            variant="Secondary"
            fill="Soft"
            radii="300"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
          >
            <Text size="B300">{open ? 'Hide Rules' : 'View Rules'}</Text>
          </Button>
        )}
        {!confirming && (
          <Button
            size="300"
            variant="Critical"
            fill="None"
            radii="300"
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            <Text size="B300">Unsubscribe</Text>
          </Button>
        )}
      </Box>
      {confirming && (
        <Box alignItems="Center" gap="200" wrap="Wrap">
          <Text size="T200" style={{ flexGrow: 1 }}>
            Stop using this list?
          </Text>
          <Button
            size="300"
            variant="Critical"
            fill="Soft"
            radii="300"
            disabled={busy}
            onClick={() => unsubscribe(true)}
          >
            <Text size="B300">Unsubscribe and Leave</Text>
          </Button>
          <Button
            size="300"
            variant="Secondary"
            fill="Soft"
            radii="300"
            disabled={busy}
            onClick={() => unsubscribe(false)}
          >
            <Text size="B300">Keep Room</Text>
          </Button>
          <Button
            size="300"
            variant="Secondary"
            fill="None"
            radii="300"
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            <Text size="B300">Cancel</Text>
          </Button>
        </Box>
      )}
      {unsubState.status === AsyncStatus.Error && (
        <ErrorText>{`Could not unsubscribe: ${errorMessage(unsubState.error)}`}</ErrorText>
      )}
      {joinState.status === AsyncStatus.Error && (
        <ErrorText>{`Could not join: ${errorMessage(joinState.error)}`}</ErrorText>
      )}
      {open && joined && (
        <Box
          direction="Column"
          style={{
            paddingLeft: config.space.S300,
            borderLeft: `${config.borderWidth.B300} solid ${color.SurfaceVariant.ContainerLine}`,
          }}
        >
          <RuleGroups list={list} removable={false} />
        </Box>
      )}
    </Box>
  );
}

function SubscribeForm() {
  const { subscribeList } = usePolicyListActions();
  const alive = useAlive();
  const [address, setAddress] = useState('');

  const [state, subscribe] = useAsyncCallback(
    useCallback((value: string) => subscribeList(value), [subscribeList]),
  );
  const subscribing = state.status === AsyncStatus.Loading;

  const handleSubmit: FormEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();
    const value = address.trim();
    if (subscribing || !value) {
      return;
    }
    subscribe(value).then(() => {
      if (alive()) {
        setAddress('');
      }
    });
  };

  return (
    <Box as="form" direction="Column" gap="200" onSubmit={handleSubmit}>
      <Box gap="200">
        <Box grow="Yes" direction="Column">
          <Input
            name="policyListAddress"
            value={address}
            onChange={(evt) => setAddress(evt.currentTarget.value)}
            placeholder="#list:example.org or !roomid:example.org"
            aria-label="Room ID or address of a policy list"
            variant="Secondary"
            radii="300"
            readOnly={subscribing}
          />
        </Box>
        <Button
          size="400"
          variant="Secondary"
          fill="Soft"
          outlined
          radii="300"
          type="submit"
          disabled={subscribing}
          before={subscribing && <Spinner variant="Secondary" size="200" />}
        >
          <Text size="B400">Subscribe</Text>
        </Button>
      </Box>
      {state.status === AsyncStatus.Error && (
        <ErrorText>{`Could not subscribe: ${errorMessage(state.error)}`}</ErrorText>
      )}
    </Box>
  );
}

function SubscribedLists() {
  const { personalRoomId } = usePolicyListSettings();
  const lists = usePolicyListRules().filter((list) => list.roomId !== personalRoomId);

  return (
    <SettingTile
      title="Subscribed Lists"
      description="Lists kept by others, such as a community's moderators. Subscribing joins the list's room."
    >
      <Box direction="Column" gap="300">
        <SubscribeForm />
        {lists.length === 0 ? (
          <Text size="T200" priority="300">
            You are not subscribed to any lists.
          </Text>
        ) : (
          lists.map((list) => <SubscribedList key={list.roomId} list={list} />)
        )}
      </Box>
    </SettingTile>
  );
}

export function PolicyLists() {
  const [enabled, setEnabled] = useSetting(settingsAtom, 'policyLists');

  return (
    <Box direction="Column" gap="100">
      <Text size="L400">Policy Lists</Text>
      <SequenceCard
        className={SequenceCardStyle}
        variant="SurfaceVariant"
        direction="Column"
        gap="400"
      >
        <SettingTile
          title="Use Policy Lists"
          description="Hide messages from users and servers banned by the lists below (each one can still be shown), put invites from them or to banned rooms with the spam invites, and don't notify for them. Lists are shared with Element's “New ways to ignore people”."
          after={<Switch variant="Primary" value={enabled} onChange={setEnabled} />}
        />
      </SequenceCard>
      {enabled && (
        <SequenceCard
          className={SequenceCardStyle}
          variant="SurfaceVariant"
          direction="Column"
          gap="400"
        >
          <PersonalList />
          <SubscribedLists />
        </SequenceCard>
      )}
    </Box>
  );
}
