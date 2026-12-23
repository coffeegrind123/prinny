import { Avatar, Text, color, config, toRem } from 'folds';
import {
  AvatarBase,
  BubbleLayout,
  CompactLayout,
  MessageBase,
  ModernLayout,
  Username,
  UsernameBold,
} from '../../../components/message';
import { MessageLayout } from '../../../state/settings';

const SAMPLE = [
  { name: 'Jonas', time: '14:05', text: 'Is the acrylic still in the back room?', user: 5 },
  { name: 'Mira', time: '14:06', text: 'Yes, bottom shelf', user: 4 },
];

/** Two sample messages in the picked layout. Decoration: screen readers have the choice itself. */
export function MessageLayoutPreview({ layout }: { layout: MessageLayout }) {
  return (
    <div
      aria-hidden
      style={{
        padding: `${config.space.S200} 0`,
        borderRadius: config.radii.R400,
        backgroundColor: color.Surface.Container,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {SAMPLE.map(({ name, time, text, user }) => {
        const userColor = `var(--mx-uc-${user})`;
        const header = (
          <span style={{ display: 'flex', alignItems: 'baseline', gap: config.space.S200 }}>
            <Username style={{ color: userColor }}>
              <Text as="span" size={layout === MessageLayout.Bubble ? 'T300' : 'T400'}>
                <UsernameBold>{name}</UsernameBold>
              </Text>
            </Username>
            <Text as="span" size="T200" priority="300">
              {time}
            </Text>
          </span>
        );
        const avatar = (
          <AvatarBase>
            <Avatar
              size="300"
              style={{ backgroundColor: userColor, color: color.Surface.Container }}
            >
              <Text as="span" size="H6">
                {name[0]}
              </Text>
            </Avatar>
          </AvatarBase>
        );
        return (
          <MessageBase key={name} space="100" style={{ minHeight: toRem(24) }}>
            {layout === MessageLayout.Compact && (
              <CompactLayout before={header}>
                <Text as="span" size="T400">
                  {text}
                </Text>
              </CompactLayout>
            )}
            {layout === MessageLayout.Bubble && (
              <BubbleLayout before={avatar} header={header}>
                <Text as="span" size="T400">
                  {text}
                </Text>
              </BubbleLayout>
            )}
            {layout === MessageLayout.Modern && (
              <ModernLayout before={avatar}>
                {header}
                <Text as="span" size="T400">
                  {text}
                </Text>
              </ModernLayout>
            )}
          </MessageBase>
        );
      })}
    </div>
  );
}
