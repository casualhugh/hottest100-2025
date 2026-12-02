migrate(app => {
  const settings = app.settings();
  settings.rateLimits.enabled = true;
  settings.rateLimits.rules = [
    { label: "POST /api/hottest/feedback", duration: 60, maxRequests: 10 },
    { label: "POST /api/hottest/guest", duration: 60, maxRequests: 120 },
    { label: "POST /api/hottest/pair", duration: 60, maxRequests: 30 },
    { label: "/api/hottest/", duration: 60, maxRequests: 1800 },
    { label: "*:auth", duration: 60, maxRequests: 120 }
  ];
  app.save(settings);
});
