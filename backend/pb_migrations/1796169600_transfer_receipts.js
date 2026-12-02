migrate(app => {
  const users = app.findCollectionByNameOrId("users");
  app.save(new Collection({ name: "guest_transfers", type: "base", listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: "proof_hash", type: "text", required: true, max: 64 },
      { name: "user", type: "relation", collectionId: users.id, maxSelect: 1, cascadeDelete: true, required: true }
    ], indexes: ["CREATE UNIQUE INDEX idx_guest_transfer_proof ON guest_transfers (proof_hash)"] }));
}, app => app.delete(app.findCollectionByNameOrId("guest_transfers")));
