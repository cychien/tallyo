/**
 * Google Search Console: the search queries that bring a site's visitors from Google, which no
 * referrer carries since Google stopped sending them. An admin grants read access through Google's
 * OAuth (connect.ts), the minute job imports Search Analytics rows into ClickHouse (sync.ts), and the
 * analytics engine reads them back beside the site's own revenue.
 */
export { CALLBACK_PATH, completeConnect, type ConnectOutcome, connectUrl, type SearchConsoleKit } from "./connect.js";
export { GrantRevoked, type Property, type SearchConsoleApi, searchConsoleApi } from "./google.js";
export { matchingProperty } from "./properties.js";
export { sealer, stateSigner } from "./secrets.js";
export { addDays, forgetRows, googleToday, HISTORY_DAYS, importNow, type SyncDeps, syncSearchConsole } from "./sync.js";
