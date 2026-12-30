import CortexElement from '@/base/element';
import http from '@/api/api';
import {
  apiAddAssetToFavorite,
  apiGetAssetFavoriteStatus,
  apiGetAssetLinks,
  apiGetAssets,
  apiGetAssetsByIDs,
  apiGetAssetVersionHistory,
  apiGetAvailableExtensions,
  apiGetAvailableProxies,
  apiRemoveAssetFromFavorite,
  DEFAULT_VIEW_SIZE,
  FIELD_ALLOW_ATS_LINK,
  FIELD_DOC_TITLE,
  FIELD_DOC_TYPE,
  FIELD_EXTENSION,
  FIELD_FILE_SIZE,
  FIELD_IDENTIFIER,
  FIELD_KEYWORDS,
  FIELD_MAX_HEIGHT,
  FIELD_MAX_WIDTH,
  FIELD_RECORD_ID,
  FIELD_SCRUB_URL,
  FIELD_SUBTYPE,
  FIELD_TITLE_WITH_FALLBACK,
  ORIGINAL_VIEW_SIZE,
  resolveAssetCaption,
  resolveTitleFallbackField,
} from '@/api/asset';
import {
  GetAssetLinksRequest, GetAssetsByIDsResponse, GetAssetsResponse, GetAvailableExtensionsResponse, GetAvailableProxiesResponse,
} from '@/api/asset/asset.types';
import { apiGetUserInfo } from '@/api/auth';
import { AssetApiEndpoint, AuthApiEndpoint, FOLDER_API_ENDPOINT, MetadataApiEndpoint } from '@/api/endpoints';
import { apiGetFolders } from '@/api/folder';
import {
  apiGetAvailableFacets,
  apiGetContentBrowserParameters,
  apiGetSortOrders,
} from '@/api/metadata';
import { GetContentBrowserParametersResponse } from '@/api/metadata/metadata.types';
import { Asset, GetAssetsRequest, MediaType } from '@/types/asset';
import { type TokenRefreshRequest, UserInfo } from '@/types/auth';
import { Facet, SortOrder, type TitleFallback, toFieldKey, toTitleFallback } from '@/types/content-browser';
import { GetFolderRequest } from '@/types/folder';
import { getSiteSessionRequestUrl, resolveSiteSessionUrl } from '@/utils/site-session';

import type { ReactiveController } from 'lit';
import _intersection from 'lodash-es/intersection';
import _isEqual from 'lodash-es/isEqual';
import _uniqBy from 'lodash-es/uniqBy';

type FetchAndMergeAssetsControllerOptions = {
  /** Cortex fields the table-view columns read, requested on every search alongside the fixed set. */
  additionalFields?: string[];
  availableDocTypes: string[];
  baseUrl: string;
  bearerToken: string;
  defaultFolderId: string;
  defaultIsSeeThrough: boolean;
  defaultSearchText: string;
  defaultSelectedFacets: Record<string, string[]>;
  defaultSortDirection: 'ascending' | 'descending';
  defaultSortOrderName: string;
  /** Overrides the site fallback for assets without a title. Without either value, use `uniqueIdentifier`. */
  titleFallback?: TitleFallback;
  token: string;
  useSession: string;
  useSiteSession?: boolean;
};

type FetchAndMergeAssetsControllerDataOptions = {
  allowedExtensions: string[];
  availableRepresentativeSubtypes: string[];
};

/**
 * Cortex flags a field only when no record on the page lets the user read it, as the DAM field
 * check does. Thus a field stays hidden for the list only while each page with rows flags it. A
 * page with no rows has no records to decide by, and a failed search arrives as one.
 */
function narrowUnreadableFields(unreadableFields: string[], page: GetAssetsResponse): string[] {
  if (page.items.length === 0) {
    return unreadableFields;
  }

  const flagged = new Set(page.unreadableFields.map(toFieldKey));

  return unreadableFields.filter((field) => flagged.has(toFieldKey(field)));
}

export class FetchAndMergeAssetsController implements ReactiveController {
  private readonly host: CortexElement;

  private availableFacets: Array<Facet['facetDetails']> = [];

  private facets: Facet[] = [];

  private items: Array<Asset & Record<string, string | boolean>> = [];

  private totalCount: number = 0;

  /** The requested fields, spelled as Cortex sent them, that the user cannot read on the rows in `items`. */
  private unreadableFields: string[] = [];

  private lastRequest: GetAssetsRequest | null = null;

  /** The latest accepted search, including the debounce and metadata wait. */
  private latestRequest: GetAssetsRequest | null = null;

