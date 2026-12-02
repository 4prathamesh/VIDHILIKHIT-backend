// DAO for 26-Section Advanced Matchmaking Reports and HTML/JSON export state.
const crypto = require('crypto');

class MatchmakingReportDao {
  constructor() {
    this.reports = new Map();
  }

  generateReportId(dateStr = null) {
    const stamp = (dateStr || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
    const suffix = crypto.randomInt(1000, 9999);
    let id = `mm_rep_${stamp}_${suffix}`;
    while (this.reports.has(id)) {
      id = `mm_rep_${stamp}_${crypto.randomInt(1000, 9999)}`;
    }
    return id;
  }

  generateMatchId() {
    return `match_${crypto.randomInt(10000, 99999)}`;
  }

  generatePdfJobId() {
    return `mm_pdf_${crypto.randomInt(10000, 99999)}`;
  }

  saveReport(record) {
    this.reports.set(record.reportId, record);
    return record;
  }

  getById(reportId) {
    return this.reports.get(reportId) || null;
  }

  listByUser(userId, { profileId = null, page = 1, limit = 10 } = {}) {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));

    let items = Array.from(this.reports.values());
    if (userId) {
      items = items.filter((r) => r.userId === userId || r.userId === null);
    }
    if (profileId) {
      items = items.filter((r) => r.profileId === profileId);
    }

    items.sort((a, b) => new Date(b.generatedAt) - new Date(a.generatedAt));

    const total = items.length;
    const start = (safePage - 1) * safeLimit;
    const paged = items.slice(start, start + safeLimit);

    return {
      reports: paged.map((r) => ({
        reportId: r.reportId,
        matchId: r.matchId,
        profileId: r.profileId || null,
        personAName: r.personA.fullName,
        personBName: r.personB.fullName,
        totalGunas: r.totalGunas,
        verdictCategory: r.verdictCategory,
        language: r.language,
        generatedAt: r.generatedAt,
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
      },
    };
  }
}

module.exports = new MatchmakingReportDao();
