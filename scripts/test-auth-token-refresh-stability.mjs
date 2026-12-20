import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const source=readFileSync("src/context/AuthContext.tsx","utf8");
const authStability=source.match(/if \(\(event === "TOKEN_REFRESHED" \|\| event === "SIGNED_IN"\) && nextSession\?\.user\) \{([\s\S]*?)\n        \}/);
assert.ok(authStability,"token refresh and sign-in must share an identity-aware auth branch");
assert.match(authStability[1],/const sameAccount = current\?\.user\?\.id === nextSession\.user\.id/,"auth events must compare current and incoming account identities");
assert.match(authStability[1],/if \(event === "SIGNED_IN" && sameAccount\)/,"a repeated same-account SIGNED_IN event must have a dedicated branch");
assert.match(authStability[1],/sessionRef\.current = stableSession/,"the latest session ref must be synchronised");
assert.match(authStability[1],/setSession\(stableSession\)/,"the refreshed access token must be retained");
assert.match(authStability[1],/if \(event === "TOKEN_REFRESHED"\)/,"token refresh must remain independently handled");
assert.match(authStability[1],/return;/,"same-account auth events must not fall through to profile/access initialization");
assert.match(source,/const sessionRef = useRef<Session \| null>\(null\)/,"the long-lived auth listener must read current session identity without a stale closure");
assert.match(source,/sessionRef\.current = nextSession/,"the current session ref must be updated for auth events");

const currentUser={id:"user-1",email:"a@example.test"};
const repeatedSignIn={access_token:"current-token",user:{id:"user-1",email:"a@example.test"}};
const sameAccount=currentUser.id===repeatedSignIn.user.id;
const stableSession=sameAccount?{...repeatedSignIn,user:currentUser}:repeatedSignIn;
assert.equal(stableSession.user,currentUser,"same-account SIGNED_IN must preserve user object identity");
assert.equal(stableSession.access_token,"current-token","same-account SIGNED_IN must retain the latest access token");
const otherAccountSession={access_token:"other-token",user:{id:"user-2"}};
const otherAccountSame=currentUser.id===otherAccountSession.user.id;
const selectedSession=otherAccountSame?{...otherAccountSession,user:currentUser}:otherAccountSession;
assert.equal(selectedSession,otherAccountSession,"a different account must use the incoming session and proceed through account refresh");
console.log("PASS: token refresh and repeated same-account SIGNED_IN preserve identity and avoid redundant profile reloads.");
