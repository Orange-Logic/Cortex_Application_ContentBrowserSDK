import { CSSResultGroup, html, nothing, TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { styleMap } from 'lit/directives/style-map.js';
import { when } from 'lit/directives/when.js';
import _uniqBy from 'lodash-es/uniqBy';

import CortexElement from '@/base/element';
import {
  CxContentBrowserAssetTrackingParametersChangeEvent, CxRequestCloseEvent, CxSelectEvent,
} from '@/events';
import { GetAvailableExtensionsResponse } from '@/api/asset/asset.types';
import componentStyles from '@/styles/component.styles';
import { Asset, AssetVersion, AvailableProxy, MediaType } from '@/types/asset';
import { watch } from '@/utils/watch';
import CxAlert from '@orangelogic/design-system/components/alert';
import CxAssetLinkFormat from '@orangelogic/design-system/components/asset-link-format';
import CxCropper from '@orangelogic/design-system/components/cropper';
import CxDialog from '@orangelogic/design-system/components/dialog';
import CxDrawer from '@orangelogic/design-system/components/drawer';
import CxIcon from '@orangelogic/design-system/components/icon';
import CxIconButton from '@orangelogic/design-system/components/icon-button';
import CxLineClamp from '@orangelogic/design-system/components/line-clamp';
import CxSpace from '@orangelogic/design-system/components/space';
import CxSpinner from '@orangelogic/design-system/components/spinner';
import CxTooltip from '@orangelogic/design-system/components/tooltip';
import CxTypography from '@orangelogic/design-system/components/typography';
import { customElement, LocalizeController, safeString } from '@orangelogic/design-system/utils';

import CxContentBrowserAssetPreview from '../content-browser-asset-preview/content-browser-asset-preview';
import CxContentBrowserAssetProxySelector, {
  CUSTOM_FORMAT_VALUE, USE_REPRESENTATIVE_VALUE,
} from '../content-browser-asset-proxy-selector/content-browser-asset-proxy-selector';
import CxContentBrowserAssetVersionHistory from '../content-browser-asset-version-history/content-browser-asset-version-history';
import styles from './content-browser-format-dialog.styles';

import {
  type AssetLinkFormatPart, type CropMode, type FocusMode,
  type Parameter, type Transformation, type CtaTextTransform, type AutoSelectFormat,
  autoSelectFormatConverter, ContentBrowserFormatDialogVariant, isAutoSelectFormatActive,
} from '@/types/content-browser';
import type CxMenuItem from '@orangelogic/design-system/components/menu-item';
const DEFAULT_TRACKING_PARAMETERS: Parameter[] = [{
  key: 'UTM_source',
  value: '',
}, {
  key: 'UTM_campaign',
  value: '',
}, {
  key: 'UTM_description',
  value: '',
}];

/**
 * Same as cx-asset-link-format's default cropModes, minus the "Azure AI" auto-cropping option —
 * that suggestion mode is not supported in the content-builder context. Used when Cortex sends no
 * crop modes.
 */
const CROP_MODES: CropMode[] = [
  { label: 'Free', value: 'free' },
  { label: 'Widescreen (16:9)', value: '16:9' },
  { label: 'Phone (9:16)', value: '9:16' },
  { label: 'Presentation (4:3)', value: '4:3' },
  { label: 'Square (1:1)', value: '1:1' },
  { label: 'Landscape (3:2)', value: '3:2' },
  { label: 'Portrait (2:3)', value: '2:3' },
];

/**
 * Same as cx-asset-link-format's default focusModes, minus the "Optical", "Google AI", and
 * "Smart Swatch" auto-focus suggestion modes — those are not supported in the content-builder
 * context. Used when Cortex sends no focus modes.
 */
const FOCUS_MODES: FocusMode[] = [
  { label: 'Manual focus', value: 'manual' },
  { label: 'Center focus', value: 'center' },
];

@customElement('cx-content-browser-format-dialog')
export default class CxContentBrowserFormatDialog extends CortexElement {
  static readonly styles: CSSResultGroup = [componentStyles, styles];

  static readonly dependencies = {
    'cx-alert': CxAlert,
    'cx-asset-link-format': CxAssetLinkFormat,
    'cx-cropper': CxCropper,
    'cx-content-browser-asset-preview': CxContentBrowserAssetPreview,
    'cx-content-browser-asset-proxy-selector': CxContentBrowserAssetProxySelector,
    'cx-content-browser-asset-version-history': CxContentBrowserAssetVersionHistory,
    'cx-dialog': CxDialog,
    'cx-drawer': CxDrawer,
    'cx-icon': CxIcon,
    'cx-icon-button': CxIconButton,
    'cx-line-clamp': CxLineClamp,
    'cx-space': CxSpace,
    'cx-spinner': CxSpinner,
    'cx-tooltip': CxTooltip,
    'cx-typography': CxTypography,
  };

  private readonly localize = new LocalizeController(this);

  @query('cx-asset-link-format') assetLinkFormat!: CxAssetLinkFormat;

  @property({ reflect: false, type: Object })
  boundary: HTMLElement = document.body;

  @property({ attribute: false, reflect: false, type: Object })
  availableExtensions: GetAvailableExtensionsResponse | null = null;

  @property({
    attribute: 'supported-extensions',
    converter: {
      fromAttribute: (value: string) => value.split(' '),
      toAttribute: (value: string[] | undefined) => (value ?? []).join(' '),
    },
    reflect: true,
    type: Array,
  })
  supportedExtensions: string[] = [];

  @property({
    attribute: 'supported-representative-subtypes',
    converter: {
      fromAttribute: (value: string) => value.split(' '),
      toAttribute: (value: string[] | undefined) => (value ?? []).join(' '),
    },
    reflect: true,
    type: Array,
  })
  supportedRepresentativeSubtypes: string[] = [];

  @property({ attribute: 'auto-extension', reflect: false, type: String })
  autoExtension: string = '';

  @property({ attribute: 'cta-text', reflect: false, type: String })
  ctaText: string = '';

  @property({ attribute: 'cta-text-transform', reflect: false, type: String })
  ctaTextTransform: CtaTextTransform = 'capitalize';

  @property({ attribute: 'can-custom-format', reflect: false, type: Boolean })
  canCustomFormat: boolean = false;

  @property({ attribute: 'can-favorite', reflect: false, type: Boolean })
  canFavorite: boolean = false;

  @property({ attribute: 'can-pin-asset', reflect: false, type: Boolean })
  canPinAsset: boolean = false;

  @property({ attribute: 'can-track', reflect: false, type: Boolean })
  canTrack: boolean = false;

  @property({ attribute: 'can-use-proxies', reflect: false, type: Boolean })
  canUseProxies: boolean = false;

  /**
   * Confirm as soon as the user chooses a proxy/representative format, or finishes a custom
   * format. This only applies when the format selector is available.
   */
  @property({ attribute: 'confirm-on-format-select', reflect: false, type: Boolean })
  confirmOnFormatSelect: boolean = false;

  /**
   * Skip the format picker and insert directly — see `resolveAutoSelection` for what each value
   * does. Off by default: this changes what a click does, so a host opts in rather than
   * inheriting it.
   */
  @property({ attribute: 'auto-select-format', converter: autoSelectFormatConverter, reflect: false })
  autoSelectFormat: AutoSelectFormat = false;

  /**
   * Pick-only mode. Suppresses the custom-format editor entirely: cx-asset-link-format issues its
   * own transformasset request as soon as it is in the DOM, so hiding it with CSS is not enough.
   */
  @property({ attribute: 'simple-pick', reflect: false, type: Boolean })
  simplePick: boolean = false;

  @property({ attribute: 'can-view-versions', reflect: false, type: Boolean })
  canViewVersions: boolean = false;

  @property({ reflect: true, type: String })
  variant: ContentBrowserFormatDialogVariant = ContentBrowserFormatDialogVariant.Dialog;

  @property({ attribute: 'loading-favorites', reflect: true, type: Boolean })
  loadingFavorites: boolean = false;

  @property({ attribute: 'loading-pin-asset', reflect: true, type: Boolean })
  loadingPinAsset: boolean = false;

  @property({ attribute: 'loading-proxies', reflect: true, type: Boolean })
  loadingProxies: boolean = false;

  @property({ attribute: 'disabled-confirm', reflect: true, type: Boolean })
  disabledConfirm: boolean = false;

  @property({ attribute: 'token', type: String })
  token: string = '';

  @property({ attribute: 'base-url', type: String })
  baseUrl: string = '';

  /** Crop modes of the custom format panel (Cortex `AssetLinkFormatCropModes`). Empty → `CROP_MODES`. */
  @property({ attribute: false })
  cropModes: CropMode[] | undefined = undefined;

  /** Focus modes of the custom format panel (Cortex `AssetLinkFormatFocusModes`). Empty → `FOCUS_MODES`. */
  @property({ attribute: false })
  focusModes: FocusMode[] | undefined = undefined;

  /**
   * Panels of the custom format panel, in order (Cortex `AssetLinkFormatParts`). Empty → the
   * design system's default panels: the binding sends `undefined`, which cx-asset-link-format reads
   * as its defaults (an empty list there would show no panel).
   */
  @property({ attribute: false })
  parts: AssetLinkFormatPart[] | undefined = undefined;

  @state()
  asset: Asset & { previewUrl: string } | undefined = undefined;

  @state()
  private isOpen: boolean = false;

  @state()
  isFavorite: boolean = false;

  @state()
  isAssetPinned: boolean = false;

  @state()
  proxies: AvailableProxy[] = [];

  @state()
  proxiesFailed: boolean = false;

  @state()
  showVersionHistory: boolean = false;

  @state()
  showCustomFormat: boolean = false;

  @state()
  loadingVersionHistory: boolean = false;

  @state()
  versions: AssetVersion[] = [];

  @state()
  filteredProxies: AvailableProxy[] = [];

  @state()
  selectedProxy: string = '';

  /**
   * The proxy id that was active right before switching into Custom Format mode.
   * `selectedProxy` gets overwritten to `CUSTOM_FORMAT_VALUE` while the custom format panel is
   * open, so this is what the embedded `cx-asset-link-format` panel's `selected-proxy` attribute
   * is bound to — otherwise it always resolves to `undefined` and the panel silently defaults
   * to `proxies[0]` instead of the proxy the user had actually selected (e.g. TRX).
   */
  @state()
  private lastProxyBeforeCustomFormat: string = '';

  @state()
  confirmedTransformations: Transformation[] = [];

  @state()
  confirmedFormat: { width?: number | null; height?: number | null; extension?: string | null } | undefined = undefined;

  @state()
  loadingConfirm = false;

  /** Set when the last confirm failed. An empty string shows the generic error text. */
  @state()
  confirmError: string | undefined = undefined;

  @state()
  enabledTracking: boolean = false;

  @state()
  trackingParameters: Parameter[] = DEFAULT_TRACKING_PARAMETERS;

  private get shouldAppendAutoExtension(): boolean {
    return !!this.autoExtension && this.supportedExtensions.includes(this.autoExtension);
  }

  private get canUseATS(): boolean {
    // A custom format transforms one of the listed formats (see handleProxyConfirm), so it needs one (L-42BIA4).
    if (!this.asset || this.filteredProxies.length === 0) {
      return false;
    }

    const extensionList = (this.availableExtensions && this.asset.docType
      ? _uniqBy([
        ...this.availableExtensions[this.asset.docType],
        { displayName: this.localize.term('automatic'), value: this.autoExtension },
      ], 'value')
      : [{ displayName: this.localize.term('automatic'), value: this.autoExtension }])
      .filter((item) => this.shouldAppendAutoExtension || item.value !== this.autoExtension);

    return this.canCustomFormat && extensionList.some((item) => item.value === this.asset!.extension);
  }

  /**
   * One rule for the Insert button and handleProxyConfirm, so an enabled Insert always confirms (L-42BIA4).
   */
  private get canConfirm(): boolean {
    if (!this.asset) {
      return false;
    }

    if (!this.canUseProxies || this.selectedProxy === CUSTOM_FORMAT_VALUE || this.selectedProxy === USE_REPRESENTATIVE_VALUE) {
      return true;
    }

    return this.filteredProxies.some((proxy) => proxy.id === this.selectedProxy);
  }

  private filterProxies(proxies: AvailableProxy[]): AvailableProxy[] {
    return proxies.filter((item) => {
      const assetExtension = this.asset?.extension?.replace(/^\./, '') ?? '';

      // A proxy with no extension of its own serves the asset's original file, so it is only offered when that
      // file's own extension is one we support. An asset with no file at all (digitized = 0 — e.g. a text
      // fragment) has no extension to test, and the question is unanswerable rather than answered "no": keep
      // the proxy, as the SDK did before 2.3.0, instead of leaving the dialog with nothing to select.
      if (!item.extension && this.asset && assetExtension) {
        return this.supportedExtensions.includes(assetExtension);
      }

      return true;
    });
  }

  @watch('proxies', { waitUntilFirstUpdate: true })
  @watch('supportedExtensions')
  handleSupportedExtensionsChange() {
    this.filteredProxies = this.filterProxies(this.proxies);
    this.selectedProxy = this.filteredProxies[0]?.id ?? '';
  }

  /**
   * What `autoSelectFormat` resolves to for this asset: the proxy to insert with, or `undefined`
   * when the dialog should open as usual.
   *
   * `{ proxy: undefined }` is deliberate rather than a miss — with the picker switched off there is
   * no format to name and the original file is the only outcome, which is `handleProxyConfirm`'s
   * no-proxy branch. With the picker on a proxy must actually resolve: confirming none emits
   * nothing and would turn the click into a silent no-op, so both an empty proxy list and a format
   * name that matches nothing fall back to the dialog.
   */
  private resolveAutoSelection(): { proxy?: AvailableProxy } | undefined {
    const requested = this.autoSelectFormat;

    if (!isAutoSelectFormatActive(requested)) {
      return undefined;
    }

    if (!this.canUseProxies) {
      return { proxy: undefined };
    }

    if (requested === true) {
      const [first] = this.filteredProxies;

      return first ? { proxy: first } : undefined;
    }

    const wanted = String(requested).trim().toLowerCase();

    // proxyName is the stable identifier and what the selection payload reports back as
    // proxyPreference; proxyLabel is accepted too because it is what the picker shows.
    const match = this.filteredProxies.find((proxy) => {
      return proxy.proxyName?.toLowerCase() === wanted || proxy.proxyLabel?.toLowerCase() === wanted;
    });

    return match ? { proxy: match } : undefined;
  }

  open({
    asset,
    isFavorite,
    isAssetPinned = false,
    proxies,
    proxiesFailed = false,
  }: {
    asset: Asset & { previewUrl: string };
    isFavorite: boolean;
    isAssetPinned?: boolean;
    proxies: AvailableProxy[];
    proxiesFailed?: boolean;
  }) {
    this.asset = asset;
    this.confirmError = undefined;
    this.isFavorite = isFavorite;
    this.isAssetPinned = isAssetPinned;
    this.proxies = proxies;
    this.proxiesFailed = proxiesFailed;

    // The watcher that derives these runs on the next update, and the decision below needs them now.
    this.filteredProxies = this.filterProxies(this.proxies);
    this.selectedProxy = this.filteredProxies[0]?.id ?? '';

    const autoSelection = this.disabledConfirm ? undefined : this.resolveAutoSelection();

    if (autoSelection) {
      if (autoSelection.proxy) {
        this.selectedProxy = autoSelection.proxy.id;
      }

      // Without the dialog there is no confirm button to disable, so a second click would otherwise
      // hand the same asset over twice while the first insert is still in flight.
      if (!this.loadingConfirm) {
        this.handleProxyConfirm();
      }

      return;
    }

    // Only the shortcut above may inherit loadingConfirm, as its guard. A dialog that actually
    // opens starts clean: an insert still in flight for a previous asset would otherwise show this
    // one's confirm button already spinning, and settle against this dialog instead of its own.
    this.loadingConfirm = false;
    this.isOpen = true;
  }

  hide() {
    this.handleClose();
  }

  /**
   * Show a dialog that `open()` skipped through the auto-confirm shortcut. The asset, proxies and
   * resolved selection are still in place, so this lands the user on exactly the dialog the
   * shortcut spared them, with its confirm button live again to retry.
   */
  revealAfterAutoConfirm() {
    if (!this.asset) {
      // Nothing left to show. Close cleanly rather than latching loadingConfirm on a blank dialog.
      this.handleClose();

      return;
    }

    // The proxies watcher has run since `open()` and reset `selectedProxy` to the first filtered
    // proxy, so restore the format the host asked for. Without this a retry inserts a different
    // format than the one the shortcut attempted.
    const autoSelection = this.resolveAutoSelection();

    if (autoSelection?.proxy) {
      this.selectedProxy = autoSelection.proxy.id;
    }

    this.loadingConfirm = false;
    this.isOpen = true;
  }

  /** Whether the dialog is actually on screen — false when `open()` took the auto-confirm path. */
  get isDialogOpen(): boolean {
    return this.isOpen;
  }

  setVersionHistory(versions: AssetVersion[]) {
    this.versions = versions;
    this.loadingVersionHistory = false;
  }

  setIsFavorite(isFavorite: boolean) {
    this.isFavorite = isFavorite;
    this.loadingFavorites = false;
  }

  setIsAssetPinned(isAssetPinned: boolean) {
    this.isAssetPinned = isAssetPinned;
    this.loadingPinAsset = false;
  }

  setLoadingConfirm(loadingConfirm: boolean) {
    this.loadingConfirm = loadingConfirm;
  }

  /**
   * Show why the last confirm failed, and make the confirm button usable again for a retry.
   * Without a message, the dialog shows a generic error text.
   */
  showConfirmError(message?: string) {
    this.loadingConfirm = false;
    this.confirmError = message?.trim() ?? '';
  }

  mapFormatConfirmPayload(asset: Asset, selectedProxy?: AvailableProxy) {
    return {
      asset,
      extension: this.confirmedFormat?.extension ?? '',
      parameters: this.enabledTracking ? this.trackingParameters : undefined,
      proxyPreference: selectedProxy?.proxyName ?? '',
      sourceProxyMetadata: {
        cdnName: selectedProxy?.cdnName ?? null,
        extension: selectedProxy?.proxyName === 'TRX' ? asset.extension : selectedProxy?.extension ?? null,
        height: selectedProxy?.proxyName === 'TRX' ? Number.parseInt(asset.height ?? '0', 10) : selectedProxy?.formatHeight ?? null,
        isCustomFormat: null,
        permanentLink: selectedProxy?.permanentLink ?? null,
        proxyLabel: selectedProxy?.proxyLabel ?? null,
        proxyName: selectedProxy?.proxyName ?? null,
        width: selectedProxy?.proxyName === 'TRX' ? Number.parseInt(asset.width ?? '0', 10) : selectedProxy?.formatWidth ?? null,
      },
      transformations: this.confirmedTransformations,
      transformedAssetMetadata: {
        extension: this.confirmedFormat?.extension ?? null,
        height: this.confirmedFormat?.height ?? null,
        isCustomFormat: true,
        permanentLink: null,
        width: this.confirmedFormat?.width ?? null,
      },
    };
  }

  mapProxyConfirmPayload(asset: Asset, selectedProxy?: AvailableProxy) {
    return {
      asset,
      extension: selectedProxy?.extension ?? asset.extension,
      parameters: this.enabledTracking ? this.trackingParameters : undefined,
      permanentLink: selectedProxy?.permanentLink ?? undefined,
      proxyPreference: selectedProxy?.proxyName ?? '',
      selectedProxyMetadata: {
        cdnName: selectedProxy?.cdnName ?? null,
        extension: selectedProxy?.proxyName === 'TRX' ? asset.extension : selectedProxy?.extension ?? null,
        height: selectedProxy?.proxyName === 'TRX' ? Number.parseInt(asset.height ?? '0', 10) : selectedProxy?.formatHeight ?? null,
        isCustomFormat: false,
        permanentLink: selectedProxy?.permanentLink ?? null,
        proxyLabel: selectedProxy?.proxyLabel ?? null,
        proxyName: selectedProxy?.proxyName ?? null,
        width: selectedProxy?.proxyName === 'TRX' ? Number.parseInt(asset.width ?? '0', 10) : selectedProxy?.formatWidth ?? null,
      },
      useRepresentative: this.selectedProxy === USE_REPRESENTATIVE_VALUE,
    };
  }

  private handleCancelCustomFormat() {
    this.assetLinkFormat.setActiveSetting('');
    this.showCustomFormat = false;

    /**
     * If no transformations have been confirmed, restore whichever proxy was active before
     * entering Custom Format mode instead of leaving selectedProxy on CUSTOM_FORMAT_VALUE.
     */
    this.selectedProxy = (!this.confirmedFormat && this.confirmedTransformations.length === 0)
      ? this.lastProxyBeforeCustomFormat
      : this.selectedProxy;
  }

  private handleDoneCustomFormat() {
    this.confirmedTransformations = this.assetLinkFormat.transformations;
    this.confirmedFormat = this.assetLinkFormat.selectedFormat;
    this.assetLinkFormat.setActiveSetting('');

    /**
     * Pick up whatever proxy the user applied inside the panel's own Format selector, so the
     * confirm payload's source proxy reflects that choice instead of staying on whichever proxy
     * was active before Custom Format mode was entered.
     */
    if (this.assetLinkFormat.selectedProxy) {
      this.lastProxyBeforeCustomFormat = this.assetLinkFormat.selectedProxy;
    }

    this.showCustomFormat = false;

    if (this.confirmOnFormatSelect) {
      this.handleProxyConfirm();
    }
  }

  private handleFavorite() {
    if (this.loadingFavorites || !this.asset?.id) {
      return;
    }

    this.loadingFavorites = true;

    this.emit('cx-content-browser-format-dialog-favorite-change', {
      detail: {
        assetId: this.asset.id,
        isFavorite: this.isFavorite,
      },
    });
  }

  private handlePinAsset() {
    if (this.loadingPinAsset || !this.asset?.id) {
      return;
    }

    this.loadingPinAsset = true;

    this.emit('cx-content-browser-format-dialog-pin-asset-change', {
      detail: {
        assetId: this.asset.id,
        isPinned: this.isAssetPinned,
      },
    });
  }

  private handleProxyConfirm() {
    if (!this.asset || this.loadingConfirm || !this.canConfirm) {
      return;
    }

    this.confirmError = undefined;

    if (!this.canUseProxies) {
      this.loadingConfirm = true;
      this.emit('cx-content-browser-format-dialog-proxy-confirm', {
        detail: this.mapProxyConfirmPayload(this.asset),
      });

      return;
    }

    const selectedProxy = this.filteredProxies?.find((proxy) => {
      return proxy.id === this.selectedProxy;
    });

    if (this.selectedProxy === CUSTOM_FORMAT_VALUE) {
      /**
       * this.selectedProxy is CUSTOM_FORMAT_VALUE while the custom format panel is open, which
       * never matches a real proxy id — the source proxy for a custom transform is whichever
       * proxy was active before entering custom format mode.
       */
      const sourceProxy = this.filteredProxies?.find((proxy) => {
        return proxy.id === this.lastProxyBeforeCustomFormat;
      });
      const payload = this.mapFormatConfirmPayload(this.asset, sourceProxy);

      this.loadingConfirm = true;

      this.emit('cx-content-browser-format-dialog-format-confirm', {
        detail: payload,
      });
    } else {
      const payload = this.mapProxyConfirmPayload(this.asset, selectedProxy);

      this.loadingConfirm = true;

      this.emit('cx-content-browser-format-dialog-proxy-confirm', {
        detail: payload,
      });
    }
  }

  private handleVersionHistory() {
    if (!this.asset) {
      return;
    }

    this.loadingVersionHistory = true;
    this.showVersionHistory = true;

    this.emit('cx-content-browser-format-dialog-version-history-open', {
      detail: {
        assetId: this.asset.id,
      },
    });
  }

  private handleProxySelect(event: CxSelectEvent<CxMenuItem>) {
    if (this.loadingConfirm) {
      return;
    }

    const value = event.detail.item.value;

    if (value === CUSTOM_FORMAT_VALUE) {
      this.lastProxyBeforeCustomFormat = this.selectedProxy;
      this.showCustomFormat = true;
      this.selectedProxy = CUSTOM_FORMAT_VALUE;

      return;
    }

    if (value === 'tracking') {
      this.enabledTracking = !this.enabledTracking;

      return;
    }

    if (value === USE_REPRESENTATIVE_VALUE) {
      this.selectedProxy = USE_REPRESENTATIVE_VALUE;

      if (this.confirmOnFormatSelect) {
        this.handleProxyConfirm();
      }

      return;
    }

    if (value && this.proxies) {
      if (!this.proxies.map((item) => item.id).includes(value)) {
        return;
      }
      this.selectedProxy = value;
      this.confirmedFormat = undefined;

      if (this.confirmedTransformations.length > 0) {
        this.confirmedTransformations = [];
      }

      if (this.confirmOnFormatSelect) {
        this.handleProxyConfirm();
      }
    }
  }

  private handleTrackingParametersChange(event: CxContentBrowserAssetTrackingParametersChangeEvent) {
    this.trackingParameters = event.detail.values;
  }

  private renderHeader() {
    if (this.showVersionHistory) {
      return html`
        <cx-space slot="label" justify-content="space-between" align-items="center">
          <cx-space
            direction="vertical"
            spacing="2x-small"
            style=${styleMap({
              flex: '1',
            })}
          >
            <cx-typography variant="h4">${this.localize.term('versionHistory')}</cx-typography>
            <cx-typography variant="body3" class="content-browser-format__asset-name">
              <cx-line-clamp lines="1">${this.asset?.name}</cx-line-clamp>
            </cx-typography>
          </cx-space>
        </cx-space>
      `;
    }

    return html`
      <cx-space
        slot="label"
        justify-content="space-between"
        align-items="center"
      >
        <cx-space
          direction="vertical"
          spacing="2x-small"
          style=${styleMap({
            flex: '1',
          })}
        >
          <cx-typography variant="h4">
            ${when(this.canUseProxies,
              () => this.localize.term('customFormat'),
              () => this.localize.term('preview'),
            )}
          </cx-typography>
          <cx-typography variant="body3" class="content-browser-format__asset-name">
            <cx-line-clamp lines="1">${this.asset?.name}</cx-line-clamp>
          </cx-typography>
        </cx-space>
      </cx-space>
      ${when(
        this.canFavorite,
        () => html`
          <cx-tooltip
            slot="header-actions"
            content=${when(this.isFavorite,
              () => this.localize.term('unfavorite'),
              () => this.localize.term('favorite'),
            )}
            placement="bottom"
          >
            ${when(
              this.loadingFavorites,
              () => html`
                <cx-space
                  align-items="center"
                  justify-content="center"
                  style=${styleMap({
                    height: '32px',
                    width: '32px',
                  })}
                >
                  <cx-spinner></cx-spinner>
                </cx-space>
              `,
              () => html`
                <cx-icon-button
                  name="star"
                  variant=${when(this.isFavorite,
                    () => 'filled',
                    () => 'outlined',
                  )}
                  style=${styleMap({
                    color: this.isFavorite
                      ? 'var(--cx-color-warning)'
                      : 'var(--cx-color-text)',
                  })}
                  @click=${this.handleFavorite}
                ></cx-icon-button>
              `,
            )}
          </cx-tooltip>
        `,
        () => nothing,
      )}
      ${when(
        this.canPinAsset,
        () => html`
          <cx-tooltip
            slot="header-actions"
            content=${when(this.isAssetPinned,
              () => this.localize.term('unpin'),
              () => this.localize.term('pin'),
            )}
            placement="bottom"
          >
            ${when(
              this.loadingPinAsset,
              () => html`
                <cx-space
                  align-items="center"
                  justify-content="center"
                  style=${styleMap({
                    height: '32px',
                    width: '32px',
                  })}
                >
                  <cx-spinner></cx-spinner>
                </cx-space>
              `,
              () => html`
                <cx-icon-button
                  name=${when(this.isAssetPinned,
                    () => 'keep_off',
                    () => 'keep',
                  )}
                  style=${styleMap({
                    color: this.isAssetPinned
                      ? 'var(--cx-color-warning)'
                      : 'var(--cx-color-text)',
                  })}
                  @click=${this.handlePinAsset}
                ></cx-icon-button>
              `,
            )}
          </cx-tooltip>
        `,
        () => nothing,
      )}
      ${when(this.canViewVersions,
        () => html`
          <cx-tooltip
            slot="header-actions"
            content=${this.localize.term('versionHistory')}
            placement="bottom"
          >
            <cx-icon-button
              name="history"
              @click=${this.handleVersionHistory}
            ></cx-icon-button>
          </cx-tooltip>
        `,
        () => nothing,
      )}
    `;
  }

  private renderBody() {
    if (!this.asset) {
      return nothing;
    }

    let previewer: TemplateResult | undefined = undefined;
    let proxySelector: TemplateResult | undefined = undefined;

    // The editor initializes the cropper and requests a transformed image, even when hidden.
    // Keep both mounted for a confirmed custom format, but leave ordinary previews on the original image.
    const useCropper = !this.simplePick && this.asset.docType === MediaType.Image
      && (this.showCustomFormat || this.selectedProxy === CUSTOM_FORMAT_VALUE);

    if (useCropper) {
      previewer = html`
        <cx-cropper id="cropper" class="content-browser-format__cropper" fill-image></cx-cropper>
      `;
    } else {
      previewer = html`
        <cx-content-browser-asset-preview
          image-url=${this.asset.imageUrl}
          original-url=${this.asset.originalUrl}
          preview-url=${this.asset.previewUrl}
          alt=${this.asset.name}
          doc-type=${this.asset.docType}
          extension=${this.asset.extension}
          controls
          ?in-cold-storage=${this.asset.inColdStorage}
        ></cx-content-browser-asset-preview>
      `;
    }

    if (this.showVersionHistory && this.asset.id) {
      return html`
        <cx-content-browser-asset-version-history
          ?loading=${this.loadingVersionHistory}
          .versions=${this.versions}
        ></cx-content-browser-asset-version-history>
      `;
    }

    if (this.canUseProxies) {
      proxySelector = html`
        <cx-content-browser-asset-proxy-selector
          selected=${this.confirmOnFormatSelect ? '' : this.selectedProxy || this.proxies[0]?.id}
          custom-width=${ifDefined(this.confirmedFormat?.width?.toString() || undefined)}
          custom-height=${ifDefined(this.confirmedFormat?.height?.toString() || undefined)}
          custom-extension=${ifDefined(this.confirmedFormat?.extension || undefined)}
          .items=${guard([this.filteredProxies],
            () => {
              return this.filteredProxies.map((proxy) => {
                if (proxy.proxyName === 'TRX' && this.asset) {
                  return {
                    cdnName: proxy.cdnName,
                    docType: this.asset.docType,
                    extension: this.asset.extension,
                    height: this.asset.height,
                    id: proxy.id,
                    name: proxy.proxyLabel,
                    value: proxy.proxyName,
                    width: this.asset.width,
                  };
                }

                return {
                  cdnName: proxy.cdnName,
                  docType: this.asset!.docType,
                  extension: proxy.extension,
                  height: String(proxy.formatHeight),
                  id: proxy.id,
                  name: proxy.proxyLabel,
                  value: proxy.proxyName,
                  width: String(proxy.formatWidth),
                };
              });
            })
          }
          .trackingParameters=${this.trackingParameters}
          ?can-custom-format=${this.canCustomFormat}
          ?can-use-representative=${guard([this.supportedRepresentativeSubtypes, this.asset],
            () => this.supportedRepresentativeSubtypes?.includes(safeString(this.asset?.docSubType)) && !!this.asset?.imageUrl,
          )}
          ?can-use-ats=${guard([this.availableExtensions, this.asset, this.canCustomFormat, this.filteredProxies],
            () => this.canUseATS,
          )}
          ?can-use-tracking=${this.canTrack}
          ?enabled-tracking=${this.enabledTracking}
          ?proxies-failed=${this.proxiesFailed}
          ?disabled-selected=${this.selectedProxy === CUSTOM_FORMAT_VALUE}
          @cx-select=${this.handleProxySelect}
          @cx-content-browser-asset-tracking-parameters-change=${this.handleTrackingParametersChange}
        ></cx-content-browser-asset-proxy-selector>
      `;
    }

    return html`
      ${guard([this.asset, useCropper], () => previewer)}
      ${guard([
          this.availableExtensions,
          this.asset,
          this.proxies,
          this.confirmedTransformations,
          this.selectedProxy,
          this.showCustomFormat,
          useCropper,
          this.cropModes,
          this.focusModes,
          this.parts,
        ],
        () => {
          if (!useCropper || !this.asset) {
            return nothing;
          }

          const extensions =
            this.availableExtensions?.[this.asset.docType]?.map((item) => ({
              displayName: item.displayName,
              value: item.value,
            })) ?? [];

          return html`
            <cx-asset-link-format
              for-cropper="cropper"
              hide-header
              selected-proxy=${ifDefined(this.lastProxyBeforeCustomFormat || undefined)}
              use-custom-extension
              .asset=${this.asset}
              .baseUrl=${this.baseUrl}
              .cropModes=${this.cropModes?.length ? this.cropModes : CROP_MODES}
              .focusModes=${this.focusModes?.length ? this.focusModes : FOCUS_MODES}
              .parts=${this.parts?.length ? this.parts : undefined}
              .extensions=${extensions}
              .queryElement=${this.shadowRoot}
              .proxies=${this.proxies}
              .token=${this.token}
              .transformations=${this.confirmedTransformations}
              style=${styleMap({
                display: this.showCustomFormat ? 'block' : 'none',
              })}
            >
            </cx-asset-link-format>
          `;
        },
      )}
      ${when(this.canUseProxies && !this.showCustomFormat,
        () => proxySelector,
        () => nothing,
      )}
    `;
  }

  private renderFooter() {
    if (this.showVersionHistory) {
      return nothing;
    }

    let content: TemplateResult | undefined = undefined;

    if (!this.canUseProxies) {
      content = html`
        <cx-button
          class="content-browser-format__footer__button"
          variant="primary"
          ?loading=${this.loadingConfirm || this.loadingProxies}
          @click=${this.handleProxyConfirm}
        >
          <cx-icon slot="prefix" name="folder"></cx-icon>
          <span
            style=${styleMap({
              textTransform: this.ctaTextTransform,
            })}
          >
            ${this.ctaText || this.localize.term('insert')}
          </span>
        </cx-button>
      `;
    } else if (this.showCustomFormat) {
      content = html`
        <cx-space
          spacing="small"
          style=${styleMap({
            width: 'fit-content',
          })}
        >
          <cx-button variant="default" @click=${this.handleCancelCustomFormat}>
            ${this.localize.term('cancel')}
          </cx-button>
          <cx-button variant="primary" @click=${this.handleDoneCustomFormat}>
            ${this.localize.term('done')}
          </cx-button>
        </cx-space>
      `;
    } else if (!this.confirmOnFormatSelect) {
      content = html`
        <cx-button
          class="content-browser-format__footer__button"
          ?disabled=${this.disabledConfirm || !this.canConfirm}
          ?loading=${this.loadingConfirm}
          variant="primary"
          style=${styleMap({
            flex: '1',
          })}
          @click=${this.handleProxyConfirm}
        >
          <span
            style=${styleMap({
              textTransform: this.ctaTextTransform,
            })}
          >
            ${this.ctaText || this.localize.term('insert')}
          </span>
        </cx-button>
      `;
    }

    if (!content) {
      return nothing;
    }

    return html`
      <div slot="footer" class="content-browser-format__footer">
        ${when(this.confirmError !== undefined,
          () => html`
            <cx-alert class="content-browser-format__error" variant="danger" open>
              <cx-icon slot="icon" name="report"></cx-icon>
              ${this.confirmError || this.localize.term('oopsSomethingWentWrong')}
            </cx-alert>
          `,
          () => nothing,
        )}
        ${content}
      </div>
    `;
  }

  private renderContent() {
    return html`
      ${this.renderHeader()}
      ${this.renderBody()}
      ${this.renderFooter()}
    `;
  }

  private handleRequestClose(event: CxRequestCloseEvent) {
    // An insert cannot be abandoned: the request is already out, its closure still holds the asset,
    // and the host blocks further selections until it settles. Dismissing here would hand over an
    // asset the user cancelled, after a window of silently dead clicks.
    if (this.loadingConfirm || this.loadingFavorites || this.loadingPinAsset) {
      event.preventDefault();

      return;
    }

    if (this.showVersionHistory) {
      event.preventDefault();
      this.showVersionHistory = false;
    } else {
      this.handleClose();
    }
  }

  private handleClose() {
    this.asset = undefined;
    this.confirmError = undefined;
    this.confirmedFormat = undefined;
    this.confirmedTransformations = [];
    this.isOpen = false;
    this.enabledTracking = false;
    this.filteredProxies = [];
    this.isFavorite = false;
    this.isAssetPinned = false;
    this.loadingConfirm = false;
    this.loadingPinAsset = false;
    this.loadingVersionHistory = false;
    this.proxies = [];
    this.proxiesFailed = false;
    this.selectedProxy = '';
    this.showCustomFormat = false;
    this.showVersionHistory = false;
    this.trackingParameters = DEFAULT_TRACKING_PARAMETERS;
    this.versions = [];

    this.emit('cx-content-browser-format-dialog-close');
  }

  render() {
    return html`
      ${when(this.variant === ContentBrowserFormatDialogVariant.Drawer,
        () => html`
          <cx-drawer
            class="content-browser-format-drawer"
            placement="bottom"
            ?open=${this.isOpen}
            .boundary=${this.boundary}
            @cx-request-close=${this.handleRequestClose}
          >
            ${this.renderContent()}
          </cx-drawer>
        `,
        () => html`
          <cx-dialog
            class="content-browser-format-dialog"
            overlay-scrollbar-auto-hide="never"
            ?open=${this.isOpen}
            .boundary=${this.boundary}
            @cx-request-close=${this.handleRequestClose}
          >
            ${this.renderContent()}
          </cx-dialog>
        `,
      )}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'cx-content-browser-format-dialog': CxContentBrowserFormatDialog;
  }
}
