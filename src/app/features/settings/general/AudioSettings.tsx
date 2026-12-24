import { useCallback, useEffect, useState } from 'react';
import { Box, Button, Text, color, config } from 'folds';
import { Switch } from '../../../components/labelled-control';
import { SequenceCard } from '../../../components/sequence-card';
import { SequenceCardStyle } from '../styles.css';
import { SettingTile } from '../../../components/setting-tile';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';
import { armCaptureIntent } from '../../../utils/capture';
import { supportsOutputSelection } from '../../../utils/audioOutput';
import { useMicrophonePermission } from '../../../hooks/useMicrophonePermission';
import { useBlockedPermission } from '../../../hooks/useBlockedPermission';

type Device = { deviceId: string; label: string };

type DeviceListProps = {
  devices: Device[];
  selected: string;
  onSelect: (deviceId: string) => void;
};

/**
 * "System default" first, then each device. Chromium also lists a "default"
 * and a "communications" entry that alias a real device; they stay, because
 * that is what the system calls them and choosing one keeps following it.
 *
 * A saved device that is not plugged in is still shown, as unavailable, so
 * the choice is visible and can be changed back; capture and playback fall
 * back to the system default meanwhile.
 */
function DeviceList({ devices, selected, onSelect }: DeviceListProps) {
  const missing = selected !== '' && !devices.some((device) => device.deviceId === selected);

  return (
    <Box direction="Column" gap="100">
      <Button
        size="300"
        radii="300"
        variant={selected === '' ? 'Primary' : 'Secondary'}
        fill={selected === '' ? 'Solid' : 'None'}
        onClick={() => onSelect('')}
      >
        <Text size="B300">System default</Text>
      </Button>
      {devices.map((device) => (
        <Button
          key={device.deviceId}
          size="300"
          radii="300"
          variant={selected === device.deviceId ? 'Primary' : 'Secondary'}
          fill={selected === device.deviceId ? 'Solid' : 'None'}
          onClick={() => onSelect(device.deviceId)}
        >
          <Text size="B300" truncate>
            {device.label || device.deviceId}
          </Text>
        </Button>
      ))}
      {missing && (
        <Button size="300" radii="300" variant="Primary" fill="Soft" disabled>
          <Text size="B300" truncate>
            Saved device (not connected, using the system default)
          </Text>
        </Button>
      )}
    </Box>
  );
}

/**
 * Microphone selection and processing, used by voice messages and calls.
 *
 * Device labels are only exposed by the browser once a capture permission has
 * been granted, so before that the list is a set of anonymous ids that nobody
 * can choose between. Rather than showing that, the list stays hidden behind a
 * button that asks for the microphone once and then populates properly.
 */
