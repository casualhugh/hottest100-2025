migrate(app => {
  const users = app.findCollectionByNameOrId("users");
  users.otp.enabled = true;
  users.otp.length = 8;
  users.otp.duration = 600;
  users.otp.emailTemplate.subject = "Your Hottest 100 sign-in code";
  users.otp.emailTemplate.body = '<p>Your Hottest 100 The Game sign-in code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">{OTP}</p><p>This code expires in 10 minutes. If you did not request it, you can ignore this email. Do not share this code.</p>';
  // Keep direct account creation locked to the existing OAuth context. The OTP
  // request hook provisions missing accounts without returning a login token.
  app.save(users);
  app.save(new Collection({ name: "email_login_limits", type: "base",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: "email_hash", type: "text", required: true, max: 64 },
      { name: "requested_at", type: "date", required: true }
    ], indexes: ["CREATE UNIQUE INDEX idx_email_login_limit ON email_login_limits (email_hash)"]
  }));
  const settings = app.settings();
  settings.rateLimits.enabled = true;
  settings.rateLimits.rules = [
    { label: "POST /api/collections/users/request-otp", duration: 60, maxRequests: 3 },
    { label: "POST /api/collections/users/auth-with-otp", duration: 60, maxRequests: 10 },
    ...settings.rateLimits.rules
  ];
  app.save(settings);
}, () => { throw new Error("Restore a backup or disable users OTP manually; automatic account/schema rollback is not supported."); });
