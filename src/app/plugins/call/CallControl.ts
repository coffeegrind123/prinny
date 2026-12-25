import { ClientWidgetApi } from 'matrix-widget-api';
import EventEmitter from 'events';
import { CallControlState } from './CallControlState';
import { CaptureSource, watchCaptureFailures } from './captureFailures';
import { ElementMediaStateDetail, ElementMediaStatePayload, ElementWidgetActions } from './types';

export enum CallControlEvent {
  StateUpdate = 'state_update',
  /** Emitted only for toggles the user made, with the values they chose. */
  UserToggle = 'user_toggle',
  /** Emitted with the sources the platform refused to open. */
  CaptureRefused = 'capture_refused',
}

export class CallControl extends EventEmitter implements CallControlState {
  private state: CallControlState;

  private call: ClientWidgetApi;

  private iframe: HTMLIFrameElement;

  private bodyMutationObserver: MutationObserver;

  private controlMutationObserver: MutationObserver;

  private mediaStatePromiseResolver: undefined | (() => void);

  /** What /holdcall turned off, so /unholdcall can put it back. Set while on hold. */
  private heldState: CallControlState | undefined;

  private get document(): Document | undefined {
    return this.iframe.contentDocument ?? this.iframe.contentWindow?.document;
  }

  private get screenshareButton(): HTMLElement | undefined {
    const screenshareBtn = this.document?.querySelector(
      '[data-testid="incall_screenshare"]',
    ) as HTMLElement | null;

    return screenshareBtn ?? undefined;
  }

  private get leaveButton(): Element | undefined {
    const leaveBtn = this.document?.querySelector('[data-testid="incall_leave"]');

    return leaveBtn ?? undefined;
  }

  private get settingsButton(): HTMLElement | undefined {
    const settingsButtonLeft = this.document?.querySelector(
      '[data-testid="settings-bottom-left"]',
    ) as HTMLButtonElement | undefined;
    const settingsButtonCenter = this.document?.querySelector(
      '[data-testid="settings-bottom-center"]',
    ) as HTMLButtonElement | undefined;

    return settingsButtonLeft ?? settingsButtonCenter ?? undefined;
  }

  private get reactionsButton(): HTMLElement | undefined {
    const reactionsButton = this.leaveButton?.previousElementSibling as HTMLElement | null;

    return reactionsButton ?? undefined;
  }

  private get spotlightButton(): HTMLInputElement | undefined {
    const spotlightButton = this.document?.querySelector(
      'input[value="spotlight"]',
    ) as HTMLInputElement | null;

    return spotlightButton ?? undefined;
  }

  private get gridButton(): HTMLInputElement | undefined {
    const gridButton = this.document?.querySelector(
      'input[value="grid"]',
    ) as HTMLInputElement | null;

    return gridButton ?? undefined;
  }

  constructor(state: CallControlState, call: ClientWidgetApi, iframe: HTMLIFrameElement) {
    super();

    this.state = state;
    this.call = call;
    this.iframe = iframe;

    this.bodyMutationObserver = new MutationObserver(this.onBodyMutation.bind(this));
    this.controlMutationObserver = new MutationObserver(this.onControlMutation.bind(this));
  }

  public getState(): CallControlState {
    return this.state;
  }

  public get microphone(): boolean {
    return this.state.microphone;
  }

  public get video(): boolean {
    return this.state.video;
  }

  public get sound(): boolean {
    return this.state.sound;
  }

  public get screenshare(): boolean {
    return this.state.screenshare;
  }

  public get spotlight(): boolean {
    return this.state.spotlight;
  }

  public async applyState() {
    await this.setMediaState({
      audio_enabled: this.microphone,
      video_enabled: this.video,
    });
    this.setSound(this.sound);
    this.emitStateUpdate();
  }

  public startObserving() {
    if (!this.document) return;

    this.bodyMutationObserver.observe(this.document.body, {
      childList: true,
      subtree: false, // only direct children of body
    });
    this.onBodyMutation();
  }

  /**
   * Call once the widget's own document is loaded, before it joins: the frame
   * starts out on a blank page with a `navigator` of its own.
   */
  public watchCapture() {
    const mediaDevices = this.iframe.contentWindow?.navigator.mediaDevices;
    if (!mediaDevices) return;
    watchCaptureFailures(mediaDevices, (sources, refused) => {
      if (!refused) {
        this.settleMediaState();
        return;
      }
      // The widget still shows these as on after a refused join.
      this.switchSources(sources, false);
      this.emit(CallControlEvent.CaptureRefused, sources);
    });
  }

  /** Turns on what was refused before, once it is allowed. */
  public turnOn(sources: CaptureSource[]) {
    this.switchSources(sources, true);
  }

  private switchSources(sources: CaptureSource[], on: boolean) {
    const microphone = sources.includes('microphone') ? on : this.microphone;
    const video = sources.includes('camera') ? on : this.video;

    // Turning on shows once the widget reports it. Turning off may change
    // nothing for the widget, and then it reports nothing.
    if (!on) {
      this.state = new CallControlState(
        microphone,
        video,
        this.sound,
        this.screenshare,
        this.spotlight,
      );
      this.emitStateUpdate();
      this.settleMediaState();
    }

    this.call.transport
      .send(ElementWidgetActions.DeviceMute, { audio_enabled: microphone, video_enabled: video })
      .catch((e) => {
        console.warn('[call] the widget did not take the new media state:', e);
      });
  }

  private settleMediaState() {
    this.mediaStatePromiseResolver?.();
    this.mediaStatePromiseResolver = undefined;
  }

