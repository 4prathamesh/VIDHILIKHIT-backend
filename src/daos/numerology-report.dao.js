// DAO for 22-section Complete Numerology Reports and PDF job state.
const crypto = require('crypto');

class NumerologyReportDao {
  constructor() {
    this.reports = new Map();
  }

  generateReportId(dateStr = null) {
    const stamp = (dateStr || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
    const suffix = crypto.randomInt(1000, 9999);
    let id = `num_rep_${stamp}_${suffix}`;
    while (this.reports.has(id)) {
      id = `num_rep_${stamp}_${crypto.randomInt(1000, 9999)}`;
    }
    return id;
  }

  generatePdfJobId() {
    return `num_pdf_${crypto.randomInt(10000, 99999)}`;
  }

  saveReport(record) {
    this.reports.set(record.reportId, record);
    return record;
  }

  getById(reportId) {
    return this.reports.get(reportId) || null;
  }

  updatePdfJob(reportId, pdfJobPatch) {
    const existing = this.reports.get(reportId);
    if (!existing) return null;
    existing.pdfJob = {
      ...(existing.pdfJob || {}),
      ...pdfJobPatch,
    };
    this.reports.set(reportId, existing);
    return existing;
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
        profileId: r.profileId || null,
        fullName: r.fullName,
        dob: r.dob,
        psychicNumber: r.summaryNumbers.psychicNumber,
        destinyNumber: r.summaryNumbers.destinyNumber,
        nameNumber: r.summaryNumbers.nameNumber,
        compoundNameNumber: r.summaryNumbers.compoundNameNumber,
        system: r.system,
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

module.exports = new NumerologyReportDao();
