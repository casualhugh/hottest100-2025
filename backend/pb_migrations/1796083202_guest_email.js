migrate(app => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.getByName("email").required = false;
  app.save(users);
});