  /** The resolved request of the last search that got an error. A retry sends it again. */
  private failedRequest: GetAssetsRequest | null = null;

  private sortOrders: Record<string, SortOrder[]> = {};

  private parameters: GetContentBrowserParametersResponse | null = null;

  private availableExtensions: GetAvailableExtensionsResponse | null = null;

  private userInfo: UserInfo | null = null;

  private loading = false;

  private isLoggedIn = true;

  private token: string;

  private bearerToken: string;

  private useSession: string;

  private useSiteSession: boolean;

  private baseUrl: string;

  private pendingTokenRefresh: Promise<string | null> | null = null;

  private resolvePendingTokenRefresh: ((token: string | null) => void) | null = null;

  private readonly tokenRefreshTimeoutMs = 15000;

  private tokenRefreshTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly availableDocTypes: string[];

  private additionalFields: string[];

  private readonly titleFallback?: TitleFallback;

  private parametersPromise: Promise<void> | null = null;

  private connectionGeneration = 0;

  private readonly defaultSearchText: string;

  private readonly defaultSelectedFacets: Record<string, string[]>;

  private readonly defaultSortOrderName: string;

  private readonly defaultSortDirection: string;

  private readonly defaultFolderId: string;

  private readonly defaultIsSeeThrough: boolean;

