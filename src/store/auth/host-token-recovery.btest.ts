import { expect, waitUntil } from '@open-wc/testing';
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import sinon from 'sinon';

import '@/index';
import http from '@/api/api';
import { AuthApiEndpoint, MetadataApiEndpoint } from '@/api/endpoints';
import type CortexElement from '@/base/element';
import { store } from '@/store';
import { AUTH_FEATURE_KEY, authSlice, logout } from '@/store/auth/auth.slice';
import { FetchAndMergeAssetsController } from '@/tools/fetch-and-merge-assets';
import { refreshAccessToken } from '@/utils/api';

/** Exercise the real event listener, host callback, Redux update and Axios replay together. */
describe('host token refresh and recovery', () => {
  const originalAdapter = http.defaults.adapter;
  let controller: FetchAndMergeAssetsController;
  let host: sinon.SinonStub;
  let requests: InternalAxiosRequestConfig[];
  let rejects: number;
  let siteSequence = 0;

  beforeEach(() => {
    requests = [];
    rejects = 1;
    host = sinon.stub().resolves({ token: 'host-token' });
    window.OrangeDAMContentBrowser._onRequestToken = host;
    store.dispatch(authSlice.actions.setSiteSession(undefined));
    const siteUrl = `https://host-recovery-${++siteSequence}.example`;
    store.dispatch(authSlice.actions.setSiteUrl(siteUrl));
    store.dispatch(authSlice.actions.setUseHeaders(true));
    store.dispatch(authSlice.actions.updateAuthTokens({ accessKey: 'host-token' }));
    http.defaults.adapter = async (config) => {
      const response = { config, data: {}, headers: {}, status: 200, statusText: 'OK' };
      if (config.url === AuthApiEndpoint.GET_USER_INFO) {
        requests.push(config);
        if (rejects-- > 0) {
          throw new AxiosError('Unauthorized', AxiosError.ERR_BAD_REQUEST, config, null,
            { ...response, status: 401, statusText: 'Unauthorized' });
        }
      }
      return response;
    };
    controller = new FetchAndMergeAssetsController(
      { addController() {}, requestUpdate() {} } as unknown as CortexElement,
      { availableDocTypes: [], baseUrl: siteUrl, bearerToken: 'host-token',
        defaultFolderId: '', defaultIsSeeThrough: true, defaultSearchText: '', defaultSelectedFacets: {},
        defaultSortDirection: 'ascending', defaultSortOrderName: '', token: '', useSession: '' },
    );
  });

  afterEach(() => {
    controller.hostDisconnected();
    http.defaults.adapter = originalAdapter;
    window.OrangeDAMContentBrowser._onRequestToken = undefined;
    store.dispatch(logout());
    sinon.restore();
  });

  const request = () => http.get(AuthApiEndpoint.GET_USER_INFO, { cache: false });

  it('retries immediately when the host returns the unchanged token', async () => {
    expect((await request()).status).to.equal(200);
    expect(requests).to.have.length(2);
    expect(requests[1].headers.get('Authorization')).to.equal('Bearer host-token');
    expect(host.calledOnceWithExactly({ rejectedToken: 'host-token' })).to.equal(true);
    expect(controller.getData().isLoggedIn).to.equal(true);
  });

  it('replays with a changed bearer before React propagates the new property', async () => {
    host.resolves({ token: 'replacement' });
    expect((await request()).status).to.equal(200);
    expect(requests[1].headers.get('Authorization')).to.equal('Bearer replacement');
    expect(store.getState()[AUTH_FEATURE_KEY].accessKey).to.equal('replacement');
  });

  it('uses Bearer authentication when recovering from an initially empty host token', async () => {
    store.dispatch(authSlice.actions.updateAuthTokens({ accessKey: '' }));
    controller.updateAuth('', '', '');
    expect((await request()).status).to.equal(200);
    expect(requests[1].headers.get('Authorization')).to.equal('Bearer host-token');
    expect(requests[1].params?.Token).to.equal(undefined);
  });

  (['empty', 'exception'] as const).forEach((failure) => {
    it(`settles a ${failure} refresh and recovers on Retry with the unchanged token`, async () => {
      if (failure === 'empty') host.onFirstCall().resolves({ token: '' });
      else host.onFirstCall().rejects(new Error('host unavailable'));
      expect(await request().catch(() => 'rejected')).to.equal('rejected');
      expect(requests).to.have.length(1);
      expect(controller.getData().isLoggedIn).to.equal(false);
      expect(store.getState()[AUTH_FEATURE_KEY].accessKey).to.equal('host-token');
      await controller.retryAuthentication();
      await waitUntil(() => requests.length > 1);
      expect(host.callCount).to.equal(2);
      expect(controller.getData().isLoggedIn).to.equal(true);
    });
  });

  it('shares a failed refresh with concurrent callers instead of returning the cached token', async () => {
    let answer!: (result: { token: string }) => void;
    host.returns(new Promise((resolve) => { answer = resolve; }));
    const first = refreshAccessToken();
    const second = refreshAccessToken();
    expect(host.callCount).to.equal(1);
    answer({ token: '' });
    expect(await Promise.all([first, second])).to.deep.equal([null, null]);
    host.resolves({ token: 'host-token' });
    expect(await refreshAccessToken()).to.equal('host-token');
  });

  it('reloads parameters that failed before Retry even when the host token is unchanged', async () => {
    rejects = 0;
    host.onFirstCall().resolves({ token: '' });
    const adapter = http.defaults.adapter as AxiosAdapter;
    let parameterCalls = 0;
    http.defaults.adapter = async (config) => {
      if (config.url === MetadataApiEndpoint.GET_CONTENT_BROWSER_PARAMETERS && ++parameterCalls === 1) {
        throw new AxiosError('Unauthorized', AxiosError.ERR_BAD_REQUEST, config, null,
          { config, data: {}, headers: {}, status: 401, statusText: 'Unauthorized' });
      }
      return adapter(config);
    };
    controller.hostConnected();
    await waitUntil(() => !controller.getData().isLoggedIn);
    await controller.retryAuthentication();
    await waitUntil(() => parameterCalls === 2);
    expect(controller.getData().isLoggedIn).to.equal(true);
  });

  it('bounds a hanging host callback and permits another attempt; ignores its late answer', async () => {
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let answer!: (result: { token: string }) => void;
    host.onFirstCall().returns(new Promise((resolve) => { answer = resolve; }));
    const first = refreshAccessToken();
    await clock.tickAsync(15000);
    expect(await first).to.equal(null);
    expect(await refreshAccessToken()).to.equal('host-token');
    answer({ token: 'late-token' });
    await clock.tickAsync(0);
    expect(store.getState()[AUTH_FEATURE_KEY].accessKey).to.equal('host-token');
  });

  it('stops after one replay if the server still rejects the token, and can retry later', async () => {
    rejects = 2;
    expect(await request().catch(() => 'rejected')).to.equal('rejected');
    expect(requests).to.have.length(2);
    expect(host.callCount).to.equal(1);
    expect(controller.getData().isLoggedIn).to.equal(false);
    await controller.retryAuthentication();
    expect(controller.getData().isLoggedIn).to.equal(true);
  });

  it('does not let a completed refresh timer cancel the next refresh', async () => {
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await request();
    await clock.tickAsync(14000);
    let answer!: (result: { token: string }) => void;
    host.returns(new Promise((resolve) => { answer = resolve; }));
    rejects = 1;
    const next = request();
    await clock.tickAsync(2000);
    answer({ token: 'host-token' });
    await clock.tickAsync(0);
    expect((await next).status).to.equal(200);
    expect(controller.getData().isLoggedIn).to.equal(true);
  });

  it('discards a host answer after changing sites', async () => {
    let answer!: (result: { token: string }) => void;
    host.returns(new Promise((resolve) => { answer = resolve; }));
    const pending = refreshAccessToken();
    store.dispatch(authSlice.actions.setSiteUrl('https://other.example'));
    answer({ token: 'wrong-site-token' });
    expect(await pending).to.equal(null);
    expect(store.getState()[AUTH_FEATURE_KEY].accessKey).to.equal('host-token');
  });
});