export function AudioSettings() {
  const [audioInputId, setAudioInputId] = useSetting(settingsAtom, 'audioInputId');
  const [audioOutputId, setAudioOutputId] = useSetting(settingsAtom, 'audioOutputId');
  const [videoInputId, setVideoInputId] = useSetting(settingsAtom, 'videoInputId');
  const [echoCancellation, setEchoCancellation] = useSetting(settingsAtom, 'echoCancellation');
  const [noiseSuppression, setNoiseSuppression] = useSetting(settingsAtom, 'noiseSuppression');
  const [autoGainControl, setAutoGainControl] = useSetting(settingsAtom, 'autoGainControl');

  const micPermission = useMicrophonePermission();
  const requestMicrophone = micPermission.request;
  const micBlocked = micPermission.state === 'denied' && micPermission.blocked;

  const [inputs, setInputs] = useState<Device[]>([]);
  const [outputs, setOutputs] = useState<Device[]>([]);
  const [cameras, setCameras] = useState<Device[]>([]);
  const [error, setError] = useState<string>();
  const [cameraError, setCameraError] = useState<string>();
  const canPickOutput = supportsOutputSelection();

  const loadDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const all = await navigator.mediaDevices.enumerateDevices();
    const ofKind = (kind: MediaDeviceKind): Device[] =>
      all
        .filter((device) => device.kind === kind)
        .map((device) => ({ deviceId: device.deviceId, label: device.label }));
    setInputs(ofKind('audioinput'));
    setOutputs(ofKind('audiooutput'));
    setCameras(ofKind('videoinput'));
  }, []);

  useEffect(() => {
    loadDevices();
    // A headset plugged in while settings are open appears without a reload.
    const media = navigator.mediaDevices;
    if (!media?.addEventListener) return undefined;
    media.addEventListener('devicechange', loadDevices);
    return () => media.removeEventListener('devicechange', loadDevices);
  }, [loadDevices]);

  // Labels are handed over per permission: the microphone's covers
  // microphones and speakers, the camera's covers cameras.
  const labelled = inputs.some((device) => device.label !== '');
  const outputsLabelled = outputs.some((device) => device.label !== '');
  const camerasLabelled = cameras.some((device) => device.label !== '');

  const revealDevices = useCallback(async () => {
    setError(undefined);
    // Asking opens and releases the microphone, which is what makes the browser
    // hand over device labels.
    const result = await requestMicrophone();
    if (result.state !== 'granted') {
      setError('Microphone access was refused, so device names cannot be shown.');
      return;
    }
    await loadDevices();
  }, [loadDevices, requestMicrophone]);

  const {
    blocked: cameraBlocked,
    checkRefusal: checkCameraRefusal,
    openSettings: openCameraSettings,
  } = useBlockedPermission('camera', () => setCameraError(undefined));

  const revealCameras = useCallback(async () => {
    setCameraError(undefined);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This app build cannot access the camera.');
      return;
    }
    try {
      await armCaptureIntent();
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((track) => track.stop());
      await loadDevices();
    } catch {
      await checkCameraRefusal();
      setCameraError('Camera access was refused, so camera names cannot be shown.');
    }
  }, [loadDevices, checkCameraRefusal]);

  let micActionLabel = 'Allow';
  if (micPermission.state === 'denied') micActionLabel = 'Ask again';
  if (micBlocked) micActionLabel = 'Open settings';

  return (
    <Box direction="Column" gap="100">
      <Text size="L400">Microphone</Text>

      {/*
        The permission gets a row of its own rather than living only behind the
        first recording. A permission you can only reach by starting to do the
        thing it guards is one you cannot fix after saying no by accident, and
        on mobile the platform prompt is offered exactly once.
      */}
      <SequenceCard
        className={SequenceCardStyle}
        variant="SurfaceVariant"
        direction="Column"
        gap="400"
      >
        <SettingTile
          title="Microphone Access"
          description={
            micPermission.state === 'denied' ? (
              <Text as="span" style={{ color: color.Critical.Main }} size="T200">
                {micBlocked
                  ? 'Refused, and Android will not ask again. Allow it in the settings, under Permissions.'
                  : 'Refused. Ask again to raise the prompt once more — if none appears, allow the microphone for Prinny in your system settings.'}
              </Text>
            ) : micPermission.state === 'granted' ? (
              <span>Allowed. Used for voice messages and calls, only while recording.</span>
            ) : (
              <span>Needed for voice messages and calls. Opened only while recording.</span>
            )
          }
          after={
            micPermission.state === 'granted' ? (
              <Text size="T200" priority="300">
                Allowed
              </Text>
            ) : (
              // Still enabled after a refusal, deliberately — see
              // MicPermissionDialog: Android keeps re-prompting until the user
              // has said no twice, and a disabled button made a first accidental
              // no look permanent.
              <Button
                size="300"
                radii="300"
                onClick={() => {
                  if (micBlocked) {
                    micPermission.openSettings();
                    return;
                  }
                  micPermission.request().then(() => loadDevices());
                }}
                disabled={micPermission.requesting}
              >
                <Text size="B300">{micActionLabel}</Text>
              </Button>
            )
          }
        />
        {micPermission.error && !micBlocked && (
          <Text style={{ color: color.Critical.Main }} size="T200">
            {micPermission.error}
          </Text>
        )}
      </SequenceCard>

      <SequenceCard
        className={SequenceCardStyle}
        variant="SurfaceVariant"
        direction="Column"
        gap="400"
      >
        <SettingTile
          title="Input Device"
          description="Used for voice messages and calls. The system default follows whatever you plug in."
        >
          <Box direction="Column" gap="100" style={{ marginTop: config.space.S200 }}>
            {!labelled && (
              <Box direction="Column" gap="100">
                <Text size="T200" priority="300">
                  Device names are hidden until you allow microphone access once.
                </Text>
                <Box>
                  <Button
                    size="300"
                    radii="300"
                    variant="Secondary"
                    fill="Soft"
                    outlined
                    onClick={revealDevices}
                  >
                    <Text size="B300">Show devices</Text>
                  </Button>
                </Box>
              </Box>
            )}

            {labelled && (
              <DeviceList devices={inputs} selected={audioInputId} onSelect={setAudioInputId} />
            )}

            {error && (
              <Text size="T200" style={{ color: color.Critical.Main }}>
                {error}
              </Text>
            )}
          </Box>
        </SettingTile>
      </SequenceCard>

      <SequenceCard
        className={SequenceCardStyle}
        variant="SurfaceVariant"
        direction="Column"
        gap="400"
      >
        <SettingTile
          title="Echo Cancellation"
          after={
            <Switch variant="Primary" value={echoCancellation} onChange={setEchoCancellation} />
          }
        />
        <SettingTile
          title="Noise Suppression"
          description="Turn off when recording anything other than speech — it treats music as noise."
          after={
            <Switch variant="Primary" value={noiseSuppression} onChange={setNoiseSuppression} />
          }
        />
        <SettingTile
          title="Automatic Gain Control"
          after={<Switch variant="Primary" value={autoGainControl} onChange={setAutoGainControl} />}
        />
        <Text size="T200" priority="300">
          A call reads these three when you join it, so a change made during a call applies from the
          next one. Devices switch at once.
        </Text>
      </SequenceCard>

      <Text size="L400">Speaker</Text>
      <SequenceCard
        className={SequenceCardStyle}
        variant="SurfaceVariant"
        direction="Column"
        gap="400"
      >
        <SettingTile
          title="Output Device"
          description={
            canPickOutput
              ? 'Used for calls, notification sounds, voice messages and media.'
              : 'This app build cannot choose a speaker: sound goes to the system output. Change it in your system settings.'
          }
        >
          {canPickOutput && (
            <Box direction="Column" gap="100" style={{ marginTop: config.space.S200 }}>
              {outputsLabelled ? (
                <DeviceList
                  devices={outputs}
                  selected={audioOutputId}
                  onSelect={setAudioOutputId}
                />
              ) : (
                <Box direction="Column" gap="100">
                  <Text size="T200" priority="300">
                    Speaker names are hidden until you allow microphone access once.
                  </Text>
                  <Box>
                    <Button
                      size="300"
                      radii="300"
                      variant="Secondary"
                      fill="Soft"
                      outlined
                      onClick={revealDevices}
                    >
                      <Text size="B300">Show devices</Text>
                    </Button>
                  </Box>
                </Box>
              )}
            </Box>
          )}
        </SettingTile>
      </SequenceCard>

      <Text size="L400">Camera</Text>
      <SequenceCard
        className={SequenceCardStyle}
        variant="SurfaceVariant"
        direction="Column"
        gap="400"
      >
        <SettingTile
          title="Camera"
          description="Used for video in calls. Changing it during a call switches the call's camera."
        >
          <Box direction="Column" gap="100" style={{ marginTop: config.space.S200 }}>
            {camerasLabelled ? (
              <DeviceList devices={cameras} selected={videoInputId} onSelect={setVideoInputId} />
            ) : (
              <Box direction="Column" gap="100">
                <Text size="T200" priority="300">
                  Camera names are hidden until you allow camera access once.
                </Text>
                <Box>
                  <Button
                    size="300"
                    radii="300"
                    variant="Secondary"
                    fill="Soft"
                    outlined
                    onClick={cameraBlocked ? openCameraSettings : revealCameras}
                  >
                    <Text size="B300">{cameraBlocked ? 'Open settings' : 'Show cameras'}</Text>
                  </Button>
                </Box>
              </Box>
            )}
            {cameraError && (
              <Text size="T200" style={{ color: color.Critical.Main }}>
                {cameraError}
              </Text>
            )}
          </Box>
        </SettingTile>
      </SequenceCard>
    </Box>
  );
}
