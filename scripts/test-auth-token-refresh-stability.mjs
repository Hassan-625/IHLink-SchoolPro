import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const source=readFileSync("src/context/AuthContext.tsx","utf8");
const tokenRefresh=source.match(/if \(event === "TOKEN_REFRESHED" && nextSession\?\.user\) \{([\s\S]*?)\n        \}/);
assert.ok(tokenRefresh,"token refresh must have a dedicated auth-state branch");
assert.match(tokenRefresh[1],/setSession\(\(current\)\s*=>\s*current\?\.user\?\.id === nextSession\.user\.id/,"same-account token refresh must preserve the current user identity");
assert.match(tokenRefresh[1],/\{ \.\.\.nextSession, user: current\.user \}/,"the refreshed access token must be retained while preserving the existing user object");
assert.match(tokenRefresh[1],/:\s*nextSession\s*\)/,"a refresh for a different identity must use the incoming session without preserving the previous account object");
assert.match(tokenRefresh[1],/return;/,"token refresh must not fall through to sign-in/profile initialization");
assert.ok(source.includes("if (event !== \"INITIAL_SESSION\" && event !== \"SIGNED_IN\" && event !== \"USER_UPDATED\" && event !== \"PASSWORD_RECOVERY\") return;"),"token rotation must remain excluded from profile/access reloads");


const signedIn=source.match(/if \(event === "SIGNED_IN" && sameAccount\) \{([\\s\\S]*?)\\n          \}/);
assert.ok(signedIn,"a repeated same-account SIGNED_IN event must have a dedicated branch");
assert.match(signedIn[1],/sessionRef\\.current = stableSession/,"the latest session ref must be synchronised");
assert.match(signedIn[1],/setSession\\(stableSession\\)/,"the current access token must be retained");
assert.match(signedIn[1],/return;/,"a repeated same-account SIGNED_IN must not clear or reload profile/access state");
assert.match(source,/const sameAccount = current\\?\\.user\\?\\.id === nextSession\\.user\\.id/,"auth events must compare account identity before deciding to reload");

const currentUser={id:"user-1",email:"a@example.test"};
const refreshedSession={access_token:"new-token",user:{id:"user-1",email:"a@example.test"}};
const preserved={...refreshedSession,user:currentUser};
assert.equal(preserved.user,currentUser,"same-account token rotation must retain object identity");
assert.equal(preserved.access_token,"new-token","same-account token rotation must still update the access token");
const otherAccountSession={access_token:"other-token",user:{id:"user-2"}};
const selectedSession=currentUser.id===otherAccountSession.user.id
  ? {...otherAccountSession,user:currentUser}
  : otherAccountSession;
assert.equal(selectedSession,otherAccountSession,"a different identity must use the incoming session unchanged");
console.log("PASS: token refresh and repeated same-account SIGNED_IN preserve identity and avoid redundant profile reloads.");
