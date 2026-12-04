// Native PocketBase OTP verifies email ownership and issues the auth token.
// Missing accounts must be provisioned explicitly: requestOTP alone never signs up.
onRecordRequestOTPRequest((e) => {
  if (!e.app.settings().smtp.enabled) throw new ApiError(503, "Email sign-in is temporarily unavailable. Please use Google or try again later.");
  const body = e.requestInfo().body || {};
  const email = String(body.email || "").trim().toLowerCase();
  // PocketBase validates the email before invoking this hook.
  const hash = $security.sha256(email);
  const now = Date.now();
  e.app.runInTransaction(app => {
    const limits = app.findRecordsByFilter("email_login_limits", "email_hash = {:hash}", "", 1, 0, { hash });
    const previous = limits[0];
    if (previous && now - Date.parse(previous.getString("requested_at")) < 60000) {
      throw new TooManyRequestsError("Please wait a minute before requesting another code.");
    }
    const limit = previous || new Record(app.findCollectionByNameOrId("email_login_limits"));
    limit.set("email_hash", hash);
    limit.set("requested_at", new Date(now).toISOString());
    app.save(limit);
    if (!e.record) {
      // Recheck inside the transaction so concurrent requests cannot duplicate users.
      const existing = app.findRecordsByFilter("users", "email:lower = {:email}", "", 1, 0, { email });
      if (existing.length) e.record = existing[0];
      else {
        const user = new Record(app.findCollectionByNameOrId("users"));
        user.set("email", email);
        user.set("verified", false);
        user.set("guest", false);
        user.set("name", "Player");
        user.setRandomPassword();
        app.save(user);
        e.record = user;
      }
    }
  });
  // Existing accounts, names and provider links are left unchanged. Never
  // return account existence, passwords or an auth token from the request step.
  return e.next();
}, "users");

cronAdd("email_login_limit_cleanup", "15 17 * * *", () => {
  const cutoff = new Date(Date.now() - 2 * 86400000).toISOString();
  const old = $app.findRecordsByFilter("email_login_limits", "requested_at < {:cutoff}", "requested_at", 500, 0, { cutoff });
  for (const record of old) $app.delete(record);
});