  private onBodyMutation() {
    if (!this.document) return;

    this.document.body.style.setProperty('background', 'none', 'important');

    const controls = this.leaveButton?.parentElement?.parentElement;
    if (controls) {
      controls.style.setProperty('position', 'absolute');
      controls.style.setProperty('visibility', 'hidden');
    }

    this.observeControls();
  }

  private observeControls() {
    this.controlMutationObserver.disconnect();

    const screenshareBtn = this.screenshareButton;
    if (screenshareBtn) {
      this.controlMutationObserver.observe(screenshareBtn, {
        attributes: true,
        attributeFilter: ['data-kind'],
      });
    }
    const spotlightBtn = this.spotlightButton;
    if (spotlightBtn) {
      this.controlMutationObserver.observe(spotlightBtn, {
        attributes: true,
      });
    }

    this.onControlMutation();
  }

  public applySound() {
    this.setSound(this.sound);
  }

  private async setMediaState(state: ElementMediaStatePayload) {
    this.settleMediaState();
    // Before sending: a refused device can be reported ahead of the reply.
    const settled = new Promise<void>((resolve) => {
      this.mediaStatePromiseResolver = resolve;
    });
    const data = await this.call.transport.send(ElementWidgetActions.DeviceMute, state);
    await settled;
    return data;
  }

  private setSound(sound: boolean): void {
    const callDocument = this.iframe.contentDocument ?? this.iframe.contentWindow?.document;
    if (callDocument) {
      callDocument.querySelectorAll('audio').forEach((el) => {
        el.muted = !sound;
      });
    }
  }

  public onMediaState(evt: CustomEvent<ElementMediaStateDetail>) {
    const { data } = evt.detail;
    if (!data) return;

    const state = new CallControlState(
      data.audio_enabled ?? this.microphone,
      data.video_enabled ?? this.video,
      this.sound,
      this.screenshare,
      this.spotlight,
    );

    this.state = state;
    this.emitStateUpdate();

    if (this.microphone && !this.sound) {
      this.toggleSound();
    }

    this.settleMediaState();
  }

  private onControlMutation() {
    const screenshare: boolean = this.screenshareButton?.getAttribute('data-kind') === 'primary';
    const spotlight: boolean = this.spotlightButton?.checked ?? false;

    this.state = new CallControlState(
      this.microphone,
      this.video,
      this.sound,
      screenshare,
      spotlight,
    );
    this.emitStateUpdate();
  }

  public toggleMicrophone() {
    const payload: ElementMediaStatePayload = {
      audio_enabled: !this.microphone,
      video_enabled: this.video,
    };
    this.emit(CallControlEvent.UserToggle, { microphone: payload.audio_enabled });
    return this.setMediaState(payload);
  }

  public toggleVideo() {
    const payload: ElementMediaStatePayload = {
      audio_enabled: this.microphone,
      video_enabled: !this.video,
    };
    return this.setMediaState(payload);
  }

  public toggleSound() {
    const sound = !this.sound;

    this.setSound(sound);
    this.emit(CallControlEvent.UserToggle, { sound });

    const state = new CallControlState(
      this.microphone,
      this.video,
      sound,
      this.screenshare,
      this.spotlight,
    );
    this.state = state;
    this.emitStateUpdate();

    if (!this.sound && this.microphone) {
      this.toggleMicrophone();
    }
  }

  public get onHold(): boolean {
    return this.heldState !== undefined;
  }

  /**
   * Put the call on hold: stop sending (microphone, camera, screen share) and
   * stop hearing the others.
   *
   * Element's /holdcall is for legacy 1:1 calls, where hold is SDP signalling
   * the other side shows as "on hold". Element Call has no hold, so the others
   * see a muted participant with the camera off. None of this is a user
   * toggle: the saved mute preference stays as it was.
   *
   * Returns false when the call is already on hold.
   */
  public async hold(): Promise<boolean> {
    if (this.heldState) {
      return false;
    }

    this.heldState = this.state;
    if (this.screenshare) {
      this.toggleScreenshare();
    }

    this.setSound(false);
    this.state = new CallControlState(false, false, false, this.screenshare, this.spotlight);
    this.emitStateUpdate();
    await this.setMediaState({ audio_enabled: false, video_enabled: false });
    return true;
  }

  /**
   * Take the call off hold, restoring microphone, camera and sound as they were
   * before it. A screen share is not restarted: that needs the picker again.
   *
   * Returns false when the call is not on hold.
   */
  public async unhold(): Promise<boolean> {
    const held = this.heldState;
    if (!held) {
      return false;
    }

    this.heldState = undefined;
    this.setSound(held.sound);
    this.state = new CallControlState(
      held.microphone,
      held.video,
      held.sound,
      this.screenshare,
      this.spotlight,
    );
    this.emitStateUpdate();
    await this.setMediaState({ audio_enabled: held.microphone, video_enabled: held.video });
    return true;
  }

  public toggleScreenshare() {
    this.screenshareButton?.click();
  }

  public toggleSpotlight() {
    if (this.spotlight) {
      this.gridButton?.click();
      return;
    }
    this.spotlightButton?.click();
  }

  public toggleReactions() {
    this.reactionsButton?.click();
  }

  public toggleSettings() {
    this.settingsButton?.click();
  }

  public dispose() {
    this.bodyMutationObserver.disconnect();
    this.controlMutationObserver.disconnect();
  }

  private emitStateUpdate() {
    this.emit(CallControlEvent.StateUpdate);
  }
}
