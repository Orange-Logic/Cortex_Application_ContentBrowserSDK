import { CSSResultGroup, html, nothing, PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { when } from 'lit/directives/when.js';
import _camelCase from 'lodash-es/camelCase';

import { toAssetLinkError } from '@/api/asset/asset';
import { GetAssetLinkResponse } from '@/api/asset/asset.types';
import CortexElement from '@/base/element';
import CxContentBrowserBrowser from '@/components/content-browser-browser/content-browser-browser';
import CxContentBrowserControlBar from '@/components/content-browser-control-bar/content-browser-control-bar';
import CxContentBrowserFormatDialog from '@/components/content-browser-format-dialog/content-browser-format-dialog';
import CxContentBrowserGrid from '@/components/content-browser-grid/content-browser-grid';
import CxContentBrowserHeader from '@/components/content-browser-header/content-browser-header';
import CxContentBrowserNoResult from '@/components/content-browser-no-result/content-browser-no-result';
import CxContentBrowserTable from '@/components/content-browser-table/content-browser-table';
import {
    CxContentBrowserControlBarSearchChangeEvent, CxContentBrowserControlFilterChangeEvent,
    CxContentBrowserControlSortOrderChangeEvent, CxContentBrowserControlViewChangeEvent,
    CxContentBrowserFormatDialogFavoriteChangeEvent, CxContentBrowserFormatDialogFormatConfirmEvent,
    CxContentBrowserFormatDialogPinAssetChangeEvent, CxContentBrowserFormatDialogProxyConfirmEvent,
    CxContentBrowserFormatDialogVersionHistoryOpenEvent,
    CxContentBrowserGridClickEvent, CxContentBrowserGridResizeEvent, CxContentBrowserTableColumnResizeEvent,
    CxResizeEvent, CxSelectionChangeEvent,
} from '@/events';
import componentStyles from '@/styles/component.styles';
import { FetchAndMergeAssetsController } from '@/tools/fetch-and-merge-assets';
import {
  type AutoSelectFormat, autoSelectFormatConverter, ChangeOption, ContentBrowserFormatDialogVariant,
  type ContentBrowserView, type CtaTextTransform, GridView, isAutoSelectFormatActive, OptionType,
  TABLE_VIEW, type TableColumn, type TableRowActionPosition, type TitleFallback, toFieldKey, toTableRowActionPosition,
  toTitleFallback,
} from '@/types/content-browser';
import { GetFolderRequest } from '@/types/folder';
import { safeInteger } from '@/utils/number';
import { readTableColumnWidths, writeTableColumnWidth } from '@/utils/table-column-widths';
import { watch } from '@/utils/watch';
import { resolveSiteSessionUrl, SITE_SESSION_EXPIRED_MESSAGE } from '@/utils/site-session';
import CxIcon from '@orangelogic/design-system/components/icon';
import CxButton from '@orangelogic/design-system/components/button';
import CxIconButton from '@orangelogic/design-system/components/icon-button';
import CxResizeObserver from '@orangelogic/design-system/components/resize-observer';
import CxSpace from '@orangelogic/design-system/components/space';
import CxTreeItem from '@orangelogic/design-system/components/tree-item';
import { customElement, LocalizeController } from '@orangelogic/design-system/utils';

import styles from './content-browser.styles';

import type { Asset, AssetLinkInfo, AssetTransformationInfo, GetAssetsRequest } from '@/types/asset';
export const COMPUTED_FIELDS = ['ScrubUrl', 'AllowATSLink'];
const MOBILE_WIDTH_THRESHOLD = 480;
const FORCE_OVERLAY_THRESHOLD = 650;
const PERSISTENT_DRAWER_WIDTH = 400;
const INITIAL_FOLDER_TIMEOUT_MS = 3000;

/** How many items one screen of a view holds: small tiles and table rows both fit far more than a large tile. */
function resolvePageSize(view: ContentBrowserView): number {
  switch (view) {
    case GridView.Large:
      return 15;
    case GridView.Small:
    case TABLE_VIEW:
      return 30;
    default:
      return 20;
  }
}

/** One array for the usual case, so the table sees no change when Cortex flags nothing. */
const NO_HIDDEN_FIELDS: string[] = [];

/**
 * The configured fields, spelled as configured, that Cortex flags as unreadable: the DAM does not
 * show a column the user cannot read. Cortex flags only the fields it gets, so the request keeps
 * each configured field.
 */
function findUnreadableColumnFields(columns: TableColumn[], unreadableFields: string[]): string[] {
  if (unreadableFields.length === 0) {
    return NO_HIDDEN_FIELDS;
  }

  const unreadable = new Set(unreadableFields.map(toFieldKey));

  return columns.map((column) => column.field).filter((field) => unreadable.has(toFieldKey(field)));
}

/**
 * @summary CxContentBrowser
 */
@customElement('cx-content-browser')
export default class CxContentBrowser extends CortexElement {
  static readonly styles: CSSResultGroup = [componentStyles, styles];

  static readonly dependencies = {
    'cx-button': CxButton,
    'cx-content-browser-browser': CxContentBrowserBrowser,
    'cx-content-browser-control-bar': CxContentBrowserControlBar,
    'cx-content-browser-format-dialog': CxContentBrowserFormatDialog,
    'cx-content-browser-grid': CxContentBrowserGrid,
    'cx-content-browser-header': CxContentBrowserHeader,
    'cx-content-browser-no-result': CxContentBrowserNoResult,
    'cx-content-browser-table': CxContentBrowserTable,
    'cx-icon': CxIcon,
    'cx-icon-button': CxIconButton,
    'cx-resize-observer': CxResizeObserver,
    'cx-space': CxSpace,
  };

  private readonly localize = new LocalizeController(this);

  @state() private retryingAuthentication = false;

  private async retryAuthentication() {
    if (this.retryingAuthentication) return;
    this.retryingAuthentication = true;
    try {
      await this.fetchAndMergeAssetsController?.retryAuthentication();
    } finally {
      this.retryingAuthentication = false;
    }
  }

  @query('cx-content-browser-format-dialog') formatDialog!: CxContentBrowserFormatDialog;

  @query('.content-browser__content') content!: HTMLDivElement;

  @property({ attribute: 'base-url', type: String })
  baseUrl = '';

  /**
   * Application name shown when no folder is selected.
   */
  @property({ attribute: 'application-name', type: String })
  applicationName = '';

  @property({
    attribute: 'available-doc-types',
    converter: {
      fromAttribute: (value: string) => value.split(' '),
      toAttribute: (value: string[]) => value.join(' '),
    },
    reflect: true,
    type: Array,
  })
  availableDocTypes: string[] = [
    'DO_DOCUMENTS.Image_DbBO.*',
    'DO_DOCUMENTS.Audio_DbBO.*',
    'DO_DOCUMENTS.Multimedia_DbBO.*',
    'DO_DOCUMENTS.Video_DbBO.*',
  ];

  @property({
    attribute: 'allowed-extensions',
    converter: {
      fromAttribute: (value: string) => value.split(' '),
      toAttribute: (value: string[]) => value.join(' '),
    },
    reflect: true,
    type: Array,
  })
  allowedExtensions: string[] = [];

  @property({
    attribute: 'allowed-folders',
    converter: {
      fromAttribute: (value: string) => value.split(' '),
      toAttribute: (value: string[]) => value.join(' '),
    },
    reflect: true,
    type: Array,
  })
  allowedFolders: string[] = [];

  @property({
    attribute: 'available-representative-subtypes',
    converter: {
      fromAttribute: (value: string) => value.split(' '),
      toAttribute: (value: string[]) => value.join(' '),
    },
    reflect: true,
    type: Array,
  })
  availableRepresentativeSubtypes: string[] = [];

  @property({ attribute: 'token', reflect: false, type: String })
  token = '';

  /**
   * Host OAuth token (`onRequestToken`), sent as a Bearer header.
   */
  @property({ attribute: 'bearer-token', reflect: false, type: String })
  bearerToken = '';

  @property({ attribute: 'show-collections', reflect: true, type: Boolean })
  showCollections = false;

  @property({ attribute: 'show-favorite-folder', reflect: true, type: Boolean })
  showFavoriteFolder = false;

  @property({ attribute: 'show-close-button', reflect: true, type: Boolean })
  showCloseButton = false;

  @property({ attribute: 'use-session', reflect: false, type: String })
  useSession = '';

  @property({ attribute: 'use-site-session', type: Boolean })
  useSiteSession = false;

  @property({ attribute: 'can-pin', reflect: true, type: Boolean })
  canPin = false;

  @property({ attribute: 'can-favorite', reflect: true, type: Boolean })
  canFavorite = false;

  /**
   * Whether to show the pin/unpin action for the selected asset in the format dialog.
   * Not to be confused with `can-pin`, which controls pinning the folder browser drawer open.
   */
  @property({ attribute: 'can-pin-asset', reflect: true, type: Boolean })
  canPinAsset = false;

  @property({ attribute: 'can-use-proxies', reflect: true, type: Boolean })
  canUseProxies = false;

  /**
   * Confirm as soon as the user chooses a format in the format dialog.
   * Off by default to preserve the existing explicit Insert step.
   */
  @property({ attribute: 'confirm-on-format-select', reflect: false, type: Boolean })
  confirmOnFormatSelect = false;

  /**
   * Host-level import behaviour; forwarded to the format dialog. See `AutoSelectFormat`.
   */
  @property({ attribute: 'auto-select-format', converter: autoSelectFormatConverter, reflect: false })
  autoSelectFormat: AutoSelectFormat = false;

  /**
   * Pick-only mode: no available-proxies lookup, no transformation on confirm. The preview popup
   * shows the asset's LargeSizePreview and confirming emits the asset straight to the host.
   * Implies `can-use-proxies=false`.
   */
  @property({ attribute: 'simple-pick', reflect: true, type: Boolean })
  simplePick = false;

  /**
   * Confirm asks GetAssetLink for the asset metadata and extra fields only, so Cortex creates no asset link.
   * For a host that needs fields such as `Document.RecordID`, not a URL: a link can be refused for a user
   * who can still read the asset.
   */
  @property({ attribute: 'skip-link-generation', reflect: true, type: Boolean })
  skipLinkGeneration = false;

  @property({ attribute: 'can-view-versions', reflect: true, type: Boolean })
  canViewVersions = false;

  @property({ attribute: 'can-track', reflect: true, type: Boolean })
  canTrack = false;

  @property({ attribute: 'can-logout', reflect: true, type: Boolean })
  canLogout = false;

  @property({ attribute: 'cta-text', type: String })
  ctaText = '';

  @property({ attribute: 'cta-text-transform', type: String })
  ctaTextTransform: CtaTextTransform = 'capitalize';

  @property({
    attribute: 'extra-fields',
    converter: {
      fromAttribute: (value: string) => value.split(' '),
      toAttribute: (value: string[]) => value.join(' '),
    },
    reflect: true,
    type: Array,
  })
  extraFields: string[] = [];

  @property({ attribute: 'default-grid-view', type: String })
  defaultGridView: ContentBrowserView = GridView.Medium;

  /**
   * Columns of the table view, defined by the host: a title and the Cortex field the column reads.
   * The table fits each column to its content, and the user resizes it. The table view is offered only while this is non-empty — an empty table is not a
   * view mode — and the fields are read once, when the fetch controller is created.
   */
  @property({
    attribute: 'table-columns',
    /**
     * Lit's stock Array converter returns `null` for anything `JSON.parse` rejects, and a host that
     * stringifies an array into the attribute hands it `""` or `"[object Object]"`. `null` then
     * throws on every read below, taking the whole picker down. An unreadable value means "no
     * columns", which turns the table view off — the same outcome as not configuring one.
     */
    converter: {
      fromAttribute: (value: string | null): TableColumn[] => {
        if (!value) {
          return [];
        }

        try {
          const parsed: unknown = JSON.parse(value);

          return Array.isArray(parsed) ? parsed as TableColumn[] : [];
        } catch {
          return [];
        }
      },
      toAttribute: (value: TableColumn[]) => JSON.stringify(value ?? []),
    },
    type: Array,
  })
  tableColumns: TableColumn[] = [];

  /**
   * Where the row action of the table view shows: at the right edge of the host (`host-edge`), or at
   * the end of the last data column (`row-end`). Any other value gives `host-edge`.
   */
  @property({ attribute: 'table-row-action-position', type: String })
  tableRowActionPosition: TableRowActionPosition = 'host-edge';

  /**
   * Overrides the site fallback for assets without a title: `uniqueIdentifier` or `originalFileName`.
   * If absent, the site default applies, or `uniqueIdentifier` when no site default is available.
   * Any other explicit value gives `uniqueIdentifier`. The title always wins.
   */
  @property({ attribute: 'title-fallback', type: String })
  titleFallback?: TitleFallback;

  /** The widths the user saved for the table columns of this site, in pixels, keyed by field. */
  @state() private tableColumnWidths: Record<string, number> = {};

  /**
   * The reads and writes of the saved widths, one after the other: each write reads the stored map
   * and writes it back, and a read that runs before a write would give the table a stale map.
   */
  private tableWidthQueue: Promise<unknown> = Promise.resolve();

  /** The number of reads and writes queued on `tableWidthQueue`. Only the last one gives its map to the table. */
  private tableWidthTasks = 0;

  /** Set by a drag or a reset that the table shows, until a map from the storage replaces it. */
  private tableWidthsChangedInTable = false;

  @property({ attribute: 'default-sort-order-name', type: String })
  defaultSortOrderName: string = '';

  @property({ attribute: 'default-sort-direction', type: String })
  defaultSortDirection: 'ascending' | 'descending' = 'ascending';

  @property({ attribute: 'default-selected-facets', type: Object })
  defaultSelectedFacets: Record<string, string[]> = {};

  @property({ attribute: 'default-is-see-through', type: Boolean })
  defaultIsSeeThrough: boolean = false;

  @property({ attribute: 'default-search-text', type: String })
  defaultSearchText: string = '';

  @property({ attribute: 'default-folder-id', type: String })
  defaultFolderId: string = '';

  @property({ attribute: 'default-folder-title', type: String })
  defaultFolderTitle: string = '';

  @property({ attribute: 'show-title', reflect: true, type: Boolean })
  showTitle: boolean = true;

  @property({ attribute: 'show-size', reflect: true, type: Boolean })
  showSize: boolean = true;

  @property({ attribute: 'show-dimensions', reflect: true, type: Boolean })
  showDimensions: boolean = true;

  @property({ attribute: 'show-tags', reflect: true, type: Boolean })
  showTags: boolean = false;
  
  @property({ attribute: 'views', type: Array })
  views = [
    {
      label: this.localize.term('smallLabeled'),
      value: 'small',
    },
    {
      label: this.localize.term('mediumLabeled'),
      value: 'medium',
    },
    {
      label: this.localize.term('largeLabeled'),
      value: 'large',
    },
  ];

  @property({ attribute: 'error-message', reflect: true, type: String })
  errorMessage: string = '';


  @state()
  private forceOverlay = false;

  @state()
  private canPinLayout = true;

  @state()
  private view: ContentBrowserView = this.defaultGridView;

  @state()
  private folderTitle: string | undefined = undefined;

  @state()
  assets: Asset[] = [];

  @state()
  lastRequest: GetAssetsRequest = {
    isSeeThrough: true,
    start: 0,
  };

  @state()
  private newlyChangedOption: ChangeOption | undefined;

  @state()
  selectedAssetId: string | undefined = undefined;

  @state()
  isMobile: boolean = false;

  private defaultPageSize = 10;

  private fetchAndMergeAssetsController: FetchAndMergeAssetsController;

  /**
   * Without a default folder, the folder browser auto-selects Library (or the first allowed folder)
   * once its list loads. The first grid fetch waits for that pick so the grid doesn't show an
   * unscoped search and then replace it. The timeout covers an empty or failed folder list.
   */
  @state()
  private initialFolderPending = false;

  private initialFolderTimeout: ReturnType<typeof setTimeout> | undefined;

  willUpdate(changedProperties: PropertyValues) {
    super.willUpdate(changedProperties);

    if (!this.hasUpdated) {
      // A table with no columns is not a view, so a stored or configured `table` falls back to the
      // grid rather than rendering an empty frame the user cannot switch out of.
      this.view = this.defaultGridView === TABLE_VIEW && !this.canUseTable
        ? GridView.Medium
        : this.defaultGridView;
    }
  }

  /**
   * Never trust the host's value: it also arrives by direct property assignment, past the converter.
   * Entries are checked one by one, not just the outer array — `field` is dereferenced while the
   * fetch controller is being built, where a throw leaves the controller unassigned and the picker
   * blank. `title` is only rendered, and Lit renders a nullish one as nothing, so a column is not
   * worth dropping over it.
   */
  private get tableColumnList(): TableColumn[] {
    const columns: unknown = this.tableColumns;

    if (!Array.isArray(columns)) {
      return [];
    }

    // A second column on the same field cannot be told apart downstream: the resize feature keys
    // its widths, its DOM lookups and its host event on `field`, so a duplicate would resize both
    // columns at once and report a width the host cannot attribute to either. Matched
    // case-insensitively because the search call sends one field per casing and keys the response
    // under whichever casing it sent, which would leave the second column blank anyway.
    const seen = new Set<string>();

    return columns.flatMap((column): TableColumn[] => {
      if (!column || typeof column !== 'object') {
        return [];
      }

      const { field } = column as TableColumn;

      if (typeof field !== 'string') {
        return [];
      }

      // One string is both sent as a search field and used as the key the response is read back
      // under, so a field padded with whitespace matches nothing server-side and renders an empty
      // column. The trim runs before the duplicate check below, since trimming is what makes two
      // fields that differ only in padding the same field.
      const trimmed = field.trim();

      if (trimmed.length === 0 || seen.has(trimmed.toLowerCase())) {
        return [];
      }

      seen.add(trimmed.toLowerCase());

      return [trimmed === field
        ? column as TableColumn
        : { ...column as TableColumn, field: trimmed }];
    });
  }

  /**
   * This reads the configured columns, not the shown ones. The shown columns can change with each
   * response, and a table view that goes away with them flips the view and its page size. When
   * Cortex flags each column, the rows stay with only the filler and the CTA column.
   */
  private get canUseTable(): boolean {
    return this.tableColumnList.length > 0;
  }

  /**
   * Runs a read or a write of the saved widths after the ones queued before it. The table gets the
   * map of the last task only: an earlier map does not hold the drags and resets that came after it,
   * and the table already shows them. A map for a site that is no longer the current one is dropped.
   */
  private queueTableWidthTask(task: (baseUrl: string) => Promise<Record<string, number>>) {
    const { baseUrl } = this;
    const taskNumber = this.tableWidthTasks + 1;

    this.tableWidthTasks = taskNumber;
    this.tableWidthQueue = this.tableWidthQueue
      .then(() => task(baseUrl))
      .then((widths) => {
        if (taskNumber === this.tableWidthTasks && baseUrl === this.baseUrl) {
          this.setTableColumnWidths(widths);
        }
      })
      .catch(() => undefined);
  }

  /**
   * A map with the same entries keeps the old one, so that the table does not lay out its columns
   * again. After a drag or a reset the table can show widths that the old map does not hold, so the
   * new map always replaces them.
   */
  private setTableColumnWidths(widths: Record<string, number>) {
    const current = this.tableColumnWidths;
    const fields = Object.keys(widths);

    if (this.tableWidthsChangedInTable
      || fields.length !== Object.keys(current).length
      || fields.some((field) => current[field] !== widths[field])) {
      this.tableWidthsChangedInTable = false;
      this.tableColumnWidths = widths;
    }
  }

  private loadTableColumnWidths() {
    this.queueTableWidthTask(readTableColumnWidths);
  }

  @watch('baseUrl', { waitUntilFirstUpdate: true })
  handleBaseUrlChangeForTableWidths() {
    this.loadTableColumnWidths();
  }

  private handleTableColumnResize(event: CxContentBrowserTableColumnResizeEvent) {
    const { field, reset, width } = event.detail;

    this.tableWidthsChangedInTable = true;
    this.queueTableWidthTask((baseUrl) => writeTableColumnWidth(baseUrl, field, reset ? undefined : width));
  }

  runFirstUpdated() {
    if (this.useSiteSession) {
      this.baseUrl = resolveSiteSessionUrl(this.baseUrl);
    }

    this.loadTableColumnWidths();

    this.defaultPageSize = resolvePageSize(this.view);

    this.lastRequest = {
      ...this.lastRequest,
      folderId: this.defaultFolderId,
      isSeeThrough: this.defaultIsSeeThrough,
      searchText: this.defaultSearchText,
      selectedFacets: this.defaultSelectedFacets,
      sortDirection: this.defaultSortDirection,
      sortOrderName: this.defaultSortOrderName,
    };

    this.folderTitle = this.defaultFolderTitle;

    if (!this.defaultFolderId) {
      this.initialFolderPending = true;
      this.initialFolderTimeout = setTimeout(() => this.releaseInitialFolder(), INITIAL_FOLDER_TIMEOUT_MS);
    }

    this.updateComplete.then(() => {
      this.fetchAndMergeAssetsController = new FetchAndMergeAssetsController(this, {
        additionalFields: this.tableColumnList.map((column) => column.field),
        availableDocTypes: this.availableDocTypes,
        baseUrl: this.baseUrl,
        bearerToken: this.bearerToken,
        defaultFolderId: this.defaultFolderId,
        defaultIsSeeThrough: this.defaultIsSeeThrough,
        defaultSearchText: this.defaultSearchText,
        defaultSelectedFacets: this.defaultSelectedFacets,
        defaultSortDirection: this.defaultSortDirection,
        defaultSortOrderName: this.defaultSortOrderName,
        titleFallback: this.titleFallback === undefined ? undefined : toTitleFallback(this.titleFallback),
        token: this.token,
        useSession: this.useSession,
        useSiteSession: this.useSiteSession,
      });

      this.requestUpdate();
    });
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.initialFolderPending && this.initialFolderTimeout === undefined) {
      this.initialFolderTimeout = setTimeout(() => this.releaseInitialFolder(), INITIAL_FOLDER_TIMEOUT_MS);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.initialFolderTimeout);
    this.initialFolderTimeout = undefined;
  }

  async fetchAssets(request: GetAssetsRequest) {
    return await this.fetchAndMergeAssetsController.fetchAssets(request);
  }

  async fetchFolders(request: GetFolderRequest) {
    return await this.fetchAndMergeAssetsController.fetchFolders(request);
  }

  async selectAsset(id: string) {
    await this.openFormatDialog(id);
  }

  /**
   * The host application owns pinned state; call this once it has resolved a
   * pin/unpin request (see `cx-content-browser-pin-asset-change`) to reflect the result.
   */
  setIsAssetPinned(isAssetPinned: boolean) {
    this.formatDialog.setIsAssetPinned(isAssetPinned);
  }

  /**
   * The asset a click is still working on, or undefined. The two private flags below drive the
   * guards; this drives the UI, and is a separate field because they are plain fields rather than
   * reactive state.
   *
   * Cleared the moment the format dialog actually opens: from there the dialog's own confirm button
   * carries the pending state, and two spinners for one operation reads as two operations. It
   * survives when no dialog opens, which is the auto-confirm path, where the CTA is the only thing
   * the user can be told anything by.
   */
  @state()
  private busyAssetId: string | undefined = undefined;

  #openingAsset = false;

  #insertInFlight = false;

  private async openFormatDialog(id: string) {
    // A second activation, such as the second click of a double click, can land before the fetch
    // resolves, and would otherwise open its own dialog — or, on the auto-confirm path, insert the
    // asset again. The second guard covers the rest of an auto-confirmed insert, which outlives the
    // fetch and has no dialog of its own: without it the next asset's dialog inherits that insert and
    // is torn down when it settles.
    if (this.#openingAsset || this.#insertInFlight) {
      return;
    }

    this.#openingAsset = true;
    this.selectedAssetId = id;
    this.busyAssetId = id;

    try {
      const asset = await this.fetchAndMergeAssetsController.fetchAssetByID(id, {
        canFavorite: this.canFavorite,
        simplePick: this.simplePick,
      });

      if (!asset) {
        this.selectedAssetId = undefined;
        this.busyAssetId = undefined;

        return;
      }

      let isAssetPinned = false;

      if (this.canPinAsset) {
        const lookupEvent = this.emit('cx-content-browser-pin-asset-lookup', {
          detail: { assetId: id, isAssetPinned: false },
        });

        isAssetPinned = lookupEvent.detail.isAssetPinned;
      }

      this.formatDialog.open({ ...asset, isAssetPinned });

      // open() returns without opening on the auto-confirm path, so ask what actually happened
      // rather than assuming the dialog took over.
      if (this.formatDialog.isDialogOpen) {
        this.busyAssetId = undefined;
      }
    } catch {
      this.selectedAssetId = undefined;
      this.busyAssetId = undefined;
    } finally {
      this.#openingAsset = false;
    }
  }

  @watch(['lastRequest', 'view'], { waitUntilFirstUpdate: true })
  async handleLastRequestChange() {
    this.emit('cx-content-browser-request-change', {
      detail: {
        folderTitle: this.folderTitle,
        request: this.lastRequest,
        view: this.view,
      },
    });
  }

  @watch('tableColumns', { waitUntilFirstUpdate: true })
  handleTableColumnsChange() {
    if (!this.fetchAndMergeAssetsController) {
      return;
    }

    this.fetchAndMergeAssetsController.updateAdditionalFields(
      this.tableColumnList.map((column) => column.field),
    );

    // Rows already on screen were fetched without the new fields, so their cells would stay blank.
    // This has to be the stateful path -- `fetchAssets` only returns the response and refreshes
    // nothing -- and it has to start from zero: past the first page the controller appends and
    // de-duplicates by recordId, which keeps the field-less rows it already had.
    this.lastRequest = { ...this.lastRequest, start: 0 };

    // While the initial folder is pending, fetching here would show an unscoped search that the
    // folder pick then replaces. The held first fetch already carries the new fields.
    if (!this.initialFolderPending) {
      void this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
    }
  }

  @watch(['token', 'useSession', 'bearerToken'], { waitUntilFirstUpdate: true })
  handleAuthChange() {
    this.fetchAndMergeAssetsController?.updateAuth(this.token, this.useSession, this.bearerToken);
  }

  @watch(['useSiteSession', 'baseUrl'], { waitUntilFirstUpdate: true })
  handleSiteSessionChange() {
    if (this.useSiteSession) {
      this.baseUrl = resolveSiteSessionUrl(this.baseUrl);
    }

    this.fetchAndMergeAssetsController?.updateSiteSession(
      this.useSiteSession,
      this.baseUrl,
      this.token,
      this.useSession,
      this.bearerToken,
    );
  }

  private async handleSortOrderChange(event: CxContentBrowserControlSortOrderChangeEvent) {
    const { sortDirection, sortOrderName } = event.detail;

    if (sortDirection !== this.lastRequest.sortDirection) {
      this.newlyChangedOption = {
        type: OptionType.SORT_DIRECTION,
        value: sortDirection,
      };
    }

    if (sortOrderName !== this.lastRequest.sortOrderName) {
      this.newlyChangedOption = {
        type: OptionType.SORT_ORDER,
        value: sortOrderName,
      };
    }

    this.lastRequest = {
      ...this.lastRequest,
      sortDirection,
      sortOrderName,
      start: 0,
    };

    if (!this.initialFolderPending) {
      await this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
    }
  }

  private async handleFilterChange(event: CxContentBrowserControlFilterChangeEvent) {
    this.lastRequest = {
      ...this.lastRequest,
      selectedFacets: event.detail.selection,
      start: 0,
    };
    if (!this.initialFolderPending) {
      await this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
    }
  }

  private async handleViewChange(event: CxContentBrowserControlViewChangeEvent) {
    if (event.detail.isSeeThrough !== this.lastRequest.isSeeThrough) {
      this.lastRequest = {
        ...this.lastRequest,
        isSeeThrough: event.detail.isSeeThrough,
        start: 0,
      };
      if (!this.initialFolderPending) {
        await this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
      }
    }

    this.defaultPageSize = resolvePageSize(event.detail.view);

    this.view = event.detail.view;
  }

  private async handleScrollEnd() {
    // A page with an error is not counted as accepted, so only Retry sends it again, not a scroll end.
    if (this.fetchAndMergeAssetsController.getData().searchError) {
      return;
    }

    // The controller refuses a next page while a request of the list is queued or in flight, and it
    // counts from the last page that it accepted, not from the last request that the host sent.
    const nextPage = this.fetchAndMergeAssetsController.getNextPage();

    if (!nextPage) {
      return;
    }

    this.lastRequest = {
      ...this.lastRequest,
      pageSize: this.defaultPageSize,
      start: nextPage.start,
    };

    await this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
  }

  private async handleFolderSelectionChange(event: CxSelectionChangeEvent<CxTreeItem>) {
    if (
      !event.detail.selection?.length ||
      !event.detail.selection[0].dataset?.id
    ) {
      return;
    }

    const { id: folderId, name: folderTitle } = event.detail.selection[0].dataset;

    this.folderTitle = folderTitle;

    if (!folderId || folderId === this.lastRequest.folderId) {
      return;
    }

    this.clearInitialFolderPending();

    this.lastRequest = {
      ...this.lastRequest,
      folderId,
      start: 0,
    };

    await this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
  }

  private async handleSearchChange(event: CxContentBrowserControlBarSearchChangeEvent) {
    this.lastRequest = {
      ...this.lastRequest,
      searchText: event.detail.searchText,
      start: 0,
    };
    if (!this.initialFolderPending) {
      await this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
    }
  }

  private async handleGridResize(event: CxContentBrowserGridResizeEvent) {
    const { columnCount, rowCount } = event.detail;
    const newPageSize = Math.ceil((rowCount * columnCount) / this.defaultPageSize + 1) * this.defaultPageSize;

    if (this.initialFolderPending) {
      // Remember the page size; the initial folder pick (or the timeout) runs the first fetch.
      if (!this.lastRequest.start && newPageSize > safeInteger(this.lastRequest.pageSize)) {
        this.lastRequest = {
          ...this.lastRequest,
          pageSize: newPageSize,
        };
      }

      return;
    }

    const nextPage = this.fetchAndMergeAssetsController.getNextPage();

    if (!nextPage) {
      return;
    }

    const { searchError, totalCount } = this.fetchAndMergeAssetsController.getData();
    const newStart = nextPage.start;

    if (searchError || newPageSize <= nextPage.lastPageSize || newPageSize === 0 || newStart > totalCount) {
      return;
    }

    this.lastRequest = {
      ...this.lastRequest,
      pageSize: newPageSize - nextPage.lastPageSize,
      start: newStart,
    };

    await this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
  }

  private clearInitialFolderPending() {
    this.initialFolderPending = false;
    clearTimeout(this.initialFolderTimeout);
    this.initialFolderTimeout = undefined;
  }

  private async releaseInitialFolder() {
    if (!this.initialFolderPending) {
      return;
    }

    this.clearInitialFolderPending();

    // No folder was picked in time: fall back to the unscoped search the grid was holding.
    if (this.lastRequest.pageSize) {
      await this.fetchAndMergeAssetsController.fetchAndMergeAssets(this.lastRequest);
    }
  }

  private async handleRetry() {
    await this.fetchAndMergeAssetsController.retrySearch();
  }

  private async handleGridClick(event: CxContentBrowserGridClickEvent) {
    const { id } = event.detail;

    await this.openFormatDialog(id);
  }

  private async handleVersionHistoryOpen(event: CxContentBrowserFormatDialogVersionHistoryOpenEvent) {
    const { assetId } = event.detail;

    const data = await this.fetchAndMergeAssetsController.fetchAssetVersionHistory(assetId);

    this.formatDialog.setVersionHistory(data.versions);
  }

  private async handleFavoriteChange(event: CxContentBrowserFormatDialogFavoriteChangeEvent) {
    const { assetId, isFavorite } = event.detail;

    let status = false;

    this.emit('cx-content-browser-favorite-change', {
      detail: {
        assetId,
        isFavorite,
      },
    });

    if (isFavorite) {
      status = await this.fetchAndMergeAssetsController.removeAssetFromFavorite(assetId);
    } else {
      status = await this.fetchAndMergeAssetsController.addAssetToFavorite(assetId);
    }

    if (status) {
      this.formatDialog.setIsFavorite(!isFavorite);
      this.emit('cx-content-browser-favorite-changed-status', {
        detail: {
          assetId,
          isFavorite: !isFavorite,
        },
      });
    }
  }

  /**
   * Pinned state is owned by the host application, not the SDK, so this only forwards
   * the toggle request outward. The host is responsible for calling `setIsAssetPinned()`
   * once it has resolved the pin/unpin action.
   */
  private handlePinAssetChange(event: CxContentBrowserFormatDialogPinAssetChangeEvent) {
    const { assetId, isPinned } = event.detail;

    this.emit('cx-content-browser-pin-asset-change', {
      detail: {
        assetId,
        isPinned,
      },
    });
  }

  private async handleProxyConfirm(event: CxContentBrowserFormatDialogProxyConfirmEvent) {
    // Simple-pick mode hands the host the asset it already has: there is no proxy or transformation
    // to resolve, so a GetAssetLink round trip would only re-fetch what the grid fetched.
    if (this.simplePick) {
      // handleSelectedAsset builds the payload off images[0], so stand in the preview the grid
      // already fetched (CoreField.LargeSizePreview) as the link rather than leaving it empty.
      this.handleSelectedAsset({
        asset: event.detail.asset,
        images: [{ imageUrl: event.detail.asset.imageUrl ?? '' }],
        selectedProxyMetadata: event.detail.selectedProxyMetadata,
      });

      this.formatDialog.hide();
      this.busyAssetId = undefined;

      return;
    }

    // Only the asynchronous path needs this; simple-pick above resolves synchronously.
    this.#insertInFlight = true;

    try {
      const response = await this.fetchAndMergeAssetsController.getAssetLink({
        ...event.detail,
        assets: [event.detail.asset],
        extraFields: this.extraFields,
        skipLinkGeneration: this.skipLinkGeneration,
      });

      // Only a real failure keeps the dialog open. A successful response with no link is not one: an asset with
      // no file of its own (digitized = 0 — e.g. a text fragment) has nothing to link to, yet still carries the
      // ExtraFields the host asked for, and swallowing the selection leaves the integration with no callback
      // and no error to act on.
      if (response.isError) {
        this.reportConfirmFailure(response.error);

        return;
      }

      this.handleSelectedAsset({
        asset: event.detail.asset,
        images: response.data,
        selectedProxyMetadata: event.detail.selectedProxyMetadata,
      });

      this.formatDialog.hide();
    } catch (error) {
      this.reportConfirmFailure(error);
    } finally {
      this.#insertInFlight = false;
      this.busyAssetId = undefined;
    }
  }

  private reportConfirmFailure(cause: unknown) {
    const error = toAssetLinkError(cause);

    // An auto-confirmed insert has no dialog to report into. Show the dialog the shortcut skipped:
    // it is the state the non-shortcut path would have left the user in, and its confirm button is the retry.
    if (!this.formatDialog.isDialogOpen) {
      this.formatDialog.revealAfterAutoConfirm();
    }

    if (this.formatDialog.isDialogOpen) {
      // Only a Cortex message is specific enough to show. The dialog has a localized text for the other failures.
      this.formatDialog.showConfirmError(error.serverMessage);
    }

    this.emit('cx-content-browser-asset-link-error', {
      detail: { error },
    });
  }

  private async handleFormatConfirm(event: CxContentBrowserFormatDialogFormatConfirmEvent) {
    // Reachable only through the ATS custom-format path, which always has a dialog on screen to
    // serialise it — latched anyway so the guard does not depend on that staying true.
    this.#insertInFlight = true;

    try {
      const response = await this.fetchAndMergeAssetsController.getAssetLink({
        ...event.detail,
        assets: [event.detail.asset],
        extraFields: this.extraFields,
      });

      // Only a real failure keeps the dialog open. A successful response with no link is not one: an asset with
      // no file of its own (digitized = 0 — e.g. a text fragment) has nothing to link to, yet still carries the
      // ExtraFields the host asked for, and swallowing the selection leaves the integration with no callback
      // and no error to act on.
      if (response.isError) {
        this.reportConfirmFailure(response.error);

        return;
      }

      this.handleSelectedAsset({
        asset: event.detail.asset,
        images: response.data,
        selectedProxyMetadata: event.detail.sourceProxyMetadata,
        transformedAssetMetadata: event.detail.transformedAssetMetadata,
      });

      this.formatDialog.hide();
    } catch (error) {
      this.reportConfirmFailure(error);
    } finally {
      this.#insertInFlight = false;
      this.busyAssetId = undefined;
    }
  }

  private async handleFormatDialogClose() {
    this.selectedAssetId = undefined;
  }

  private handleSelectedAsset(data: {
    asset: Asset;
    images: GetAssetLinkResponse[];
    selectedProxyMetadata?: AssetLinkInfo;
    transformedAssetMetadata?: AssetTransformationInfo;
  }) {
    const { asset, images, selectedProxyMetadata, transformedAssetMetadata } = data;

    const payload: Array<Record<string, unknown>> = [...images];

    /**
     * Inject info from COMPUTED_FIELDS if requested, which are from the getContent api, not from the extra fields of the getLink response
     */
    for (const item of COMPUTED_FIELDS) {
      const key = _camelCase(item) as keyof Asset;

      if (asset && this.extraFields?.includes(item)) {
        payload[0] = {
          ...payload[0],
          extraFields: {
            ...(payload[0]?.extraFields || {}),
            [item]: asset[key],
          },
        };
      }

      /**
       * Inject info from the selected proxy or transformation
       */
      if (transformedAssetMetadata) {
        /**
         * Inject info stored in the selected transformation in UI, the transformation source from the AvailableProxies api, and the link from the getLink response
         */
        payload[0] = {
          ...payload[0],
          assetLinkInfo: {
            extension: transformedAssetMetadata.extension,
            height: transformedAssetMetadata.height,
            isCustomFormat: transformedAssetMetadata.isCustomFormat,
            permanentLink: payload[0].imageUrl,
            width: transformedAssetMetadata.width,
          },
          assetTransformationSource: selectedProxyMetadata,
        };
      } else {
        /**
         * Inject info from the selected proxy from the AvailableProxies api, and the link from the getLink response
         */
        payload[0] = {
          ...payload[0],
          assetLinkInfo: {
            cdnName: selectedProxyMetadata?.cdnName,
            extension: selectedProxyMetadata?.extension,
            height: selectedProxyMetadata?.height,
            isCustomFormat: selectedProxyMetadata?.isCustomFormat,
            permanentLink: payload[0].imageUrl,
            proxyLabel: selectedProxyMetadata?.proxyLabel,
            proxyName: selectedProxyMetadata?.proxyName,
            width: selectedProxyMetadata?.width,
          },
        };
      }
    }

    this.emit('cx-content-browser-selected-asset', {
      detail: payload,
    });
  }

  private handleResize(event: CxResizeEvent) {
    const entries = event.detail.entries;

    if (entries[0].target !== this.content) {
      return;
    }

    const width = entries[0].contentRect.width;
    this.isMobile = width < MOBILE_WIDTH_THRESHOLD;
    this.forceOverlay = width < FORCE_OVERLAY_THRESHOLD;
    this.canPinLayout = width >= FORCE_OVERLAY_THRESHOLD + PERSISTENT_DRAWER_WIDTH;
  }

  render() {
    if (!this.fetchAndMergeAssetsController) {
      return nothing;
    }

    const {
      availableExtensions,
      availableFacets,
      facets,
      isLoggedIn,
      items,
      loading,
      parameters,
      request,
      searchError,
      sortOrders,
      totalCount,
      unreadableFields,
      userInfo,
    } = this.fetchAndMergeAssetsController.getData({
      allowedExtensions: this.allowedExtensions,
      availableRepresentativeSubtypes: this.availableRepresentativeSubtypes,
    });

    if (!isLoggedIn) {
      return html`
        ${when(this.useSiteSession && this.showCloseButton, () => html`
          <cx-content-browser-header show-close-button></cx-content-browser-header>
        `)}
        <cx-space class="content-browser__message" align-items="center" justify-content="center" spacing="small" direction="vertical">
          <cx-icon name="warning" class="content-browser__message__icon"></cx-icon>
          ${when(this.useSiteSession || this.errorMessage,
            () => html`
              <cx-typography class="content-browser__message__text">
                ${this.useSiteSession ? SITE_SESSION_EXPIRED_MESSAGE : this.errorMessage}
              </cx-typography>
            `,
            () => nothing,
          )}
          ${when(!this.useSiteSession, () => html`
            <cx-button ?disabled=${this.retryingAuthentication} @click=${this.retryAuthentication}>Retry</cx-button>
          `)}
        </cx-space>
      `;
    }

    return html`
      ${
        when(parameters,
        () => html`
          <cx-content-browser-browser
            collection-path=${ifDefined(parameters?.collectionPath)}
            favorite-folder-id=${ifDefined(userInfo?.favoriteFolderRecordID)}
            folder-id=${ifDefined(this.lastRequest.folderId || undefined)}
            folder-title=${ifDefined(this.folderTitle || undefined)}
            token=${this.useSiteSession ? '' : this.token}
            bearer-token=${this.useSiteSession ? '' : this.bearerToken}
            base-url=${this.baseUrl}
            use-session=${this.useSiteSession ? '' : this.useSession}
            ?use-site-session=${this.useSiteSession}
            ?can-favorite=${this.canFavorite}
            ?can-pin=${this.canPin && this.canPinLayout}
            ?force-overlay=${this.forceOverlay}
            ?show-collections=${this.showCollections}
            ?show-favorite-folder=${this.showFavoriteFolder}
            @cx-selection-change=${this.handleFolderSelectionChange}
          >
            <cx-icon-button slot="trigger" name="menu">
              <cx-icon name="add"></cx-icon>
            </cx-icon-button>
          </cx-content-browser-browser>
        `,
        () => nothing,
      )}
      <cx-resize-observer @cx-resize=${this.handleResize}>
        <cx-space direction="vertical" spacing="3x-small" class="content-browser__content">
          <cx-content-browser-header
            application-name=${ifDefined(this.applicationName || undefined)}
            avatar=${ifDefined(userInfo?.avatar)}
            full-name=${ifDefined(userInfo?.fullName)}
            folder-title=${ifDefined(this.folderTitle || undefined)}
            ?can-logout=${!this.useSiteSession && this.canLogout}
            ?show-close-button=${this.showCloseButton}
          ></cx-content-browser-header>
          <cx-content-browser-control-bar
            .availableFacets=${availableFacets}
            .boundary=${this.content}
            .selectedFacets=${request?.selectedFacets ?? {}}
            .facets=${facets}
            .newlyChangedOption=${this.newlyChangedOption}
            .sortOrders=${sortOrders}
            .views=${this.views}
            ?can-use-table=${this.canUseTable}
            ?is-mobile=${this.isMobile}
            ?is-see-through=${request?.isSeeThrough}
            ?loading=${loading}
            can-sort
            current-count=${items.length}
            search-text=${ifDefined(request?.searchText)}
            sort-order-name=${ifDefined(request?.sortOrderName)}
            sort-direction=${ifDefined(request?.sortDirection)}
            total-count=${totalCount}
            view=${this.view}
            @cx-content-browser-control-view-change=${this.handleViewChange}
            @cx-content-browser-control-sort-order-change=${this.handleSortOrderChange}
            @cx-content-browser-control-filter-change=${this.handleFilterChange}
            @cx-content-browser-control-bar-search-change=${this.handleSearchChange}
          ></cx-content-browser-control-bar>
          ${when(this.view === TABLE_VIEW && this.canUseTable,
            () => html`
              <cx-content-browser-table
                .busyAssetId=${this.busyAssetId}
                .assets=${items}
                .columns=${this.tableColumnList}
                .hiddenFields=${findUnreadableColumnFields(this.tableColumnList, unreadableFields)}
                .savedWidths=${this.tableColumnWidths}
                .widthScope=${this.baseUrl}
                row-action-position=${toTableRowActionPosition(this.tableRowActionPosition)}
                @cx-content-browser-table-column-resize=${this.handleTableColumnResize}
                ?empty=${!loading && !this.initialFolderPending && !searchError && items.length === 0}
                ?error=${searchError}
                cta-text=${this.ctaText}
                cta-text-transform=${this.ctaTextTransform}
                ?has-more=${items.length < totalCount}
                ?loading=${loading || this.initialFolderPending}
                selected-asset-id=${ifDefined(this.selectedAssetId || undefined)}
                @cx-content-browser-grid-scroll-end=${this.handleScrollEnd}
                @cx-content-browser-grid-resize=${this.handleGridResize}
                @cx-content-browser-grid-retry=${this.handleRetry}
                @cx-content-browser-grid-click=${this.handleGridClick}
              ></cx-content-browser-table>
            `,
            () => html`
              <cx-content-browser-grid
                .assets=${items}
                ?empty=${!loading && !this.initialFolderPending && !searchError && items.length === 0}
                ?error=${searchError}
                ?has-more=${items.length < totalCount}
                ?loading=${loading || this.initialFolderPending}
                ?show-title=${this.showTitle}
                ?show-size=${this.showSize}
                ?show-dimensions=${this.showDimensions}
                ?show-tags=${this.showTags}
                ?show-cta=${isAutoSelectFormatActive(this.autoSelectFormat)}
                .busyAssetId=${this.busyAssetId}
                cta-text=${this.ctaText}
                cta-text-transform=${this.ctaTextTransform}
                selected-asset-id=${ifDefined(this.selectedAssetId || undefined)}
                view=${this.view}
                @cx-content-browser-grid-scroll-end=${this.handleScrollEnd}
                @cx-content-browser-grid-resize=${this.handleGridResize}
                @cx-content-browser-grid-retry=${this.handleRetry}
                @cx-content-browser-grid-click=${this.handleGridClick}
              ></cx-content-browser-grid>
            `,
          )}
        </cx-resize-observer>
        <cx-content-browser-format-dialog
          .availableExtensions=${availableExtensions}
          .boundary=${this.content}
          .supportedExtensions=${ifDefined(parameters?.supportedExtensions)}
          .supportedRepresentativeSubtypes=${ifDefined(parameters?.supportedRepresentativeSubtypes)}
          .cropModes=${parameters?.cropModes}
          .focusModes=${parameters?.focusModes}
          .parts=${parameters?.parts}
          auto-extension=${ifDefined(parameters?.autoExtension)}
          base-url=${this.baseUrl}
          cta-text=${this.ctaText}
          cta-text-transform=${this.ctaTextTransform}
          variant=${this.isMobile ? ContentBrowserFormatDialogVariant.Drawer : ContentBrowserFormatDialogVariant.Dialog}
          token=${this.useSiteSession ? '' : this.token}
          .autoSelectFormat=${this.autoSelectFormat}
          ?can-custom-format=${!!parameters?.ATSEnabled}
          ?can-favorite=${this.canFavorite}
          ?can-pin-asset=${this.canPinAsset}
          ?can-track=${this.canTrack}
          ?can-use-proxies=${this.canUseProxies && !this.simplePick}
          ?confirm-on-format-select=${this.confirmOnFormatSelect}
          ?simple-pick=${this.simplePick}
          ?can-view-versions=${this.canViewVersions}
          @cx-content-browser-format-dialog-version-history-open=${this.handleVersionHistoryOpen}
          @cx-content-browser-format-dialog-favorite-change=${this.handleFavoriteChange}
          @cx-content-browser-format-dialog-pin-asset-change=${this.handlePinAssetChange}
          @cx-content-browser-format-dialog-proxy-confirm=${this.handleProxyConfirm}
          @cx-content-browser-format-dialog-format-confirm=${this.handleFormatConfirm}
          @cx-content-browser-format-dialog-close=${this.handleFormatDialogClose}
        >
        </cx-content-browser-format-dialog>
      </cx-space>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'cx-content-browser': CxContentBrowser;
  }
}
