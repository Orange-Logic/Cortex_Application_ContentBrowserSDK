export enum GetAccessKeyResponseCode {
  Authorized = 'Authorized',
  RepeatRequest = 'RepeatRequest',
  NotAuthorized = 'NotAuthorized',
}

export type RequestAuthorizeRes = {
  nonce: string;
  requestID: string;
};

export type GetAccessKeyRes = {
  accessKey?: string;
  code: GetAccessKeyResponseCode;
  message?: string;
};

export type GetAccessTokenRes = {
  accessToken?: string;
  success: boolean;
};

export type OAuthRes = {
  accessKey?: string;
  accessToken?: string;
  siteUrl: string;
};

/** Information about the API request that caused the host token to be requested again. */
export type TokenRequestOptions = {
  rejectedToken?: string;
};

/** The SDK answers this event even when the host returns the same token or no token. */
export type TokenRefreshRequest = TokenRequestOptions & {
  resolve: (token: string | null, useBearerToken?: boolean) => void;
};

export type UserInfo = {
  avatar?: string;
  email?: string;
  favoriteFolderRecordID?: string;
  fullName?: string;
  loginID?: string;
};
