import { Box, Icon, Icons, Text, Tooltip, TooltipProvider, color, toRem } from 'folds';
import { MatrixError } from 'matrix-js-sdk';
import { errorMessage } from '../../utils/errorMessage';

/** A failed join in the lobby: a warning icon whose tooltip gives the server's reason. */
export function JoinErrorIcon({ error }: { error: MatrixError }) {
  return (
    <TooltipProvider
      tooltip={
        <Tooltip variant="Critical" style={{ maxWidth: toRem(200) }}>
          <Box direction="Column" gap="100">
            <Text style={{ wordBreak: 'break-word' }} size="T400">
              {errorMessage(error)}
            </Text>
            <Text size="T200">{error.name}</Text>
          </Box>
        </Tooltip>
      }
    >
      {(triggerRef) => (
        <Icon
          ref={triggerRef}
          style={{ color: color.Critical.Main, cursor: 'pointer' }}
          src={Icons.Warning}
          size="400"
          filled
          tabIndex={0}
          aria-label={errorMessage(error)}
        />
      )}
    </TooltipProvider>
  );
}
