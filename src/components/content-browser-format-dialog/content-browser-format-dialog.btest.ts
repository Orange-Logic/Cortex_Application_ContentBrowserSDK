import './content-browser-format-dialog';

import {
  elementUpdated,
  expect,
  fixture,
  html,
  oneEvent,
} from '@open-wc/testing';

import type { GetAvailableExtensionsResponse } from '@/api/asset/asset.types';
import type { Asset, AvailableProxy } from '@/types/asset';
import { MediaType } from '@/types/asset';
import {
  type Parameter, AssetLinkFormatPart, TransformationAction, ContentBrowserFormatDialogVariant,
} from '@/types/content-browser';
import type CxAssetLinkFormat from '@orangelogic/design-system/components/asset-link-format';

import type CxContentBrowserAssetProxySelector from '../content-browser-asset-proxy-selector/content-browser-asset-proxy-selector';
import {
  CUSTOM_FORMAT_VALUE,
  USE_REPRESENTATIVE_VALUE,
} from '../content-browser-asset-proxy-selector/content-browser-asset-proxy-selector';
import type CxContentBrowserAssetTrackingParameters from '../content-browser-asset-tracking-parameters/content-browser-asset-tracking-parameters';

import type CxContentBrowserFormatDialog from './content-browser-format-dialog';

/** Keeps in sync with DEFAULT_TRACKING_PARAMETERS in content-browser-format-dialog.ts */
const DEFAULT_TRACKING_PARAMETERS_SNAPSHOT: Parameter[] = [
  { key: 'UTM_source', value: '' },
  { key: 'UTM_campaign', value: '' },
  { key: 'UTM_description', value: '' },
];

function allEmptyExtensions(): GetAvailableExtensionsResponse {
  return {
    [MediaType.Album]: [],
    [MediaType.Audio]: [],
    [MediaType.Image]: [],
    [MediaType.Multimedia]: [],
    [MediaType.Story]: [],
    [MediaType.Video]: [],
    [MediaType.Widget]: [],
  };
}

function videoMp4Extensions(): GetAvailableExtensionsResponse {
  return {
    [MediaType.Album]: [],
    [MediaType.Audio]: [],
    [MediaType.Image]: [],
    [MediaType.Multimedia]: [],
    [MediaType.Story]: [],
    [MediaType.Video]: [{ displayName: 'MP4', value: '.mp4' }],
    [MediaType.Widget]: [],
  };
}

function makeAsset(overrides: Partial<Asset> = {}): Asset & { previewUrl: string } {
  return {
    docSubType: '',
    docType: MediaType.Video,
    extension: '.mp4',
    id: 'asset-1',
    identifier: 'id-1',
    imageUrl: 'https://placehold.co/120x80',
    name: 'Clip',
    previewUrl: 'https://example.com/scrub.mp4',
    originalUrl: 'https://example.com/v.mp4',
    recordId: 'rec-1',
    size: '2 MB',
    tags: '',
    ...overrides,
  };
}

function makeProxy(overrides: Partial<AvailableProxy> = {}): AvailableProxy {
  return {
    cdnName: 'Edge',
    extension: '.mp4',
    formatHeight: 720,
    formatWidth: 1280,
    height: 720,
    id: 'proxy-1',
    permanentLink: 'https://cdn.example/p.mp4',
    proxyLabel: 'HD',
    proxyName: 'HD_PROXY',
    width: 1280,
    ...overrides,
  };
}

function getInnerDialog(el: CxContentBrowserFormatDialog) {
  return el.shadowRoot!.querySelector('cx-dialog, cx-drawer') as HTMLElement;
}

function getProxySelector(el: CxContentBrowserFormatDialog) {
  return el.shadowRoot!.querySelector(
    'cx-content-browser-asset-proxy-selector',
  ) as CxContentBrowserAssetProxySelector;
}

function dispatchProxySelect(el: CxContentBrowserFormatDialog, value: string) {
  const selector = getProxySelector(el);
  expect(selector).to.exist;
  selector.dispatchEvent(
    new CustomEvent('cx-select', {
      bubbles: true,
      composed: true,
      detail: { item: { value } },
    }),
  );
}

function invokeHandleFavorite(el: CxContentBrowserFormatDialog) {
  const handleFavorite = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    'handleFavorite',
  )?.value as (() => void) | undefined;
  expect(handleFavorite).to.be.a('function');
  handleFavorite!.call(el);
}

function invokeHandlePinAsset(el: CxContentBrowserFormatDialog) {
  const handlePinAsset = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    'handlePinAsset',
  )?.value as (() => void) | undefined;
  expect(handlePinAsset).to.be.a('function');
  handlePinAsset!.call(el);
}

function invokeHandleProxyConfirm(el: CxContentBrowserFormatDialog) {
  const handleProxyConfirm = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    'handleProxyConfirm',
  )?.value as (() => void) | undefined;
  expect(handleProxyConfirm).to.be.a('function');
  handleProxyConfirm!.call(el);
}

function invokeHandleVersionHistory(el: CxContentBrowserFormatDialog) {
  const handleVersionHistory = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    'handleVersionHistory',
  )?.value as (() => void) | undefined;
  expect(handleVersionHistory).to.be.a('function');
  handleVersionHistory!.call(el);
}

function setAssetLinkFormatStub(
  el: CxContentBrowserFormatDialog,
  stub: {
    selectedFormat?: { extension?: string; height?: number | null; width?: number | null };
    transformations?: Array<{ key: TransformationAction; value: { width?: number } }>;
  } | null,
) {
  if (stub === null) {
    Object.defineProperty(el, 'assetLinkFormat', {
      configurable: true,
      get: () => undefined,
    });

    return;
  }

  const mock = {
    selectedFormat: stub.selectedFormat ?? {},
    setActiveSetting: () => {},
    transformations: stub.transformations ?? [],
  };

  Object.defineProperty(el, 'assetLinkFormat', {
    configurable: true,
    get: () => mock,
  });
}