  #lastGetDataParameters: {
    allowedExtensions: string[];
    availableRepresentativeSubtypes: string[];
  } | null = null;

  #lastMappedAvailableExtensions: GetAvailableExtensionsResponse | null = null;

  /**
   * The `availableExtensions` that `#lastMappedAvailableExtensions` was mapped from. The extensions load
   * after the first render (and again after a re-login), so the memo must also be redone when they change,
   * not only when the getData options do (L-42DAEP).
   */
  #lastMappedAvailableExtensionsSource: GetAvailableExtensionsResponse | null = null;

  /**
   * Identifies the latest available extensions request. A mode switch or re-login asks again while the
   * previous request can still be pending, so an answer of an older number is discarded: it belongs to
   * the previous transport, and a failed one would replace the extensions with `{}`.
   */
  #availableExtensionsGeneration = 0;

  #lastData: {
    availableExtensions: GetAvailableExtensionsResponse | null;
    availableFacets: Array<Facet['facetDetails']>;
    facets: Facet[];
    isLoggedIn: boolean;
    items: Array<Asset & Record<string, string | boolean>>;
    loading: boolean;
    parameters: {
      ATSEnabled?: boolean;
      autoExtension?: string;
      collectionPath?: string;
      cropModes?: GetContentBrowserParametersResponse['cropModes'];
      focusModes?: GetContentBrowserParametersResponse['focusModes'];
      parts?: GetContentBrowserParametersResponse['parts'];
      supportedExtensions?: string[];
      supportedRepresentativeSubtypes?: string[];
    } | null;
    request: GetAssetsRequest | null;
    searchError: boolean;
    sortOrders: Record<string, SortOrder[]>;
    totalCount: number;
    unreadableFields: string[];
    userInfo: UserInfo | null;
  } | null = null;

  #hasFetchedOnce = false;

  private requestInterceptorId: number | null = null;

  private responseInterceptorId: number | null = null;

  constructor(host: CortexElement, {
    additionalFields,
    availableDocTypes,
    baseUrl,
    bearerToken,
    defaultFolderId,
    defaultIsSeeThrough,
    defaultSearchText,
    defaultSelectedFacets,
    defaultSortDirection,
    defaultSortOrderName,
    titleFallback,
    token,
    useSession,
    useSiteSession = false,
  }: FetchAndMergeAssetsControllerOptions) {
    this.host = host;

    this.availableDocTypes = availableDocTypes;

    this.additionalFields = additionalFields ?? [];

    this.titleFallback = titleFallback === undefined ? undefined : toTitleFallback(titleFallback);

    this.defaultFolderId = defaultFolderId;

    this.defaultIsSeeThrough = defaultIsSeeThrough;

    this.defaultSearchText = defaultSearchText;

    this.defaultSelectedFacets = defaultSelectedFacets;

    this.defaultSortOrderName = defaultSortOrderName;

    this.defaultSortDirection = defaultSortDirection;

    this.applyTransportMode(useSiteSession, baseUrl, token, useSession, bearerToken);

    this.requestInterceptorId = http.interceptors.request.use((config) => {
      if (this.useSiteSession) {
        config.baseURL = this.baseUrl;
        config.url = getSiteSessionRequestUrl(this.baseUrl, config.url ?? '');
        config.withCredentials = true;
        config.auth = undefined;
        ['Authorization', 'Token', 'UseSession'].forEach((name) => config.headers.delete(name));
        config.params = { ...config.params };
        for (const key of Object.keys(config.params)) {
          if (['token', 'usesession'].includes(key.toLowerCase())) {
            delete config.params[key];
          }
        }
        return config;
      }
      // Match on the path only: a url may legitimately carry its own query string, and exact equality
      // would drop it out of this allowlist -- silently sending the request without Token/UseSession.
      if (config.url && ![
        AssetApiEndpoint.GET_AVAILABLE_EXTENSIONS,
        AssetApiEndpoint.GET_ASSET_VERSION_HISTORY,
        AssetApiEndpoint.GET_CONTENT_V1,
        AssetApiEndpoint.ADD_ASSET_TO_FAVORITE,
        AssetApiEndpoint.REMOVE_ASSET_FROM_FAVORITE,
        AssetApiEndpoint.GET_FAVORITE_ASSETS,
        AssetApiEndpoint.GET_CONTENT_V3,
        AssetApiEndpoint.GET_AVAILABLE_PROXIES,
        AssetApiEndpoint.GET_ASSET_LINK,
        MetadataApiEndpoint.GET_AVAILABLE_FACETS,
        MetadataApiEndpoint.GET_CONTENT_BROWSER_PARAMETERS,
        MetadataApiEndpoint.GET_SORT_ORDERS,
        AuthApiEndpoint.GET_USER_INFO,
        FOLDER_API_ENDPOINT,
      ].includes(config.url.split('?')[0])) {
        return config;
      }

      if (this.baseUrl) {
        config.baseURL = this.baseUrl;
      }

      // Cortex only accepts the host's OAuth token as a Bearer header. Controllers share `http`,
      // so clear a header another controller set for its own site.
      if (this.bearerToken) {
        config.headers.set('Authorization', `Bearer ${this.bearerToken}`);
      } else {
        config.headers.delete('Authorization');
      }

      config.params = {
        ...config.params,
        Token: this.token || undefined,
        UseSession: this.useSession || undefined,
      };

      return config;
    });

    this.responseInterceptorId = http.interceptors.response.use(
      (response) => {
        if (!this.useSiteSession && response.status >= 200 && response.status < 300 && !this.isLoggedIn) {
          this.isLoggedIn = true;
          this.host.requestUpdate();
        }

        return response;
      },
      async (error) => {
        if (this.useSiteSession && error?.response?.status === 401) {
          this.isLoggedIn = false;
          this.host.requestUpdate();
          return Promise.reject(error);
        }
        const originalConfig = error?.config as (typeof error.config & { _retry?: boolean }) | undefined;

        if (error?.response?.status === 401 && originalConfig) {
          if (originalConfig._retry) {
            this.isLoggedIn = false;
            this.host.requestUpdate();
            return Promise.reject(error);
          }
          originalConfig._retry = true;
          const requestSiteUrl = this.baseUrl;
          const authorization = originalConfig.headers?.get('Authorization');
          const rejectedToken = typeof authorization === 'string' && authorization.startsWith('Bearer ')
            ? authorization.slice(7) : undefined;
          const newToken = await this.waitForNewToken(rejectedToken);
          if (this.baseUrl !== requestSiteUrl || this.useSiteSession) return Promise.reject(error);

          if (!newToken) {
            this.isLoggedIn = false;
            this.host.requestUpdate();
            return Promise.reject(error);
          }

          return http.request(originalConfig);
        }

        return Promise.reject(error);
      },
    );

    this.host.addController?.(this);
  }

  private waitForNewToken(rejectedToken?: string): Promise<string | null> {
    if (this.pendingTokenRefresh) return this.pendingTokenRefresh;

    const bearerMode = !!this.bearerToken;
    const pending = new Promise<string | null>((resolve) => {
      const finish = (token: string | null, useBearerToken = bearerMode) => {
        // A timeout or answer from an earlier request cannot finish a later retry.
        if (this.resolvePendingTokenRefresh !== finish) return;
        clearTimeout(this.tokenRefreshTimer);
        this.pendingTokenRefresh = null;
        this.resolvePendingTokenRefresh = null;
        if (token) {
          this.updateAuth(useBearerToken ? '' : token, this.useSession, useBearerToken ? token : '');
        }
        resolve(token);
      };
      this.resolvePendingTokenRefresh = finish;
    });
    this.pendingTokenRefresh = pending;
    this.tokenRefreshTimer = setTimeout(() => this.resolvePendingTokenRefresh?.(null), this.tokenRefreshTimeoutMs);
    // Legacy hosts may still answer by changing the token property. The SDK also answers
    // explicitly, so an unchanged token and a failed refresh both settle immediately.
    const request: TokenRefreshRequest = {
      rejectedToken,
      resolve: this.resolvePendingTokenRefresh!,
    };
    globalThis.dispatchEvent(new CustomEvent('cx-unauthorized', { detail: request }));
    return pending;
  }

  /** Let the Unauthorized view retry after a transient failure, including with unchanged credentials. */
  async retryAuthentication(): Promise<void> {
    const requestSiteUrl = this.baseUrl;
    if (this.useSiteSession) return;
    const token = await this.waitForNewToken(this.bearerToken || undefined);
    if (!token || this.baseUrl !== requestSiteUrl || this.useSiteSession || this.isLoggedIn) return;
    this.isLoggedIn = true;
    // Metadata helpers return defaults on failure. Ask again on recovery even when the
    // credentials are unchanged, keeping any previously loaded parameters on screen.
    this.connectionGeneration += 1;
    this.parametersPromise = null;
    this.fetchInitialData();
    const request = this.latestRequest ?? this.lastRequest;
    if (request) void this.fetchAndMergeAssets(request);
    this.host.requestUpdate();
  }

  /**
   * Site-session mode decides the transport (cookies on the Cortex origin vs. Token/UseSession
   * params), so it has to be applied to the interceptor state and base URL, not just captured once.
   */
  private applyTransportMode(useSiteSession: boolean, baseUrl: string, token: string, useSession: string, bearerToken: string) {
    this.useSiteSession = useSiteSession;
    this.baseUrl = useSiteSession ? resolveSiteSessionUrl(baseUrl) : baseUrl;
    this.token = useSiteSession ? '' : token;
    this.useSession = useSiteSession ? '' : useSession;
    this.bearerToken = useSiteSession ? '' : bearerToken;

    http.defaults.baseURL = this.baseUrl;
  }

  /**
   * `setSiteSession(...)` can flip the mode while the host stays mounted, so keep the transport in
   * step with the UI instead of serving requests through the mode the controller was built with.
   */
  updateSiteSession(useSiteSession: boolean, baseUrl: string, token: string, useSession: string, bearerToken: string) {
    const nextBaseUrl = useSiteSession ? resolveSiteSessionUrl(baseUrl) : baseUrl;
    if (useSiteSession === this.useSiteSession && nextBaseUrl === this.baseUrl) {
      return;
    }

    this.applyTransportMode(useSiteSession, baseUrl, token, useSession, bearerToken);

    // A pending refresh belongs to the previous mode; release its waiter so it cannot resolve later.
    if (this.resolvePendingTokenRefresh) {
      this.resolvePendingTokenRefresh(null);
      this.pendingTokenRefresh = null;
      this.resolvePendingTokenRefresh = null;
    }

    const request = this.latestRequest;

    // A site change starts a new list before any response from the previous site can arrive.
    this.#generation += 1;
    if (this._debounceTimeout) {
      clearTimeout(this._debounceTimeout);
      this._debounceTimeout = undefined;
    }
    this.#queued = false;
    this.#lastPage = null;
    this.#hasFetchedOnce = false;
    this.items = [];
    this.facets = [];
    this.totalCount = 0;
    this.unreadableFields = [];
    this.failedRequest = null;
    this.lastRequest = null;
    this.latestRequest = null;
    this.sortOrders = {};
    this.loading = false;
    this.isLoggedIn = true;
    this.resetParameters();

    this.fetchInitialData();

    if (request) {
      this.fetchAndMergeAssets({ ...request, start: 0 });
    }

    this.host.requestUpdate();
  }

  /**
   * Table columns are host configuration and can be reconfigured after mount, unlike the rest of
   * these options — every later fetch must ask for the current field list, not the one that
   * happened to be set when the controller was constructed.
   */
  updateAdditionalFields(additionalFields: string[]) {
    this.additionalFields = additionalFields;
  }

  updateAuth(token: string, useSession: string, bearerToken: string) {
    if (this.useSiteSession) {
      return;
    }
    const tokenChanged = this.token !== token || this.bearerToken !== bearerToken;
    const sessionChanged = this.useSession !== useSession;
    const wasLoggedOut = !this.isLoggedIn;

    this.token = token;
    this.useSession = useSession;
    this.bearerToken = bearerToken;

    if (tokenChanged || sessionChanged) {
      this.connectionGeneration += 1;
      this.parametersPromise = null;
      this.loadParameters();
    }

    if (tokenChanged && this.resolvePendingTokenRefresh) {
      this.resolvePendingTokenRefresh(bearerToken || token || null);
    }

    if (tokenChanged && wasLoggedOut && (bearerToken || token)) {
      this.isLoggedIn = true;
      this.fetchInitialData();

      if (this.lastRequest) {
        this.fetchAndMergeAssets(this.lastRequest);
      }

      this.host.requestUpdate();
    }
  }

  private fetchInitialData() {
    apiGetUserInfo().then((userInfo) => {
      this.userInfo = userInfo;

      this.host.requestUpdate();
    });

    apiGetAvailableFacets().then((availableFacets) => {
      this.availableFacets = availableFacets;

      this.host.requestUpdate();
    });

    this.loadParameters();

    this.#availableExtensionsGeneration += 1;
    const extensionsGeneration = this.#availableExtensionsGeneration;

    apiGetAvailableExtensions().then((availableExtensions) => {
      if (extensionsGeneration !== this.#availableExtensionsGeneration) {
        return;
      }

      this.availableExtensions = availableExtensions;

      this.host.requestUpdate();
    });
  }

  private resetParameters() {
    this.connectionGeneration += 1;
    this.parameters = null;
    this.parametersPromise = null;
  }

  private loadParameters() {
    if (!this.parametersPromise) {
      const generation = this.connectionGeneration;
      this.parametersPromise = apiGetContentBrowserParameters().then((parameters) => {
        if (generation === this.connectionGeneration) {
          this.parameters = parameters;
          this.host.requestUpdate();
        }
      });
    }
    return this.parametersPromise;
  }

  private async resolveTitleFallback(): Promise<TitleFallback> {
    if (this.titleFallback !== undefined) {
      return this.titleFallback;
    }

    // A connection change can supersede the request while an asset fetch waits for its default.
    let pending: Promise<void>;
    do {
      pending = this.loadParameters();
      await pending;
    } while (pending !== this.parametersPromise);

    return this.parameters?.titleFallback ?? 'uniqueIdentifier';
  }

  private _debounceTimeout: ReturnType<typeof setTimeout> | undefined;

  private _debouncePromise: Promise<unknown> | null = null;

  private _debounceResolve: ((value: unknown) => void) | null = null;

  /**
   * Identifies the list on screen. Each restart call raises it, and a response of an older number is
   * discarded, because responses come in the order the server answers, not in the order of the requests.
   */
  #generation = 0;

  #inFlight: number[] = [];

  #queued = false;

  #lastPage: { pageSize: number; start: number } | null = null;

  private mapAvailableExtensions(allowedExtensions: string[]) {
    // object of extensions that's available for selection in the custom format dialog.
    // E.g. {Image: [{display: 'JPG', value: '.jpg'}], Audio: [{display: 'MP3', value: '.mp3'}]}
    if (!this.availableExtensions || !allowedExtensions || allowedExtensions.length === 0) {
      return this.availableExtensions;
    }

    return Object.entries(this.availableExtensions).reduce((acc, [key, value]) => {
      return {
        ...acc,
        [key]: value.filter((ext) => {
          if (!allowedExtensions || allowedExtensions.length === 0) {
            return true;
          }

          return allowedExtensions.some((item) => ext.value.toLowerCase() === `.${item.toLowerCase()}`);
        }),
      };
    }, this.availableExtensions);
  }

  async fetchAssets(request: GetAssetsRequest) {
    const titleFallback = await this.resolveTitleFallback();
    return await apiGetAssets({ titleFallback, ...request });
  }

  async fetchFolders(request: GetFolderRequest) {
    return await apiGetFolders(request);
  }

  /** Sends the last search that got an error again, with the same page and controls. */
  async retrySearch() {
    if (this.failedRequest) {
      await this.fetchAndMergeAssets(this.failedRequest);
    }
  }

  /**
   * A folder switch (or any refetch) can return a facet list that no longer includes a
   * currently-selected value. Keep those selected-but-missing values visible (count 0) instead
   * of silently dropping them from the filter dropdown, mirroring the legacy React behavior.
   */
  private mergeFacetsWithSelected(
    newFacets: Facet[],
    previousFacets: Facet[],
    selectedFacets: Record<string, string[]> = {},
  ): Facet[] {
    const facetKey = (facet: Facet) => `${facet.facetDetails.facetFieldName}|${facet.facetDetails.displayName}`;

    const facetsMap = new Map(
      previousFacets.map((facet) => [
        facetKey(facet),
        {
          ...facet,
          values: facet.values
            .filter((value) => selectedFacets[facet.facetDetails.facetFieldName]?.includes(value.value))
            .map((value) => ({ ...value, count: 0 })),
        },
      ]),
    );

    newFacets
      .filter((facet) => facet.values.length > 0)
      .forEach((facet) => {
        const previousSelectedValues = facetsMap.get(facetKey(facet))?.values ?? [];

        const values = [
          ...facet.values,
          ...previousSelectedValues.filter((previousValue) => !facet.values.some(
            (value) => value.value === previousValue.value && value.displayValue === previousValue.displayValue,
          )),
        ];

        facetsMap.set(facetKey(facet), { ...facet, values });
      });

    return Array.from(facetsMap.values());
  }

  async fetchAndMergeAssets(request: GetAssetsRequest) {
    if (request.start === null) {
      return;
    }

    const isRestart = this.isRestart(request);

    /**
     * An append while a request of the list is queued or in flight could replace a queued first page or
     * reach the server before it, so it is dropped. The host asks `getNextPage` first.
     */
    if (!isRestart && this.isBusy()) {
      return;
    }

    if (isRestart) {
      this.#generation += 1;
    }

    const generation = this.#generation;
    this.latestRequest = request;

    /**
     * Always run these lines immediately
     */
    this.loading = true;
    this.failedRequest = null;
    this.host.requestUpdate();

    /**
     * Now only debounce the fetching section
     */
    if (this._debounceTimeout) {
      clearTimeout(this._debounceTimeout);
      this._debounceTimeout = undefined;
    }

    /**
     * Only one outstanding promise per debounce
     */
    this._debouncePromise ??= new Promise((resolve) => {
      this._debounceResolve = resolve;
    });

    this.#queued = true;

    this._debounceTimeout = setTimeout(async () => {
      this.#queued = false;
      this.#inFlight.push(generation);

      try {
        if (Object.keys(this.sortOrders).length === 0) {
          const sortOrders = await apiGetSortOrders();
          if (generation !== this.#generation) {
            return;
          }
          this.sortOrders = sortOrders;
        }

        const titleFallback = await this.resolveTitleFallback();

        // A restart that came during the wait made this request obsolete: do not send it or set lastRequest.
        if (generation !== this.#generation) {
          return;
        }

        if (!this.#hasFetchedOnce) {
          request = {
            ...request,
            // Keep a folder the host already resolved (e.g. the auto-selected initial folder).
            folderId: request.folderId || this.defaultFolderId,
            isSeeThrough: request.isSeeThrough ?? this.defaultIsSeeThrough,
            searchText: request.searchText ?? this.defaultSearchText,
            selectedFacets: request.selectedFacets ?? this.defaultSelectedFacets,
            sortDirection: request.sortDirection ?? this.defaultSortDirection,
            sortOrderName: request.sortOrderName ?? this.defaultSortOrderName,
          };
        }

        let sortOrder;

        if (request.sortOrderName && request.sortDirection) {
          const sortOrders = this.sortOrders[request.sortOrderName];
          sortOrder = sortOrders?.find((item) => item.sortDirection.toLowerCase() === request.sortDirection?.toLowerCase())?.id;

          if (!sortOrder && sortOrders?.[0]) {
            sortOrder = sortOrders[0].id;
            request.sortDirection = sortOrders[0].sortDirection;
          }
        }

        request = {
          ...request,
          fields: this.additionalFields,
          limitedToDocTypes: this.availableDocTypes,
        };

        this.lastRequest = request;
        this.latestRequest = request;

        const assets = await apiGetAssets({
          ...request,
          sortOrder,
          titleFallback,
        });

        if (generation !== this.#generation) {
          return;
        }

        if (assets.isError) {
          this.failedRequest = request;

          // The rows of a previous search do not belong to this one. A next page keeps the rows it extends.
          if (isRestart) {
            this.items = [];
            this.totalCount = 0;
            this.unreadableFields = [];
          }
        } else {
          if (isRestart) {
            this.items = assets.items;
            this.unreadableFields = assets.unreadableFields;
          } else {
            this.items = _uniqBy([...this.items, ...assets.items], 'recordId');
            this.unreadableFields = narrowUnreadableFields(this.unreadableFields, assets);
          }
          this.facets = this.mergeFacetsWithSelected(assets.facets, this.facets, request.selectedFacets);
          this.totalCount = assets.totalCount;

          this.#lastPage = {
            pageSize: request.pageSize || assets.items.length,
            start: request.start ?? 0,
          };
        }
        this.#hasFetchedOnce = true;

        if (this._debounceResolve) {
          this._debounceResolve(this.lastRequest);
        }
        this._debouncePromise = null;
        this._debounceResolve = null;
      } finally {
        const index = this.#inFlight.indexOf(generation);

        if (index >= 0) {
          this.#inFlight.splice(index, 1);
        }

        this.loading = this.isBusy();
        this.host.requestUpdate();
      }
    }, 200);
  }

  /**
   * Where the next page of the list on screen starts, or `null` while a request of that list is queued
   * or in flight. The start follows the last accepted page, not the last request sent, so a page that
   * was dropped or discarded never leaves a gap. `lastPageSize` is the size of that accepted page.
   */
  getNextPage() {
    if (this.isBusy()) {
      return null;
    }

    return {
      lastPageSize: this.#lastPage?.pageSize ?? 0,
      start: this.#lastPage ? this.#lastPage.start + this.#lastPage.pageSize : 0,
    };
  }

  private isBusy() {
    return this.#queued || this.#inFlight.includes(this.#generation);
  }

  /**
   * A request that starts a new list: the first page, or the same page asked for with a larger page size.
   */
  private isRestart(request: GetAssetsRequest) {
    return !request.start || (
      request.start === this.lastRequest?.start &&
      !!request.pageSize &&
      !!this.lastRequest?.pageSize &&
      request.pageSize > this.lastRequest.pageSize
    );
  }

  async fetchAssetFavoriteStatus(id: string) {
    return apiGetAssetFavoriteStatus({
      assetRecordId: id,
    });
  }

  async fetchAssetByID(id: string, options?: {
    allowedExtensions?: string[];
    canFavorite?: boolean;
    simplePick?: boolean;
  }) {
    const { allowedExtensions = [], canFavorite = false, simplePick = false } = options ?? {};
    const titleFallback = await this.resolveTitleFallback();

    const promises: Partial<[Promise<GetAssetsByIDsResponse>, Promise<GetAvailableProxiesResponse | undefined>, Promise<boolean>]> = [
      apiGetAssetsByIDs({
        extraFields: [
          DEFAULT_VIEW_SIZE,
          FIELD_DOC_TITLE,
          FIELD_DOC_TYPE,
          FIELD_EXTENSION,
          FIELD_FILE_SIZE,
          FIELD_IDENTIFIER,
          FIELD_KEYWORDS,
          FIELD_MAX_HEIGHT,
          FIELD_MAX_WIDTH,
          FIELD_RECORD_ID,
          FIELD_SUBTYPE,
          FIELD_TITLE_WITH_FALLBACK,
          ORIGINAL_VIEW_SIZE,
          ...(titleFallback === 'originalFileName' ? [resolveTitleFallbackField(titleFallback)] : []),
        ],
        recordIds: [id],
      }),
      // Simple-pick mode never offers a proxy or a transformation, so the only thing this response
      // would still supply is the preview image -- which getcontent already returns as LargeSizePreview.
      simplePick
        ? Promise.resolve(undefined)
        : apiGetAvailableProxies({
          assetRecordId: id,
        }),
    ];

    if (canFavorite) {
      promises.push(this.fetchAssetFavoriteStatus(id));
    } else {
      promises.push(Promise.resolve(false));
    }

    const [assets, proxyData, isFavorite = false] = await Promise.all(promises);

    const item = assets?.items[0];

    if (!item) {
      return undefined;
    }

    let assetExtension = item[FIELD_EXTENSION];

    if (assetExtension && !assetExtension.startsWith('.')) {
      assetExtension = '.' + assetExtension;
    }

    return {
      asset: {
        allowATSLink: item[FIELD_ALLOW_ATS_LINK] === 'True',
        docSubType: item[FIELD_SUBTYPE] ?? '',
        docType: (item[FIELD_DOC_TYPE] as MediaType) ?? '',
        extension: assetExtension,
        height: item[FIELD_MAX_HEIGHT] ?? '0',
        id: item.recordId,
        identifier: item[FIELD_IDENTIFIER] ?? '',
        imageUrl: item[DEFAULT_VIEW_SIZE] ?? '',
        inColdStorage: Boolean(item.inColdStorage),
        name: resolveAssetCaption(item, titleFallback),
        originalUrl: item[ORIGINAL_VIEW_SIZE] ?? '',
        previewUrl: proxyData?.previewUrl ?? item[DEFAULT_VIEW_SIZE] ?? '',
        recordId: item[FIELD_RECORD_ID] ?? '',
        scrubUrl: item[FIELD_SCRUB_URL] ?? '',
        size: item[FIELD_FILE_SIZE] ?? '0 MB',
        tags: item[FIELD_KEYWORDS] ?? '',
        width: item[FIELD_MAX_WIDTH] ?? '0',
      },
      isFavorite,
      proxies: (proxyData?.proxies ?? []).filter((proxy) => {
        if (!allowedExtensions || allowedExtensions.length === 0) {
          return true;
        }
        let proxyExtension = '';

        if (proxy.extension) {
          proxyExtension = proxy.extension.replace('.', '');
        } else {
          const extensionFromPermanentLinks = proxy.permanentLink?.split('.').at(-1);
          proxyExtension = extensionFromPermanentLinks ?? '';
        }

        return allowedExtensions.some((extension) => {
          if (!proxyExtension) {
            return false;
          }

          return proxyExtension.toLowerCase() === extension.toLowerCase();
        });
      }),
      proxiesFailed: proxyData?.isError ?? false,
    };
  }

  async fetchAssetVersionHistory(id: string) {
    return apiGetAssetVersionHistory({
      assetRecordId: id,
    });
  }

  async addAssetToFavorite(id: string) {
    return apiAddAssetToFavorite({
      assetRecordId: id,
    });
  }

  async removeAssetFromFavorite(id: string) {
    return apiRemoveAssetFromFavorite({
      assetRecordId: id,
    });
  }

  async getAssetLink(payload: GetAssetLinksRequest) {
    const response = await apiGetAssetLinks({
      ...payload,
      useSession: this.useSiteSession ? undefined : payload.useSession ?? this.useSession,
    });

    if (!payload.useRepresentative) {
      return response;
    }

    /**
     * The resolved link always carries the asset's own extension (see apiGetAssetLinks),
     * which is wrong for a representative image (e.g. a video's .mp4 extension). Fall back
     * to the asset's already-known representative/thumbnail URL instead, matching the legacy
     * `importAssets` thunk behavior.
     */
    return {
      ...response,
      data: response.data.map((item, index) => ({
        ...item,
        imageUrl: payload.assets[index]?.imageUrl ?? item.imageUrl,
      })),
    };
  }

  getData(options?: FetchAndMergeAssetsControllerDataOptions) {
    const {
      allowedExtensions = [],
      availableRepresentativeSubtypes = [],
    } = options ?? {};

    if (
      !_isEqual(this.#lastGetDataParameters, options)
      || this.#lastMappedAvailableExtensionsSource !== this.availableExtensions
    ) {
      this.#lastGetDataParameters = {
        allowedExtensions,
        availableRepresentativeSubtypes,
      };

      this.#lastMappedAvailableExtensionsSource = this.availableExtensions;
      this.#lastMappedAvailableExtensions = this.mapAvailableExtensions(allowedExtensions);
    }

    this.#lastData = {
      availableExtensions: this.#lastMappedAvailableExtensions,
      availableFacets: this.availableFacets,
      facets: this.facets,
      isLoggedIn: this.isLoggedIn,
      items: this.items,
      loading: this.loading,
      /**
       * Keep `null` when apiGetContentBrowserParameters() hasn't resolved yet instead of
       * spreading `{...null}` into an empty-but-truthy object — consumers (e.g.
       * content-browser-format-dialog's can-custom-format) need to tell "not loaded yet" apart
       * from "loaded, ATSEnabled is false". The fetch already calls host.requestUpdate() once it
       * resolves, so this naturally re-renders with the real value once it's ready.
       */
      parameters: this.parameters ? {
        ...this.parameters,
        supportedRepresentativeSubtypes: availableRepresentativeSubtypes?.length
          ? _intersection(
            availableRepresentativeSubtypes,
            this.parameters.supportedRepresentativeSubtypes ?? [],
          )
          : this.parameters.supportedRepresentativeSubtypes ?? [],
      } : null,
      request: this.lastRequest,
      searchError: this.failedRequest !== null,
      sortOrders: this.sortOrders,
      totalCount: this.totalCount,
      unreadableFields: this.unreadableFields,
      userInfo: this.userInfo,
    };

    return this.#lastData;
  }

  hostConnected() {
    this.resetParameters();
    this.fetchInitialData();
  }

  hostDisconnected() {
    this.resolvePendingTokenRefresh?.(null);
    this.connectionGeneration += 1;
    if (this.requestInterceptorId !== null) {
      http.interceptors.request.eject(this.requestInterceptorId);
      this.requestInterceptorId = null;
    }

    if (this.responseInterceptorId !== null) {
      http.interceptors.response.eject(this.responseInterceptorId);
      this.responseInterceptorId = null;
    }

    this.facets = [];
    this.items = [];
    this.totalCount = 0;
    this.unreadableFields = [];
    this.sortOrders = {};
    this.#lastPage = null;
  }
}
