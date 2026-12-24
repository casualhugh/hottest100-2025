migrate(app => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new BoolField({ name: "rule_admin", hidden: true }));
  app.save(users);
}, app => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.removeByName("rule_admin");
  app.save(users);
});
