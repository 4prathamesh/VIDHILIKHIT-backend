// Controller for Complete 22-Section Chaldean Numerology Report APIs.
const numerologyReportService = require('../services/numerology-report.service');
const { success } = require('../utils/response');

class NumerologyReportController {
  async generate(req, res, next) {
    try {
      const userId = req.user?.userId || req.user?.id || null;
      const result = await numerologyReportService.generateReport(
        req.body,
        userId,
        req.lang || req.query?.lang || 'en'
      );
      return success(
        res,
        result,
        'Complete Chaldean numerology report generated successfully',
        201
      );
    } catch (err) {
      if (err.code === 'NUMEROLOGY_REPORT_VALIDATION_ERROR') {
        return res.status(400).json({
          success: false,
          error: {
            code: err.code,
            message: err.message,
            details: err.details || [],
          },
          timestamp: new Date().toISOString(),
        });
      }
      next(err);
    }
  }

  async getReport(req, res, next) {
    try {
      const { reportId } = req.params;
      const { lang, sections } = req.query;
      const result = numerologyReportService.getReport(
        reportId,
        lang || req.lang,
        sections
      );
      return success(res, result, 'Complete numerology report retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getCoreCalculations(req, res, next) {
    try {
      const { reportId } = req.params;
      const result = numerologyReportService.getCoreCalculations(
        reportId,
        req.query.lang || req.lang
      );
      return success(res, result, 'Core numerology calculations retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getLifeProfile(req, res, next) {
    try {
      const { reportId } = req.params;
      const result = numerologyReportService.getLifeProfile(
        reportId,
        req.query.lang || req.lang
      );
      return success(res, result, 'Numerology life profile retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getCyclesOptimization(req, res, next) {
    try {
      const { reportId } = req.params;
      const result = numerologyReportService.getCyclesOptimization(
        reportId,
        req.query.lang || req.lang
      );
      return success(res, result, 'Numerology cycles and optimization retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getPdfStatus(req, res, next) {
    try {
      const { reportId } = req.params;
      const result = await numerologyReportService.getPdfStatus(
        reportId,
        req.query.lang || req.lang
      );
      return success(res, result, 'Numerology PDF status retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async downloadPdf(req, res, next) {
    try {
      const { reportId } = req.params;
      const format = req.query.format || 'html';
      const result = await numerologyReportService.getPdfDownload(
        reportId,
        req.query.lang || req.lang,
        format
      );
      if (result.format === 'json') {
        return success(res, result.payload, 'Numerology report retrieved successfully', 200);
      }
      res.set({
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `inline; filename="${result.fileName}"`,
      });
      return res.status(200).send(result.html);
    } catch (err) {
      next(err);
    }
  }

  async listReports(req, res, next) {
    try {
      const userId = req.user?.userId || req.user?.id || null;
      const result = numerologyReportService.listReports(userId, req.query);
      return success(res, result, 'Numerology reports listed successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getCompoundNumber(req, res, next) {
    try {
      const { compoundNumber } = req.params;
      const result = numerologyReportService.getCompoundNumber(
        compoundNumber,
        req.query.lang || req.lang
      );
      return success(res, result, 'Compound number details retrieved successfully', 200);
    } catch (err) {
      if (err.code === 'NUMEROLOGY_REPORT_VALIDATION_ERROR') {
        return res.status(400).json({
          success: false,
          error: {
            code: err.code,
            message: err.message,
            details: err.details || [],
          },
          timestamp: new Date().toISOString(),
        });
      }
      next(err);
    }
  }
}

module.exports = new NumerologyReportController();
