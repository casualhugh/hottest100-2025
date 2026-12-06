migrate(app => {
  const events = app.findCollectionByNameOrId("events");
  const songs = app.findCollectionByNameOrId("songs");
  app.save(new Collection({ name: "rule_suggestions", type: "base",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: "event", type: "relation", collectionId: events.id, maxSelect: 1, required: true },
      { name: "song", type: "relation", collectionId: songs.id, maxSelect: 1, required: true },
      { name: "rule", type: "text", required: true, max: 500 },
      { name: "status", type: "select", values: ["pending", "accepted", "rejected"], maxSelect: 1, required: true },
      { name: "submitted_at", type: "date", required: true }
    ]
  }));
  const settings = app.settings();
  settings.rateLimits.enabled = true;
  settings.rateLimits.rules = [
    { label: "POST /api/hottest/rule-suggestions", duration: 60, maxRequests: 5 },
    ...settings.rateLimits.rules
  ];
  app.save(settings);
}, () => { throw new Error("Remove rule_suggestions manually if its submissions are no longer needed."); });