describe('content-browser-format-dialog', () => {
  let el: CxContentBrowserFormatDialog;

  beforeEach(async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog></cx-content-browser-format-dialog>`,
    );
    await elementUpdated(el);
  });

  it('renders cx-dialog by default and cx-drawer when variant is drawer', async () => {
    const dialogEl = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog></cx-content-browser-format-dialog>`,
    );
    await elementUpdated(dialogEl);
    expect(dialogEl.shadowRoot!.querySelector('cx-dialog')).to.exist;
    expect(dialogEl.shadowRoot!.querySelector('cx-drawer')).to.be.null;

    const drawerEl = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog variant=${ContentBrowserFormatDialogVariant.Drawer}></cx-content-browser-format-dialog>`,
    );
    await elementUpdated(drawerEl);
    const drawer = drawerEl.shadowRoot!.querySelector('cx-drawer');
    expect(drawer).to.exist;
    expect(drawer).to.have.attribute('placement', 'bottom');
    expect(drawerEl.shadowRoot!.querySelector('cx-dialog')).to.be.null;
  });

  it('does not render preview body until open() is called', async () => {
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.be.null;
    expect(el.shadowRoot!.querySelector('#cropper')).to.be.null;
  });

  it('shows asset preview for non-image assets after open()', async () => {
    const asset = makeAsset({ docType: MediaType.Video });
    el.open({ asset, isFavorite: false, proxies: [] });
    await elementUpdated(el);
    const preview = el.shadowRoot!.querySelector('cx-content-browser-asset-preview');
    expect(preview).to.exist;
    expect(preview!.getAttribute('image-url')).to.equal(asset.imageUrl);
  });

  it('shows a stable image preview without a cropper after open()', async () => {
    const asset = makeAsset({
      docType: MediaType.Image,
      extension: '.jpg',
      originalUrl: 'https://example.com/i.jpg',
    });
    el.open({ asset, isFavorite: false, proxies: [] });
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('#cropper') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.exist;
  });

  it('clears preview content after hide()', async () => {
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.exist;
    el.trackingParameters = [{ key: 'custom', value: 'edited' }];
    el.enabledTracking = true;
    el.confirmedFormat = { extension: '.webm', height: 480, width: 640 };
    await elementUpdated(el);
    el.hide();
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.be.null;
    expect(el.trackingParameters).to.deep.equal(DEFAULT_TRACKING_PARAMETERS_SNAPSHOT);
    expect(el.enabledTracking).to.be.false;
    expect(el.confirmedFormat).to.be.undefined;
  });

  it('emits cx-content-browser-format-dialog-favorite-change when the star is clicked', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-favorite></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
    await elementUpdated(el);

    const star = el.shadowRoot!.querySelector('cx-icon-button[name="star"]');
    expect(star).to.exist;

    const p = oneEvent(el, 'cx-content-browser-format-dialog-favorite-change');
    (star as HTMLElement).click();
    const ev = await p;
    expect(ev.detail.assetId).to.equal('asset-1');
    expect(ev.detail.isFavorite).to.equal(false);
  });

  it('renders favorite star outlined with text color when not favorited', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-favorite></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
    await elementUpdated(el);

    const star = el.shadowRoot!.querySelector(
      'cx-icon-button[name="star"]',
    ) as HTMLElement & { variant?: string };

    expect(star).to.exist;
    expect(star.variant).to.equal('outlined');
    expect(star.getAttribute('style')).to.include('var(--cx-color-text)');
    expect(star.getAttribute('style')).to.not.include('var(--cx-color-warning)');
  });

  it('renders favorite star filled with warning color when favorited', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-favorite></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: true, proxies: [] });
    await elementUpdated(el);

    const star = el.shadowRoot!.querySelector(
      'cx-icon-button[name="star"]',
    ) as HTMLElement & { variant?: string };

    expect(star).to.exist;
    expect(star.variant).to.equal('filled');
    expect(star.getAttribute('style')).to.include('var(--cx-color-warning)');
  });

  it('emits cx-content-browser-format-dialog-pin-asset-change when the pin button is clicked', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-pin-asset></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: false, proxies: [] });
    await elementUpdated(el);

    const pinButton = el.shadowRoot!.querySelector('cx-icon-button[name="keep"]');
    expect(pinButton).to.exist;

    const p = oneEvent(el, 'cx-content-browser-format-dialog-pin-asset-change');
    (pinButton as HTMLElement).click();
    const ev = await p;
    expect(ev.detail.assetId).to.equal('asset-1');
    expect(ev.detail.isPinned).to.equal(false);
    expect(el.loadingPinAsset).to.be.true;
  });

  it('renders pin icon as keep with text color when not pinned', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-pin-asset></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: false, proxies: [] });
    await elementUpdated(el);

    const pinButton = el.shadowRoot!.querySelector('cx-icon-button[name="keep"]') as HTMLElement;

    expect(pinButton).to.exist;
    expect(pinButton.getAttribute('style')).to.include('var(--cx-color-text)');
    expect(pinButton.getAttribute('style')).to.not.include('var(--cx-color-warning)');
  });

  it('renders pin icon as keep_off with warning color when pinned', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-pin-asset></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: true, proxies: [] });
    await elementUpdated(el);

    const pinButton = el.shadowRoot!.querySelector('cx-icon-button[name="keep_off"]') as HTMLElement;

    expect(pinButton).to.exist;
    expect(pinButton.getAttribute('style')).to.include('var(--cx-color-warning)');
  });

  it('does not render the pin action when can-pin-asset is absent', async () => {
    el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: false, proxies: [] });
    await elementUpdated(el);

    expect(el.shadowRoot!.querySelector('cx-icon-button[name="keep"]')).to.be.null;
    expect(el.shadowRoot!.querySelector('cx-icon-button[name="keep_off"]')).to.be.null;
  });

  it('shows a spinner instead of the pin button while loadingPinAsset', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-pin-asset loading-pin-asset></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: false, proxies: [] });
    await elementUpdated(el);

    expect(el.shadowRoot!.querySelector('cx-icon-button[name="keep"]')).to.be.null;
    expect(el.shadowRoot!.querySelector('cx-icon-button[name="keep_off"]')).to.be.null;
    expect(el.shadowRoot!.querySelector('cx-spinner')).to.exist;
  });

  it('emits cx-content-browser-format-dialog-version-history-open when history is clicked', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-view-versions can-use-proxies></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset(),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    const historyBtn = el.shadowRoot!.querySelector('cx-icon-button[name="history"]');
    expect(historyBtn).to.exist;

    const p = oneEvent(el, 'cx-content-browser-format-dialog-version-history-open');
    (historyBtn as HTMLElement).click();
    const ev = await p;
    expect(ev.detail.assetId).to.equal('asset-1');
  });

  it('shows version history body and returns from it on cx-request-close', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-view-versions can-use-proxies></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset(),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    (el.shadowRoot!.querySelector('cx-icon-button[name="history"]') as HTMLElement).click();
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-version-history')).to.exist;

    const inner = getInnerDialog(el);
    const prevented = !inner.dispatchEvent(
      new CustomEvent('cx-request-close', {
        bubbles: true,
        cancelable: true,
        composed: true,
        detail: { source: 'keyboard' },
      }),
    );
    expect(prevented).to.be.true;
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-version-history')).to.be.null;
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-proxy-selector')).to.exist;
  });

  it('updates trackingParameters when nested editor emits cx-content-browser-asset-tracking-parameters-change', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-use-proxies can-track></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset(),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    dispatchProxySelect(el, 'tracking');
    await elementUpdated(el);

    const selector = getProxySelector(el);
    const tracking = selector.shadowRoot!.querySelector(
      'cx-content-browser-asset-tracking-parameters',
    ) as unknown as CxContentBrowserAssetTrackingParameters;
    expect(tracking).to.exist;

    const next = [{ key: 'foo', value: 'bar' }];
    tracking.dispatchEvent(
      new CustomEvent('cx-content-browser-asset-tracking-parameters-change', {
        bubbles: true,
        composed: true,
        detail: { values: next },
      }),
    );
    await elementUpdated(el);
    expect(el.trackingParameters).to.deep.equal(next);
  });

  it('prevents cx-request-close while loadingFavorites', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-favorite loading-favorites></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
    await elementUpdated(el);

    const inner = getInnerDialog(el);
    const prevented = !inner.dispatchEvent(
      new CustomEvent('cx-request-close', {
        bubbles: true,
        cancelable: true,
        composed: true,
        detail: { source: 'overlay' },
      }),
    );
    expect(prevented).to.be.true;
  });

  it('prevents cx-request-close while loadingPinAsset', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-pin-asset loading-pin-asset></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: false, proxies: [] });
    await elementUpdated(el);

    const inner = getInnerDialog(el);
    const prevented = !inner.dispatchEvent(
      new CustomEvent('cx-request-close', {
        bubbles: true,
        cancelable: true,
        composed: true,
        detail: { source: 'overlay' },
      }),
    );
    expect(prevented).to.be.true;
  });

  it('closes and resets on cx-request-close when not in version history', async () => {
    el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: true, proxies: [] });
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.exist;
    el.trackingParameters = [{ key: 'custom', value: 'edited' }];
    el.enabledTracking = true;
    await elementUpdated(el);

    const inner = getInnerDialog(el);
    const p = oneEvent(el, 'cx-content-browser-format-dialog-close');
    const prevented = !inner.dispatchEvent(
      new CustomEvent('cx-request-close', {
        bubbles: true,
        cancelable: true,
        composed: true,
        detail: { source: 'overlay' },
      }),
    );
    expect(prevented).to.be.false;
    await p;
    await elementUpdated(el);

    expect(el.asset).to.be.undefined;
    expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.be.null;
    expect(el.trackingParameters).to.deep.equal(DEFAULT_TRACKING_PARAMETERS_SNAPSHOT);
    expect(el.enabledTracking).to.be.false;
    expect(el.isAssetPinned).to.be.false;
  });

  describe('handler early returns', () => {
    it('handleFavorite does not emit when loadingFavorites is true', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-favorite loading-favorites></cx-content-browser-format-dialog>`,
      );
      el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
      await elementUpdated(el);

      let count = 0;
      el.addEventListener('cx-content-browser-format-dialog-favorite-change', () => {
        count += 1;
      });
      invokeHandleFavorite(el);
      expect(count).to.equal(0);
    });

    it('handleFavorite does not emit when there is no asset', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-favorite></cx-content-browser-format-dialog>`,
      );
      await elementUpdated(el);

      let count = 0;
      el.addEventListener('cx-content-browser-format-dialog-favorite-change', () => {
        count += 1;
      });
      invokeHandleFavorite(el);
      expect(count).to.equal(0);
    });

    it('handleFavorite does not emit when asset id is empty', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-favorite></cx-content-browser-format-dialog>`,
      );
      el.open({
        asset: makeAsset({ id: '' }),
        isFavorite: false,
        proxies: [],
      });
      await elementUpdated(el);

      let count = 0;
      el.addEventListener('cx-content-browser-format-dialog-favorite-change', () => {
        count += 1;
      });
      invokeHandleFavorite(el);
      expect(count).to.equal(0);
    });

    it('handlePinAsset does not emit when loadingPinAsset is true', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-pin-asset loading-pin-asset></cx-content-browser-format-dialog>`,
      );
      el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: false, proxies: [] });
      await elementUpdated(el);

      let count = 0;
      el.addEventListener('cx-content-browser-format-dialog-pin-asset-change', () => {
        count += 1;
      });
      invokeHandlePinAsset(el);
      expect(count).to.equal(0);
    });

    it('handlePinAsset does not emit when there is no asset', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-pin-asset></cx-content-browser-format-dialog>`,
      );
      await elementUpdated(el);

      let count = 0;
      el.addEventListener('cx-content-browser-format-dialog-pin-asset-change', () => {
        count += 1;
      });
      invokeHandlePinAsset(el);
      expect(count).to.equal(0);
    });

    it('handlePinAsset does not emit when asset id is empty', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-pin-asset></cx-content-browser-format-dialog>`,
      );
      el.open({
        asset: makeAsset({ id: '' }),
        isFavorite: false,
        isAssetPinned: false,
        proxies: [],
      });
      await elementUpdated(el);

      let count = 0;
      el.addEventListener('cx-content-browser-format-dialog-pin-asset-change', () => {
        count += 1;
      });
      invokeHandlePinAsset(el);
      expect(count).to.equal(0);
    });

    it('handleProxyConfirm does not emit when asset is cleared', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
      );
      el.open({
        asset: makeAsset(),
        isFavorite: false,
        proxies: [makeProxy()],
      });
      await elementUpdated(el);
      el.hide();
      await elementUpdated(el);

      let proxyCount = 0;
      let formatCount = 0;
      el.addEventListener('cx-content-browser-format-dialog-proxy-confirm', () => {
        proxyCount += 1;
      });
      el.addEventListener('cx-content-browser-format-dialog-format-confirm', () => {
        formatCount += 1;
      });
      invokeHandleProxyConfirm(el);
      expect(proxyCount).to.equal(0);
      expect(formatCount).to.equal(0);
    });

    it('handleVersionHistory does not emit when asset is cleared', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-view-versions can-use-proxies></cx-content-browser-format-dialog>`,
      );
      el.open({
        asset: makeAsset(),
        isFavorite: false,
        proxies: [makeProxy()],
      });
      await elementUpdated(el);
      el.hide();
      await elementUpdated(el);

      let count = 0;
      el.addEventListener('cx-content-browser-format-dialog-version-history-open', () => {
        count += 1;
      });
      invokeHandleVersionHistory(el);
      expect(count).to.equal(0);
    });
  });

  it('emits proxy-confirm and sets loadingConfirm when can-use-proxies is absent', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
    await elementUpdated(el);

    const p = oneEvent(el, 'cx-content-browser-format-dialog-proxy-confirm');
    invokeHandleProxyConfirm(el);
    const ev = await p;

    expect(ev.detail.asset.id).to.equal('asset-1');
    expect(el.loadingConfirm).to.be.true;
  });

  it('keeps the confirm button when opt-in mode has no format selector', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(html`
      <cx-content-browser-format-dialog confirm-on-format-select></cx-content-browser-format-dialog>
    `);
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
    await elementUpdated(el);

    expect(el.shadowRoot!.querySelector('.content-browser-format__footer__button')).to.exist;
  });

  it('emits cx-content-browser-format-dialog-proxy-confirm when insert is clicked with a selected proxy', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
    );
    const proxy = makeProxy();
    el.open({
      asset: makeAsset(),
      isFavorite: false,
      proxies: [proxy],
    });
    await elementUpdated(el);

    const insert = el.shadowRoot!.querySelector(
      '.content-browser-format__footer__button',
    ) as HTMLElement;
    expect(insert).to.exist;

    const p = oneEvent(el, 'cx-content-browser-format-dialog-proxy-confirm');
    insert.click();
    const ev = await p;
    expect(ev.detail.asset.id).to.equal('asset-1');
    expect(ev.detail.useRepresentative).to.equal(false);
    expect(ev.detail.proxyPreference).to.equal(proxy.proxyName);
  });

  it('confirms immediately and hides the Insert footer when a proxy is selected in opt-in mode', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(html`
      <cx-content-browser-format-dialog
        can-use-proxies
        confirm-on-format-select
      ></cx-content-browser-format-dialog>
    `);
    const proxy = makeProxy({ id: 'proxy-auto', proxyName: 'AUTO' });
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [proxy] });
    await elementUpdated(el);

    expect(el.shadowRoot!.querySelector('.content-browser-format__footer')).not.to.exist;

    const p = oneEvent(el, 'cx-content-browser-format-dialog-proxy-confirm');
    dispatchProxySelect(el, proxy.id);
    const ev = await p;

    expect(ev.detail.proxyPreference).to.equal('AUTO');
    expect(el.loadingConfirm).to.be.true;
  });

  it('confirms a representative image immediately in opt-in mode', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(html`
      <cx-content-browser-format-dialog
        can-use-proxies
        confirm-on-format-select
        supported-representative-subtypes="thumb"
      ></cx-content-browser-format-dialog>
    `);
    el.open({
      asset: makeAsset({ docSubType: 'thumb' }),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    const p = oneEvent(el, 'cx-content-browser-format-dialog-proxy-confirm');
    dispatchProxySelect(el, USE_REPRESENTATIVE_VALUE);
    const ev = await p;

    expect(ev.detail.useRepresentative).to.equal(true);
  });

  it('does not confirm tracking or custom-format menu selections in opt-in mode', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(html`
      <cx-content-browser-format-dialog
        can-custom-format
        can-track
        can-use-proxies
        confirm-on-format-select
        .availableExtensions=${videoMp4Extensions()}
      ></cx-content-browser-format-dialog>
    `);
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [makeProxy()] });
    await elementUpdated(el);

    let confirmCount = 0;
    el.addEventListener('cx-content-browser-format-dialog-proxy-confirm', () => {
      confirmCount += 1;
    });
    el.addEventListener('cx-content-browser-format-dialog-format-confirm', () => {
      confirmCount += 1;
    });

    dispatchProxySelect(el, 'tracking');
    dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
    await elementUpdated(el);

    expect(confirmCount).to.equal(0);
    expect(el.enabledTracking).to.be.true;
    expect(el.showCustomFormat).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button')).to.have.lengthOf(2);
  });

  it('ignores format selections while a confirmation is in flight', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(html`
      <cx-content-browser-format-dialog
        can-use-proxies
        confirm-on-format-select
      ></cx-content-browser-format-dialog>
    `);
    const firstProxy = makeProxy({ id: 'proxy-first' });
    const secondProxy = makeProxy({ id: 'proxy-second' });
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [firstProxy, secondProxy] });
    await elementUpdated(el);
    el.loadingConfirm = true;

    let confirmCount = 0;
    el.addEventListener('cx-content-browser-format-dialog-proxy-confirm', () => {
      confirmCount += 1;
    });
    dispatchProxySelect(el, secondProxy.id);

    expect(confirmCount).to.equal(0);
    expect(el.selectedProxy).to.equal(firstProxy.id);
  });

  it('emits proxy-confirm with useRepresentative after selecting representative', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        supported-representative-subtypes="thumb"
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({
        docSubType: 'thumb',
        imageUrl: 'https://placehold.co/1x1',
      }),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    dispatchProxySelect(el, USE_REPRESENTATIVE_VALUE);
    await elementUpdated(el);

    const insert = el.shadowRoot!.querySelector(
      '.content-browser-format__footer__button',
    ) as HTMLElement;
    const p = oneEvent(el, 'cx-content-browser-format-dialog-proxy-confirm');
    insert.click();
    const ev = await p;
    expect(ev.detail.useRepresentative).to.equal(true);
  });

  it('ignores proxy select when value is not a known proxy id', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
    );
    const proxy = makeProxy({ id: 'p-known' });
    el.open({
      asset: makeAsset(),
      isFavorite: false,
      proxies: [proxy],
    });
    await elementUpdated(el);

    expect(el.selectedProxy).to.equal('p-known');

    el.confirmedTransformations = [
      {
        key: TransformationAction.Resize,
        value: { width: 100 },
      },
    ];
    await elementUpdated(el);

    dispatchProxySelect(el, 'not-in-proxies-list');
    await elementUpdated(el);

    expect(el.selectedProxy).to.equal('p-known');
    expect(el.confirmedTransformations.length).to.equal(1);
  });

  it('selects proxy by id and clears confirmed transformations when switching proxy', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
    );
    const proxyA = makeProxy({ id: 'p-a', proxyName: 'A' });
    const proxyB = makeProxy({
      id: 'p-b',
      proxyLabel: 'B label',
      proxyName: 'B',
    });
    el.open({
      asset: makeAsset(),
      isFavorite: false,
      proxies: [proxyA, proxyB],
    });
    await elementUpdated(el);

    expect(el.selectedProxy).to.equal('p-a');

    el.confirmedTransformations = [
      {
        key: TransformationAction.Resize,
        value: { width: 100 },
      },
    ];
    await elementUpdated(el);

    el.confirmedFormat = { extension: '.webm', height: 480, width: 640 };
    await elementUpdated(el);

    dispatchProxySelect(el, 'p-b');
    await elementUpdated(el);

    expect(el.selectedProxy).to.equal('p-b');
    expect(el.confirmedTransformations.length).to.equal(0);
    expect(el.confirmedFormat).to.be.undefined;
  });

  it('maps TRX proxy selector items from asset dimensions and extension', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({
        docType: MediaType.Video,
        extension: '.mov',
        height: '1080',
        width: '1920',
      }),
      isFavorite: false,
      proxies: [
        makeProxy({
          extension: '.mp4',
          formatHeight: 720,
          formatWidth: 1280,
          id: 'trx-1',
          proxyLabel: 'Transcode',
          proxyName: 'TRX',
        }),
        makeProxy({
          extension: '.webm',
          formatHeight: 480,
          formatWidth: 854,
          id: 'hd-1',
          proxyLabel: 'Web',
          proxyName: 'WEB_PROXY',
        }),
      ],
    });
    await elementUpdated(el);

    const selector = getProxySelector(el);
    const trxItem = selector.items.find((item) => item.value === 'TRX');
    const webItem = selector.items.find((item) => item.value === 'WEB_PROXY');

    expect(trxItem).to.exist;
    expect(trxItem!.extension).to.equal('.mov');
    expect(trxItem!.height).to.equal('1080');
    expect(trxItem!.width).to.equal('1920');
    expect(trxItem!.docType).to.equal(MediaType.Video);
    expect(trxItem!.cdnName).to.equal('Edge');

    expect(webItem).to.exist;
    expect(webItem!.extension).to.equal('.webm');
    expect(webItem!.height).to.equal('480');
    expect(webItem!.width).to.equal('854');
  });

  it('does not emit proxy-confirm when no proxy is selected', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        supported-extensions="gif"
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({ extension: '.mp4' }),
      isFavorite: false,
      proxies: [
        makeProxy({
          extension: null,
          id: 'p-raw',
          proxyLabel: 'Raw',
          proxyName: 'RAW',
        }),
      ],
    });
    await elementUpdated(el);

    let count = 0;
    el.addEventListener('cx-content-browser-format-dialog-proxy-confirm', () => {
      count += 1;
    });
    const insert = el.shadowRoot!.querySelector(
      '.content-browser-format__footer__button',
    ) as HTMLElement;
    insert.click();
    await elementUpdated(el);
    expect(count).to.equal(0);
  });

  // L-42BIA4: Cortex lists no format for a user without Share own access. The dialog must say so, and
  // no action may look usable: a custom format has no source format to transform.
  describe('with no format to pick', () => {
    const getInsert = () => el.shadowRoot!.querySelector('.content-browser-format__footer__button')!;

    it('disables insert when the format list is empty', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
      );
      el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
      await elementUpdated(el);

      expect(getInsert().hasAttribute('disabled')).to.equal(true);
    });

    it('disables insert when the selection matches no listed format', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
      );
      el.open({ asset: makeAsset(), isFavorite: false, proxies: [makeProxy({ id: 'p-known' })] });
      await elementUpdated(el);

      el.selectedProxy = 'p-unknown';
      await elementUpdated(el);

      expect(getInsert().hasAttribute('disabled')).to.equal(true);
    });

    it('keeps insert enabled for a listed format', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
      );
      el.open({ asset: makeAsset(), isFavorite: false, proxies: [makeProxy()] });
      await elementUpdated(el);

      expect(getInsert().hasAttribute('disabled')).to.equal(false);
    });

    it('does not offer custom format when the format list is empty', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog
          can-use-proxies
          can-custom-format
          .availableExtensions=${videoMp4Extensions()}
        ></cx-content-browser-format-dialog>`,
      );
      el.open({ asset: makeAsset({ extension: '.mp4' }), isFavorite: false, proxies: [] });
      await elementUpdated(el);

      expect(getProxySelector(el).canUseATS).to.equal(false);
    });

    it('stops offering custom format when the listed formats are filtered out after open', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog
          can-use-proxies
          can-custom-format
          supported-extensions="mp4"
          .availableExtensions=${videoMp4Extensions()}
        ></cx-content-browser-format-dialog>`,
      );
      el.open({ asset: makeAsset({ extension: '.mp4' }), isFavorite: false, proxies: [makeProxy({ extension: null })] });
      await elementUpdated(el);
      expect(getProxySelector(el).canUseATS).to.equal(true);

      el.supportedExtensions = ['gif'];
      await elementUpdated(el);

      expect(getProxySelector(el).canUseATS).to.equal(false);
    });

    it('shows the no-options warning when the format list is empty', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog
          can-use-proxies
          can-custom-format
          .availableExtensions=${videoMp4Extensions()}
        ></cx-content-browser-format-dialog>`,
      );
      el.open({ asset: makeAsset({ extension: '.mp4' }), isFavorite: false, proxies: [] });
      await elementUpdated(el);
      const selector = getProxySelector(el);
      await elementUpdated(selector);

      expect(selector.shadowRoot!.querySelector('cx-icon[name="warning"]') !== null).to.equal(true);
    });

    const openAndReadSelectorText = async (proxiesFailed?: boolean) => {
      el.open({ asset: makeAsset(), isFavorite: false, proxies: [], proxiesFailed });
      await elementUpdated(el);
      const selector = getProxySelector(el);
      await elementUpdated(selector);

      return selector.shadowRoot!.textContent ?? '';
    };

    it('shows the error message, not the no-options warning, when the format request failed', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
      );

      const text = await openAndReadSelectorText(true);

      expect(text.includes('Something went wrong')).to.equal(true);
      expect(text.includes('no available options')).to.equal(false);
    });

    it('does not keep the error message for the next asset', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
      );
      await openAndReadSelectorText(true);
      el.hide();
      await elementUpdated(el);

      const text = await openAndReadSelectorText();

      expect(text.includes('no available options')).to.equal(true);
      expect(text.includes('Something went wrong')).to.equal(false);
    });
  });

  it('keeps an original-file proxy for an asset that has no extension of its own', async () => {
    // Regression, L-29Q5K0: digitized = 0 (e.g. a text fragment) — there is no file extension to test against
    // supported-extensions, so the proxy must not be filtered away, or the dialog falls through to "no
    // available options" and the host never gets a selection. Assets that DO have an unsupported extension are
    // still filtered (test above). Reported at
    // https://link.orangelogic.com/asset-management/2P7YOHEHMD263?DetailTab=Overview&Anchor=2P7YOL7KIP92
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        supported-extensions="gif"
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({ extension: '' }),
      isFavorite: false,
      proxies: [
        makeProxy({
          extension: null,
          id: 'p-raw',
          proxyLabel: 'Raw',
          proxyName: 'RAW',
        }),
      ],
    });
    await elementUpdated(el);

    expect(getProxySelector(el).items.map((item) => item.id)).to.deep.equal(['p-raw']);

    const p = oneEvent(el, 'cx-content-browser-format-dialog-proxy-confirm');
    (el.shadowRoot!.querySelector(
      '.content-browser-format__footer__button',
    ) as HTMLElement).click();
    const ev = await p;
    expect(ev.detail.proxyPreference).to.equal('RAW');
  });

  it('shows custom format footer and restores proxy footer after cancel', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        can-custom-format
        .availableExtensions=${videoMp4Extensions()}
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({ extension: '.mp4' }),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    setAssetLinkFormatStub(el, {});
    dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
    await elementUpdated(el);

    let footerButtons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
    expect(footerButtons.length).to.equal(2);

    (footerButtons[0] as HTMLElement).click();
    await elementUpdated(el);

    footerButtons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
    expect(footerButtons.length).to.equal(1);
  });

  it('cancel without prior confirm restores the proxy selected before entering custom format', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        can-custom-format
        .availableExtensions=${videoMp4Extensions()}
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({ extension: '.mp4' }),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    const proxyBeforeCustomFormat = el.selectedProxy;

    setAssetLinkFormatStub(el, {});
    dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
    await elementUpdated(el);

    const footerButtons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
    (footerButtons[0] as HTMLElement).click();
    await elementUpdated(el);

    expect(el.selectedProxy).to.equal(proxyBeforeCustomFormat);
  });

  it('cancel without prior confirm and no proxy selected before custom format resets selectedProxy to empty', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        can-custom-format
        .availableExtensions=${videoMp4Extensions()}
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({ extension: '.mp4' }),
      isFavorite: false,
      proxies: [],
    });
    await elementUpdated(el);

    setAssetLinkFormatStub(el, {});
    dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
    await elementUpdated(el);

    const footerButtons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
    (footerButtons[0] as HTMLElement).click();
    await elementUpdated(el);

    expect(el.selectedProxy).to.equal('');
  });

  it('cancel after confirm preserves selectedProxy as custom format', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        can-custom-format
        .availableExtensions=${videoMp4Extensions()}
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({ extension: '.mp4' }),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    el.confirmedFormat = { extension: '.webm', height: 480, width: 640 };
    el.confirmedTransformations = [{ key: TransformationAction.Resize, value: { width: 100 } }];

    setAssetLinkFormatStub(el, {});
    dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
    await elementUpdated(el);

    const footerButtons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
    (footerButtons[0] as HTMLElement).click();
    await elementUpdated(el);

    expect(el.selectedProxy).to.equal(CUSTOM_FORMAT_VALUE);
    expect(el.confirmedFormat).to.deep.equal({ extension: '.webm', height: 480, width: 640 });
  });

  it('Done saves confirmedFormat and confirmedTransformations from assetLinkFormat', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        can-custom-format
        .availableExtensions=${videoMp4Extensions()}
      ></cx-content-browser-format-dialog>`,
    );
    const transformations = [{ key: TransformationAction.Resize, value: { width: 640 } }];
    el.open({
      asset: makeAsset({ extension: '.mp4' }),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    setAssetLinkFormatStub(el, {
      selectedFormat: { extension: '.webm', height: 480, width: 640 },
      transformations,
    });

    dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
    await elementUpdated(el);

    const footerButtons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
    (footerButtons[1] as HTMLElement).click();
    await elementUpdated(el);

    expect(el.confirmedFormat).to.deep.equal({ extension: '.webm', height: 480, width: 640 });
    expect(el.confirmedTransformations).to.deep.equal(transformations);
    expect(el.showCustomFormat).to.be.false;
    expect(el.selectedProxy).to.equal(CUSTOM_FORMAT_VALUE);
  });

  it('proxy selector reflects confirmedFormat as custom-width, custom-height, custom-extension', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-use-proxies></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset(),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    el.confirmedFormat = { extension: '.webm', height: 480, width: 640 };
    el.selectedProxy = CUSTOM_FORMAT_VALUE;
    await elementUpdated(el);

    const selector = getProxySelector(el);
    expect(selector.getAttribute('custom-extension')).to.equal('.webm');
    expect(selector.getAttribute('custom-height')).to.equal('480');
    expect(selector.getAttribute('custom-width')).to.equal('640');
  });

  it('emits cx-content-browser-format-dialog-format-confirm after custom format done and insert', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        can-custom-format
        .availableExtensions=${videoMp4Extensions()}
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset({ extension: '.mp4' }),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    setAssetLinkFormatStub(el, {
      selectedFormat: { extension: '.webm', height: 480, width: 640 },
      transformations: [],
    });
    dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
    await elementUpdated(el);

    const footerButtons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
    (footerButtons[1] as HTMLElement).click();
    await elementUpdated(el);

    const insert = el.shadowRoot!.querySelector(
      '.content-browser-format__footer__button',
    ) as HTMLElement;
    const p = oneEvent(el, 'cx-content-browser-format-dialog-format-confirm');
    insert.click();
    const ev = await p;
    expect(ev.detail.asset.id).to.equal('asset-1');
    expect(ev.detail.transformedAssetMetadata?.isCustomFormat).to.equal(true);
  });

  it('confirms immediately after custom format Done in opt-in mode', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(html`
      <cx-content-browser-format-dialog
        can-use-proxies
        can-custom-format
        confirm-on-format-select
        .availableExtensions=${videoMp4Extensions()}
      ></cx-content-browser-format-dialog>
    `);
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [makeProxy()] });
    await elementUpdated(el);
    setAssetLinkFormatStub(el, {
      selectedFormat: { extension: '.webm', height: 480, width: 640 },
      transformations: [],
    });
    dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
    await elementUpdated(el);

    const p = oneEvent(el, 'cx-content-browser-format-dialog-format-confirm');
    const footerButtons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
    (footerButtons[1] as HTMLElement).click();
    const ev = await p;

    expect(ev.detail.transformedAssetMetadata).to.deep.include({
      extension: '.webm',
      height: 480,
      isCustomFormat: true,
      width: 640,
    });
  });

  it('disables insert when disabledConfirm is set', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog
        can-use-proxies
        disabled-confirm
      ></cx-content-browser-format-dialog>`,
    );
    el.open({
      asset: makeAsset(),
      isFavorite: false,
      proxies: [makeProxy()],
    });
    await elementUpdated(el);

    const insert = el.shadowRoot!.querySelector('.content-browser-format__footer__button');
    expect(insert).to.exist;
    expect(insert!.hasAttribute('disabled')).to.be.true;
  });

  describe('shouldAppendAutoExtension (can-use-ats on proxy selector)', () => {
    it('canUseATS is false when asset is missing', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog
          can-use-proxies
          can-custom-format
          auto-extension="webm"
          supported-extensions="webm"
          .availableExtensions=${allEmptyExtensions()}
        ></cx-content-browser-format-dialog>`,
      );
      await elementUpdated(el);
      expect(el.asset).to.be.undefined;

      const canUseATS = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(el),
        'canUseATS',
      )?.get?.call(el);

      expect(canUseATS).to.equal(false);
    });

    it('enables can-use-ats when autoExtension is non-empty and listed in supportedExtensions', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog
          can-use-proxies
          can-custom-format
          auto-extension="webm"
          supported-extensions="webm"
          .availableExtensions=${allEmptyExtensions()}
        ></cx-content-browser-format-dialog>`,
      );
      el.open({
        asset: makeAsset({ extension: 'webm' }),
        isFavorite: false,
        proxies: [makeProxy()],
      });
      await elementUpdated(el);

      expect(getProxySelector(el).canUseATS).to.equal(true);
    });

    it('disables can-use-ats when autoExtension is not in supportedExtensions (automatic row filtered out)', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog
          can-use-proxies
          can-custom-format
          auto-extension="webm"
          supported-extensions="mp4"
          .availableExtensions=${allEmptyExtensions()}
        ></cx-content-browser-format-dialog>`,
      );
      el.open({
        asset: makeAsset({ extension: 'webm' }),
        isFavorite: false,
        proxies: [makeProxy()],
      });
      await elementUpdated(el);

      expect(getProxySelector(el).canUseATS).to.equal(false);
    });

    it('disables can-use-ats when autoExtension is empty even if supportedExtensions lists that extension', async () => {
      el = await fixture<CxContentBrowserFormatDialog>(
        html`<cx-content-browser-format-dialog
          can-use-proxies
          can-custom-format
          supported-extensions="webm"
          .availableExtensions=${allEmptyExtensions()}
        ></cx-content-browser-format-dialog>`,
      );
      el.open({
        asset: makeAsset({ extension: 'webm' }),
        isFavorite: false,
        proxies: [makeProxy()],
      });
      await elementUpdated(el);

      expect(getProxySelector(el).canUseATS).to.equal(false);
    });
  });

  it('applies setVersionHistory and setIsFavorite without throwing', async () => {
    el.setVersionHistory([]);
    el.setIsFavorite(true);
    await elementUpdated(el);
    expect(el.loadingFavorites).to.equal(false);
  });

  it('setIsAssetPinned updates isAssetPinned and clears loadingPinAsset', async () => {
    el = await fixture<CxContentBrowserFormatDialog>(
      html`<cx-content-browser-format-dialog can-pin-asset loading-pin-asset></cx-content-browser-format-dialog>`,
    );
    el.open({ asset: makeAsset(), isFavorite: false, isAssetPinned: false, proxies: [] });
    await elementUpdated(el);
    expect(el.loadingPinAsset).to.be.true;

    el.setIsAssetPinned(true);
    await elementUpdated(el);

    expect(el.isAssetPinned).to.be.true;
    expect(el.loadingPinAsset).to.be.false;
  });

  it('open() defaults isAssetPinned to false when omitted', async () => {
    el.open({ asset: makeAsset(), isFavorite: false, proxies: [] });
    await elementUpdated(el);

    expect(el.isAssetPinned).to.be.false;
  });

  describe('mapFormatConfirmPayload', () => {
    it('uses empty extension and transformations when assetLinkFormat is missing', async () => {
      setAssetLinkFormatStub(el, null);
      const asset = makeAsset();
      const p = el.mapFormatConfirmPayload(asset);

      expect(p.asset).to.equal(asset);
      expect(p.extension).to.equal('');
      expect(p.transformations).to.deep.equal([]);
      expect(p.transformedAssetMetadata).to.deep.equal({
        extension: null,
        height: null,
        isCustomFormat: true,
        permanentLink: null,
        width: null,
      });
      expect(p.parameters).to.be.undefined;
      expect(p.proxyPreference).to.equal('');
      expect(p.sourceProxyMetadata).to.deep.equal({
        cdnName: null,
        extension: null,
        height: null,
        isCustomFormat: null,
        permanentLink: null,
        proxyLabel: null,
        proxyName: null,
        width: null,
      });
    });

    it('maps confirmed format fields, non-TRX sourceProxyMetadata, and omits parameters when tracking is off', async () => {
      const transformations = [{ key: TransformationAction.Resize, value: { width: 100 } }];
      el.confirmedFormat = { extension: '.webm', height: 480, width: 640 };
      el.confirmedTransformations = transformations;
      el.enabledTracking = false;
      await elementUpdated(el);
      const asset = makeAsset();
      const proxy = makeProxy({
        extension: '.proxy-ext',
        formatHeight: 720,
        formatWidth: 1280,
        proxyName: 'HD_PROXY',
      });
      const p = el.mapFormatConfirmPayload(asset, proxy);

      expect(p.extension).to.equal('.webm');
      expect(p.transformations).to.deep.equal(transformations);
      expect(p.proxyPreference).to.equal('HD_PROXY');
      expect(p.parameters).to.be.undefined;
      expect(p.sourceProxyMetadata).to.deep.equal({
        cdnName: 'Edge',
        extension: '.proxy-ext',
        height: 720,
        isCustomFormat: null,
        permanentLink: 'https://cdn.example/p.mp4',
        proxyLabel: 'HD',
        proxyName: 'HD_PROXY',
        width: 1280,
      });
      expect(p.transformedAssetMetadata).to.deep.equal({
        extension: '.webm',
        height: 480,
        isCustomFormat: true,
        permanentLink: null,
        width: 640,
      });
    });

    it('includes tracking parameters when enabledTracking is true', async () => {
      setAssetLinkFormatStub(el, { selectedFormat: {}, transformations: [] });
      el.enabledTracking = true;
      el.trackingParameters = [{ key: 'utm', value: 'camp' }];
      await elementUpdated(el);
      const p = el.mapFormatConfirmPayload(makeAsset(), makeProxy());

      expect(p.parameters).to.deep.equal([{ key: 'utm', value: 'camp' }]);
    });

    it('uses asset extension and dimensions in sourceProxyMetadata for TRX proxy', async () => {
      setAssetLinkFormatStub(el, null);
      const asset = makeAsset({
        extension: '.mov',
        height: '1080',
        width: '1920',
      });
      const proxy = makeProxy({
        extension: '.mp4',
        formatHeight: 360,
        formatWidth: 640,
        proxyName: 'TRX',
      });
      const p = el.mapFormatConfirmPayload(asset, proxy);

      expect(p.proxyPreference).to.equal('TRX');
      expect(p.sourceProxyMetadata.extension).to.equal('.mov');
      expect(p.sourceProxyMetadata.height).to.equal(1080);
      expect(p.sourceProxyMetadata.width).to.equal(1920);
    });
  });

  describe('mapProxyConfirmPayload', () => {
    it('uses asset-only fields when selectedProxy is omitted', async () => {
      el.enabledTracking = false;
      el.selectedProxy = '';
      await elementUpdated(el);
      const asset = makeAsset({ extension: '.avi' });
      const p = el.mapProxyConfirmPayload(asset);

      expect(p.asset).to.equal(asset);
      expect(p.extension).to.equal('.avi');
      expect(p.proxyPreference).to.equal('');
      expect(p.permanentLink).to.be.undefined;
      expect(p.useRepresentative).to.be.false;
      expect(p.parameters).to.be.undefined;
      expect(p.selectedProxyMetadata).to.deep.equal({
        cdnName: null,
        extension: null,
        height: null,
        isCustomFormat: false,
        permanentLink: null,
        proxyLabel: null,
        proxyName: null,
        width: null,
      });
    });

    it('maps non-TRX proxy including permanentLink', async () => {
      el.selectedProxy = 'proxy-1';
      await elementUpdated(el);
      const proxy = makeProxy({ permanentLink: 'https://perm.example/link' });
      const p = el.mapProxyConfirmPayload(makeAsset(), proxy);

      expect(p.extension).to.equal('.mp4');
      expect(p.permanentLink).to.equal('https://perm.example/link');
      expect(p.proxyPreference).to.equal('HD_PROXY');
      expect(p.selectedProxyMetadata.extension).to.equal('.mp4');
      expect(p.selectedProxyMetadata.height).to.equal(720);
      expect(p.selectedProxyMetadata.width).to.equal(1280);
      expect(p.useRepresentative).to.be.false;
    });

    it('omits top-level permanentLink when proxy permanentLink is null', async () => {
      const proxy = makeProxy({ permanentLink: null });
      const p = el.mapProxyConfirmPayload(makeAsset(), proxy);

      expect(p.permanentLink).to.be.undefined;
      expect(p.selectedProxyMetadata.permanentLink).to.be.null;
    });

    it('uses asset extension when proxy extension is null and non-TRX metadata extension is null', async () => {
      const proxy = makeProxy({ extension: null });
      const p = el.mapProxyConfirmPayload(makeAsset({ extension: '.src' }), proxy);

      expect(p.extension).to.equal('.src');
      expect(p.selectedProxyMetadata.extension).to.be.null;
    });

    it('uses asset dimensions in selectedProxyMetadata for TRX proxy', async () => {
      const asset = makeAsset({ extension: '.mov', height: '480', width: '854' });
      const proxy = makeProxy({
        extension: '.mp4',
        formatHeight: 1080,
        formatWidth: 1920,
        proxyName: 'TRX',
      });
      const p = el.mapProxyConfirmPayload(asset, proxy);

      expect(p.selectedProxyMetadata.extension).to.equal('.mov');
      expect(p.selectedProxyMetadata.height).to.equal(480);
      expect(p.selectedProxyMetadata.width).to.equal(854);
    });

    it('parses missing asset height and width as zero for TRX metadata', async () => {
      const asset = makeAsset({ extension: '.mov' });
      delete asset.height;
      delete asset.width;
      const proxy = makeProxy({ proxyName: 'TRX' });
      const p = el.mapProxyConfirmPayload(asset, proxy);

      expect(p.selectedProxyMetadata.height).to.equal(0);
      expect(p.selectedProxyMetadata.width).to.equal(0);
    });

    it('sets useRepresentative when selectedProxy state is use-representative', async () => {
      el.selectedProxy = USE_REPRESENTATIVE_VALUE;
      await elementUpdated(el);
      const p = el.mapProxyConfirmPayload(makeAsset(), makeProxy());

      expect(p.useRepresentative).to.be.true;
    });

    it('includes tracking parameters when enabledTracking is true', async () => {
      el.enabledTracking = true;
      el.trackingParameters = [{ key: 'src', value: 'news' }];
      await elementUpdated(el);
      const p = el.mapProxyConfirmPayload(makeAsset(), makeProxy());

      expect(p.parameters).to.deep.equal([{ key: 'src', value: 'news' }]);
    });
  });

  describe('auto-select-format', () => {
    /**
     * Shape taken from a live text fragment (L-29Q5K0): no file, so no extension, no rendition and
     * no preview, and the only proxy on offer is the original.
     */
    function makeFragment(overrides: Partial<Asset> = {}) {
      return makeAsset({
        docType: MediaType.Multimedia,
        extension: '',
        imageUrl: '',
        previewUrl: '',
        ...overrides,
      } as Partial<Asset>);
    }

    function makeOriginalProxy() {
      return makeProxy({ extension: null, id: 'trx', proxyLabel: 'Original', proxyName: 'TRX' });
    }

    function makeWebProxy() {
      return makeProxy({ extension: null, id: 'web', proxyLabel: 'Web ready', proxyName: 'WEB' });
    }

    async function makeDialog(autoSelectFormat: boolean | string) {
      const dialog = await fixture<CxContentBrowserFormatDialog>(html`
        <cx-content-browser-format-dialog
          .availableExtensions=${allEmptyExtensions()}
          .autoSelectFormat=${autoSelectFormat}
          ?can-use-proxies=${true}
        ></cx-content-browser-format-dialog>
      `);
      await elementUpdated(dialog);

      return dialog;
    }

    function countConfirms(dialog: CxContentBrowserFormatDialog) {
      const seen = { count: 0, proxyName: '' };
      dialog.addEventListener('cx-content-browser-format-dialog-proxy-confirm', (event) => {
        seen.count += 1;
        seen.proxyName = (event as CustomEvent).detail?.proxyPreference ?? '';
      });

      return seen;
    }

    describe('revealed after a failed insert', () => {
      /**
       * `open()` resolves the host's format, but the proxies watcher runs on the next update and
       * resets `selectedProxy` to the first filtered proxy. A revealed dialog would then offer TRX
       * to a host that asked for WEB, and the retry would insert the wrong format.
       */
      it('retries with the format the host asked for, not the first one', async () => {
        const dialog = await makeDialog('WEB');
        const seen = countConfirms(dialog);

        dialog.open({
          asset: makeFragment(),
          isFavorite: false,
          proxies: [makeOriginalProxy(), makeWebProxy()],
        });
        // Let the proxies watcher run, which is what resets the selection.
        await elementUpdated(dialog);

        expect(seen.proxyName).to.equal('WEB');

        dialog.revealAfterAutoConfirm();
        await elementUpdated(dialog);
        invokeHandleProxyConfirm(dialog);

        expect(getInnerDialog(dialog)).to.have.attribute('open');
        expect(seen.count).to.equal(2);
        expect(seen.proxyName).to.equal('WEB');
      });
    });

    describe('false — the default', () => {
      it('opens the dialog as before', async () => {
        const dialog = await makeDialog(false);
        const seen = countConfirms(dialog);

        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.have.attribute('open');
        expect(seen.count).to.equal(0);
      });

      it('opens the dialog even for an asset that offers only one format', async () => {
        const dialog = await makeDialog(false);
        const seen = countConfirms(dialog);

        // The previous heuristic skipped this case on its own. It is opt-in now, so a host that
        // sets nothing gets the stock behaviour back.
        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.have.attribute('open');
        expect(seen.count).to.equal(0);
      });
    });

    describe('true — take the first format', () => {
      it('inserts with the first format without showing the dialog', async () => {
        const dialog = await makeDialog(true);
        const seen = countConfirms(dialog);

        dialog.open({
          asset: makeFragment(),
          isFavorite: false,
          proxies: [makeOriginalProxy(), makeWebProxy()],
        });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.not.have.attribute('open');
        expect(seen.count).to.equal(1);
        expect(seen.proxyName).to.equal('TRX');
      });

      it('skips the dialog for an asset that has a preview and several formats', async () => {
        const dialog = await makeDialog(true);
        const seen = countConfirms(dialog);

        // The flag is an explicit instruction, not a guess about the asset: unlike the heuristic it
        // replaces, a preview or a second format no longer brings the dialog back.
        dialog.open({
          asset: makeFragment({ previewUrl: 'https://example.com/preview.jpg' } as Partial<Asset>),
          isFavorite: false,
          proxies: [makeOriginalProxy(), makeWebProxy()],
        });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.not.have.attribute('open');
        expect(seen.count).to.equal(1);
      });

      it('skips the dialog even when an ATS custom format is reachable', async () => {
        const dialog = await fixture<CxContentBrowserFormatDialog>(html`
          <cx-content-browser-format-dialog
            .availableExtensions=${videoMp4Extensions()}
            .supportedExtensions=${['mp4']}
            .autoSelectFormat=${true}
            ?can-custom-format=${true}
            ?can-use-proxies=${true}
          ></cx-content-browser-format-dialog>
        `);
        await elementUpdated(dialog);
        const seen = countConfirms(dialog);

        dialog.open({
          asset: makeFragment({ docType: MediaType.Video, extension: '.mp4' } as Partial<Asset>),
          isFavorite: false,
          proxies: [makeOriginalProxy()],
        });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.not.have.attribute('open');
        expect(seen.count).to.equal(1);
      });

      it('inserts straight away with tracking enabled, since there is no link to decorate', async () => {
        const dialog = await fixture<CxContentBrowserFormatDialog>(html`
          <cx-content-browser-format-dialog
            .availableExtensions=${allEmptyExtensions()}
            .autoSelectFormat=${true}
            ?can-track=${true}
            ?can-use-proxies=${true}
          ></cx-content-browser-format-dialog>
        `);
        await elementUpdated(dialog);
        const seen = countConfirms(dialog);

        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.not.have.attribute('open');
        expect(seen.count).to.equal(1);
      });

      it('opens the dialog when no format is on offer, rather than confirming nothing', async () => {
        const dialog = await makeDialog(true);
        const seen = countConfirms(dialog);

        // Zero proxies would make handleProxyConfirm a silent no-op, so the click has to land
        // somewhere. This is also the shape apiGetAvailableProxies returns from its catch.
        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [] });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.have.attribute('open');
        expect(seen.count).to.equal(0);
      });

      it('inserts with the proxy picker switched off, where the original is the only outcome', async () => {
        const dialog = await fixture<CxContentBrowserFormatDialog>(html`
          <cx-content-browser-format-dialog
            .availableExtensions=${allEmptyExtensions()}
            .autoSelectFormat=${true}
          ></cx-content-browser-format-dialog>
        `);
        await elementUpdated(dialog);
        const seen = countConfirms(dialog);

        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [] });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.not.have.attribute('open');
        expect(seen.count).to.equal(1);
      });
    });

    describe('a format name', () => {
      it('inserts with the named format rather than the first one', async () => {
        const dialog = await makeDialog('WEB');
        const seen = countConfirms(dialog);

        dialog.open({
          asset: makeFragment(),
          isFavorite: false,
          proxies: [makeOriginalProxy(), makeWebProxy()],
        });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.not.have.attribute('open');
        expect(seen.count).to.equal(1);
        expect(seen.proxyName).to.equal('WEB');
      });

      it('matches the name case-insensitively', async () => {
        const dialog = await makeDialog('web');
        const seen = countConfirms(dialog);

        dialog.open({
          asset: makeFragment(),
          isFavorite: false,
          proxies: [makeOriginalProxy(), makeWebProxy()],
        });
        await elementUpdated(dialog);

        expect(seen.proxyName).to.equal('WEB');
      });

      it('matches the label the picker shows, not just the proxy name', async () => {
        const dialog = await makeDialog('web ready');
        const seen = countConfirms(dialog);

        dialog.open({
          asset: makeFragment(),
          isFavorite: false,
          proxies: [makeOriginalProxy(), makeWebProxy()],
        });
        await elementUpdated(dialog);

        expect(seen.proxyName).to.equal('WEB');
      });

      it('opens the dialog when the named format is not on offer', async () => {
        const dialog = await makeDialog('PRINT');
        const seen = countConfirms(dialog);

        // A stale or mistyped name degrades to the picker rather than inserting something the host
        // did not ask for.
        dialog.open({
          asset: makeFragment(),
          isFavorite: false,
          proxies: [makeOriginalProxy(), makeWebProxy()],
        });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.have.attribute('open');
        expect(seen.count).to.equal(0);
      });

      it('opens the dialog when the named format was filtered out for this asset', async () => {
        const dialog = await makeDialog('TRX');
        const seen = countConfirms(dialog);

        // filterProxies drops the original-file proxy when the asset's own extension is not
        // supported, so a name can be valid in general and absent here.
        dialog.open({
          asset: makeFragment({ extension: '.xyz' } as Partial<Asset>),
          isFavorite: false,
          proxies: [makeOriginalProxy()],
        });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.have.attribute('open');
        expect(seen.count).to.equal(0);
      });

      it('treats a blank name as off rather than as a match', async () => {
        const dialog = await makeDialog('   ');
        const seen = countConfirms(dialog);

        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        await elementUpdated(dialog);

        expect(getInnerDialog(dialog)).to.have.attribute('open');
        expect(seen.count).to.equal(0);
      });
    });

    describe('guards that hold whatever the flag says', () => {
      it('does not insert behind disabledConfirm, which exists to prevent exactly that', async () => {
        const dialog = await fixture<CxContentBrowserFormatDialog>(html`
          <cx-content-browser-format-dialog
            .availableExtensions=${allEmptyExtensions()}
            .autoSelectFormat=${true}
            ?can-use-proxies=${true}
            ?disabled-confirm=${true}
          ></cx-content-browser-format-dialog>
        `);
        await elementUpdated(dialog);
        const seen = countConfirms(dialog);

        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        await elementUpdated(dialog);

        expect(seen.count).to.equal(0);
      });

      it('hands the asset over once when it is picked twice in quick succession', async () => {
        const dialog = await makeDialog(true);
        const seen = countConfirms(dialog);

        // No dialog means no confirm button to disable, so open() has to serialise this itself.
        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        await elementUpdated(dialog);

        expect(seen.count).to.equal(1);
      });

      it('reports that no dialog is on screen after an auto-confirm', async () => {
        const dialog = await makeDialog(true);

        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        await elementUpdated(dialog);
        expect(dialog.isDialogOpen).to.be.false;

        // The host uses this to decide whether a failed insert has anywhere to report into.
        dialog.hide();
        dialog.autoSelectFormat = false;
        await elementUpdated(dialog);
        dialog.open({ asset: makeFragment(), isFavorite: false, proxies: [makeOriginalProxy()] });
        await elementUpdated(dialog);
        expect(dialog.isDialogOpen).to.be.true;
      });

      it('refuses to dismiss while an insert is in flight', async () => {
        const dialog = await makeDialog(false);
        dialog.open({
          asset: makeFragment({ previewUrl: 'https://example.com/p.jpg' } as Partial<Asset>),
          isFavorite: false,
          proxies: [makeOriginalProxy()],
        });
        await elementUpdated(dialog);
        dialog.setLoadingConfirm(true);
        await elementUpdated(dialog);

        // The request is already out and its closure still holds the asset; dismissing here would
        // hand over an asset the user cancelled, and the host blocks selections until it settles.
        const prevented = !getInnerDialog(dialog).dispatchEvent(
          new CustomEvent('cx-request-close', { bubbles: true, cancelable: true, composed: true, detail: { source: 'keyboard' } }),
        );

        expect(prevented).to.be.true;

        // Without this the dialog could not have closed yet either way, so the assertion below
        // would pass with the guard removed.
        await elementUpdated(dialog);
        expect(getInnerDialog(dialog)).to.have.attribute('open');
      });

      it('shows the insert as pending while the dialog is held open', async () => {
        // With proxies off this is the button that renders, and it used to bind `loadingProxies`,
        // which nothing in the SDK ever sets — so the dialog was held with no visible progress.
        const dialog = await fixture<CxContentBrowserFormatDialog>(html`
          <cx-content-browser-format-dialog
            .availableExtensions=${allEmptyExtensions()}
          ></cx-content-browser-format-dialog>
        `);
        await elementUpdated(dialog);
        dialog.open({
          asset: makeFragment({ previewUrl: 'https://example.com/p.jpg' } as Partial<Asset>),
          isFavorite: false,
          proxies: [makeOriginalProxy()],
        });
        await elementUpdated(dialog);

        // hasAttribute rather than the chai-dom matcher: a failing `to.have.attribute` on a design
        // system element wedges the runner instead of reporting, which hides the regression.
        const button = dialog.shadowRoot!.querySelector('.content-browser-format__footer__button')!;
        expect(button.hasAttribute('loading')).to.be.false;

        dialog.setLoadingConfirm(true);
        await elementUpdated(dialog);
        expect(button.hasAttribute('loading')).to.be.true;

        dialog.setLoadingConfirm(false);
        await elementUpdated(dialog);
        expect(button.hasAttribute('loading')).to.be.false;
      });

      it('allows dismissal once no insert is outstanding', async () => {
        const dialog = await makeDialog(false);
        dialog.open({
          asset: makeFragment({ previewUrl: 'https://example.com/p.jpg' } as Partial<Asset>),
          isFavorite: false,
          proxies: [makeOriginalProxy()],
        });
        await elementUpdated(dialog);

        const prevented = !getInnerDialog(dialog).dispatchEvent(
          new CustomEvent('cx-request-close', { bubbles: true, cancelable: true, composed: true, detail: { source: 'keyboard' } }),
        );

        expect(prevented).to.be.false;
      });
    });

    describe('the attribute form, which is how React 19 sets it', () => {
      async function openWithAttribute(value: string | null) {
        const dialog = await fixture<CxContentBrowserFormatDialog>(html`
          <cx-content-browser-format-dialog
            .availableExtensions=${allEmptyExtensions()}
            ?can-use-proxies=${true}
          ></cx-content-browser-format-dialog>
        `);
        if (value === null) {
          dialog.removeAttribute('auto-select-format');
        } else {
          dialog.setAttribute('auto-select-format', value);
        }
        await elementUpdated(dialog);

        return dialog;
      }

      it('reads "false" as off, not as a format named false', async () => {
        const dialog = await openWithAttribute('false');

        expect(dialog.autoSelectFormat).to.equal(false);
      });

      it('reads "true" as the first-format shortcut', async () => {
        const dialog = await openWithAttribute('true');

        expect(dialog.autoSelectFormat).to.equal(true);
      });

      it('reads any other value as a format name', async () => {
        const dialog = await openWithAttribute('WEB');

        expect(dialog.autoSelectFormat).to.equal('WEB');
      });
    });
  });
  it('does not start the format editor for an image preview', async () => {
    const asset = makeAsset({
      docType: MediaType.Image,
      extension: '.jpg',
      originalUrl: 'https://example.com/i.jpg',
    });

    el.open({ asset, isFavorite: false, proxies: [] });
    await elementUpdated(el);

    expect(el.shadowRoot!.querySelector('cx-asset-link-format') === null).to.be.true;
  });

  it('does not render cx-asset-link-format in simple-pick mode', async () => {
    const asset = makeAsset({
      docType: MediaType.Image,
      extension: '.jpg',
      originalUrl: 'https://example.com/i.jpg',
    });

    el.simplePick = true;
    el.open({ asset, isFavorite: false, proxies: [] });
    await elementUpdated(el);

    // cx-asset-link-format requests transformasset as soon as it is in the DOM, so it must be absent
    // rather than hidden -- display:none would still cost the transformation request on every pick.
    expect(el.shadowRoot!.querySelector('cx-asset-link-format')).to.be.null;
  });


  it('previews an image with the plain previewer instead of the cropper in simple-pick mode', async () => {
    const asset = makeAsset({
      docType: MediaType.Image,
      extension: '.jpg',
      imageUrl: 'https://example.com/large-size-preview.jpg',
      originalUrl: 'https://example.com/i.jpg',
    });

    el.simplePick = true;
    el.open({ asset, isFavorite: false, proxies: [] });
    await elementUpdated(el);

    // cx-cropper is filled by cx-asset-link-format, which simple-pick does not render, so a cropper
    // here would show a spinner and never resolve to an image.
    expect(el.shadowRoot!.querySelector('#cropper')).to.be.null;

    const preview = el.shadowRoot!.querySelector('cx-content-browser-asset-preview');
    expect(preview).to.exist;
    expect(preview!.getAttribute('image-url')).to.equal(asset.imageUrl);
  });

  describe('custom format panel modes and parts (Cortex parameters)', () => {
    const imageAsset = () => makeAsset({
      docType: MediaType.Image,
      extension: '.jpg',
      originalUrl: 'https://example.com/i.jpg',
    });

    const getLinkFormat = (dialog: CxContentBrowserFormatDialog) => dialog.shadowRoot!.querySelector(
      'cx-asset-link-format',
    ) as CxAssetLinkFormat;

    // The panel mounts only for Custom Format (useCropper), so open it the way a user does.
    const openImage = async () => {
      el.canUseProxies = true;
      el.canCustomFormat = true;
      el.open({ asset: imageAsset(), isFavorite: false, proxies: [makeProxy({ extension: '.jpg' })] });
      await elementUpdated(el);
      dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
      await elementUpdated(el);

      return getLinkFormat(el);
    };

    it('passes the given crop and focus modes', async () => {
      const cropModes = [{ label: 'Freeform', value: 'free' }, { label: 'Square (1:1)', value: '1:1' }];
      const focusModes = [{ label: 'Center focus', value: 'center' }];
      el.cropModes = cropModes;
      el.focusModes = focusModes;

      const linkFormat = await openImage();

      expect(linkFormat.cropModes).to.deep.equal(cropModes);
      expect(linkFormat.focusModes).to.deep.equal(focusModes);
    });

    [undefined, []].forEach((modes) => {
      it(`falls back to the built-in modes when the modes are ${modes ? 'empty' : 'unset'}`, async () => {
        el.cropModes = modes;
        el.focusModes = modes;

        const linkFormat = await openImage();

        expect(linkFormat.cropModes.map((mode) => mode.value)).to.deep.equal(
          ['free', '16:9', '9:16', '4:3', '1:1', '3:2', '2:3'],
        );
        expect(linkFormat.cropModes[0].label).to.equal('Free');
        expect(linkFormat.focusModes.map((mode) => mode.value)).to.deep.equal(['manual', 'center']);
      });
    });

    it('passes the given parts', async () => {
      const parts = [AssetLinkFormatPart.Crop, AssetLinkFormatPart.Proxy];
      el.parts = parts;

      const linkFormat = await openImage();

      expect(linkFormat.parts).to.deep.equal(parts);
    });

    // Unset and empty both send `undefined`, which cx-asset-link-format reads as its default panels.
    [undefined, []].forEach((parts) => {
      it(`keeps the design system's default parts when parts are ${parts ? 'empty' : 'unset'}`, async () => {
        el.parts = parts;

        const linkFormat = await openImage();
        await linkFormat.updateComplete;

        expect(linkFormat.parts).to.deep.equal(
          (document.createElement('cx-asset-link-format') as CxAssetLinkFormat).parts,
        );
      });
    });

    it('goes back to the default parts when the parts are cleared on an open panel', async () => {
      el.parts = [AssetLinkFormatPart.Crop];
      await openImage();

      el.parts = undefined;
      await elementUpdated(el);
      const linkFormat = getLinkFormat(el);
      await linkFormat.updateComplete;

      expect(linkFormat.parts).to.deep.equal(
        (document.createElement('cx-asset-link-format') as CxAssetLinkFormat).parts,
      );
    });

    it('updates an open panel when the modes and parts arrive after open()', async () => {
      await openImage();

      const cropModes = [{ label: 'Square (1:1)', value: '1:1' }];
      const focusModes = [{ label: 'Center focus', value: 'center' }];
      const parts = [AssetLinkFormatPart.Rotate];
      el.cropModes = cropModes;
      el.focusModes = focusModes;
      el.parts = parts;
      await elementUpdated(el);

      const linkFormat = getLinkFormat(el);
      expect(linkFormat.cropModes).to.deep.equal(cropModes);
      expect(linkFormat.focusModes).to.deep.equal(focusModes);
      expect(linkFormat.parts).to.deep.equal(parts);
    });
  });

  describe('image preview lifecycle', () => {
    const imageAsset = () => makeAsset({
      docType: MediaType.Image,
      extension: '.jpg',
      height: '240',
      width: '320',
      imageUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="orange"/></svg>'),
    });

    beforeEach(async () => {
      el.canUseProxies = true;
      el.canCustomFormat = true;
      el.open({ asset: imageAsset(), isFavorite: false, proxies: [makeProxy({ extension: '.jpg' })] });
      await elementUpdated(el);
    });

    it('keeps the same preview node when a proxy or tracking selection changes', async () => {
      const preview = el.shadowRoot!.querySelector('cx-content-browser-asset-preview');
      expect(preview).to.exist;
      dispatchProxySelect(el, 'tracking');
      await elementUpdated(el);
      dispatchProxySelect(el, 'proxy-1');
      await elementUpdated(el);
      expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.equal(preview);
      expect(el.shadowRoot!.querySelector('cx-asset-link-format') === null).to.be.true;
    });

    it('mounts the cropper and editor together only for Custom Format', async () => {
      expect(el.shadowRoot!.querySelector('#cropper') === null).to.be.true;
      dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
      await elementUpdated(el);
      expect(el.shadowRoot!.querySelector('#cropper')).to.exist;
      expect(el.shadowRoot!.querySelector('cx-asset-link-format')).to.exist;
      expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview') === null).to.be.true;
    });

    it('returns to the original preview after an unconfirmed custom format is canceled', async () => {
      dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
      await elementUpdated(el);
      const buttons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
      (buttons[0] as HTMLElement).click();
      await elementUpdated(el);
      expect(el.selectedProxy).to.equal('proxy-1');
      expect(el.shadowRoot!.querySelector('#cropper') === null).to.be.true;
      expect(el.shadowRoot!.querySelector('cx-asset-link-format') === null).to.be.true;
      expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.exist;
    });

    it('preserves the custom preview on Done and removes it after a normal proxy selection', async () => {
      dispatchProxySelect(el, CUSTOM_FORMAT_VALUE);
      await elementUpdated(el);
      const cropper = el.shadowRoot!.querySelector('#cropper');
      const editor = el.shadowRoot!.querySelector('cx-asset-link-format');
      setAssetLinkFormatStub(el, { selectedFormat: { extension: '.jpg', height: 120, width: 160 } });
      const buttons = el.shadowRoot!.querySelectorAll('.content-browser-format__footer cx-button');
      (buttons[1] as HTMLElement).click();
      await elementUpdated(el);
      expect(el.showCustomFormat).to.be.false;
      expect(el.selectedProxy).to.equal(CUSTOM_FORMAT_VALUE);
      expect(el.shadowRoot!.querySelector('#cropper')).to.equal(cropper);
      expect(el.shadowRoot!.querySelector('cx-asset-link-format')).to.equal(editor);
      expect(el.confirmedFormat?.width).to.equal(160);
      dispatchProxySelect(el, 'proxy-1');
      await elementUpdated(el);
      expect(el.shadowRoot!.querySelector('#cropper') === null).to.be.true;
      expect(el.shadowRoot!.querySelector('cx-asset-link-format') === null).to.be.true;
      expect(el.shadowRoot!.querySelector('cx-content-browser-asset-preview')).to.exist;
    });
  });

});
