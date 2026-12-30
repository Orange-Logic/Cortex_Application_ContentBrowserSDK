# Host token refresh and recovery

When `open({ onRequestToken })` is used, the host owns OAuth renewal. The callback
returns a token string. CBSDK sends it in the Bearer authorization header; it does
not exchange it as a Cortex integration access key.

The callback optionally receives `{ rejectedToken?: string }`. On an API 401,
`rejectedToken` is the token that request actually used. Hosts can use this to
report rejections to their existing token holder. An initial request has no
rejected token. Existing callbacks that take no arguments remain supported.

A refresh result completes the waiting request even when the token is unchanged.
The failed API request is replayed once, using the returned credentials immediately.
Concurrent callers share the refresh result, including failure. An empty result,
exception or a host callback that does not answer within 15 seconds leaves the
host session intact and ends the pending attempt. A later host answer cannot
update another site/session or finish a different retry.

If refresh fails, or the replay is also unauthorized, the browser offers **Retry**.
Retry requests the host token again and reloads the browser's data; it also works
with an unchanged token after a transient server failure. A 403 does not initiate
token renewal. Site-session (cookie) mode keeps its existing expired-session view.

FileOnDemand reports rejected tokens through its existing rejection threshold,
cooldown and refresh backoff. It also recreates the browser on an explicit reopen,
so a failed instance is never retained as the only way back into the browser.
