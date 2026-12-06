module.exports = {
  state(event) {
    const closes = Date.parse(event.getString("starts_at")) - 7 * 86400000;
    const now = Date.now();
    return { year: event.getInt("year"), closes_at: Number.isFinite(closes) ? new Date(closes).toISOString() : null,
      server_time: new Date(now).toISOString(), open: event.getBool("enabled") && event.getString("phase") !== "finished" && event.getString("phase") !== "live" && now < closes };
  }
};
