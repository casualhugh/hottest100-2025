migrate(app => {
  const users = app.findCollectionByNameOrId("users");
  // PocketBase evaluates createRule during first-time OAuth sign-in too.
  // Context is assigned by the server, not by a caller's JSON or headers.
  users.createRule = '@request.context = "oauth2"';
  app.save(users);
}, app => {
  const users = app.findCollectionByNameOrId("users");
  users.createRule = null;
  app.save(users);
});
