// Controller for 26-Section Advanced Vedic Matchmaking Report APIs.
const matchmakingReportService = require('../services/matchmaking-report.service');
const { success } = require('../utils/response');

class MatchmakingReportController {
  async generate(req, res, next) {
    try {
      const userId = req.user?.userId || req.user?.id || null;
      const result = await matchmakingReportService.generateReport(
        req.body,
        userId,
        req.lang || req.query?.lang || 'en'
      );
      return success(res, result, 'Advanced matchmaking report generated successfully', 201);
    } catch (err) {
      next(err);
    }
  }

  async getReport(req, res, next) {
    try {
      const { reportId } = req.params;
      const { lang, sections } = req.query;
      const result = matchmakingReportService.getReport(reportId, lang || req.lang, sections);
      return success(res, result, 'Advanced matchmaking report retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getKundaliComparison(req, res, next) {
    try {
      const { reportId } = req.params;
      const keys = [
        '1_couplePersonalDetails',
        '2_individualKundaliSummary',
        '8_seventhHouseAnalysis',
        '9_navamshaChartAnalysis',
        '10_venusAndJupiterAnalysis',
      ];
      const result = matchmakingReportService.getSubset(reportId, keys, req.query.lang || req.lang);
      return success(res, result, 'Kundali comparison retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getAshtakootaDoshas(req, res, next) {
    try {
      const { reportId } = req.params;
      const keys = [
        '3_ashtakootaGunaMilan',
        '4_ashtakootaDetailedAnalysis',
        '5_mangalDoshaAnalysis',
        '6_nadiDoshaAnalysis',
        '7_bhakootDoshaAnalysis',
        '20_kujaOtherDoshaAndYogaAnalysis',
      ];
      const result = matchmakingReportService.getSubset(reportId, keys, req.query.lang || req.lang);
      return success(res, result, 'Ashtakoota and Dosha analysis retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getLifeCompatibility(req, res, next) {
    try {
      const { reportId } = req.params;
      const keys = [
        '11_emotionalAndMentalCompatibility',
        '12_loveAndRomanticCompatibility',
        '13_physicalAndPersonalityCompatibility',
        '14_financialAndWealthCompatibility',
        '15_careerAndProfessionalCompatibility',
        '16_familyAndDomesticLife',
        '17_childrenAndProgenyAnalysis',
        '18_dashaCompatibility',
        '19_transitCompatibility',
      ];
      const result = matchmakingReportService.getSubset(reportId, keys, req.query.lang || req.lang);
      return success(res, result, 'Life compatibility analysis retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getVerdictReferences(req, res, next) {
    try {
      const { reportId } = req.params;
      const keys = [
        '21_overallCompatibilityScore',
        '22_strengthsOfRelationship',
        '23_possibleChallenges',
        '24_remediesAndRecommendations',
        '25_finalMatchmakingVerdict',
        '26_technicalCalculationAndSourceReferences',
      ];
      const result = matchmakingReportService.getSubset(reportId, keys, req.query.lang || req.lang);
      return success(res, result, 'Verdict and technical references retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async getPdfStatus(req, res, next) {
    try {
      const { reportId } = req.params;
      const result = matchmakingReportService.getPdfStatus(reportId, req.query.lang || req.lang);
      return success(res, result, 'PDF status retrieved successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  async downloadPdf(req, res, next) {
    try {
      const { reportId } = req.params;
      const format = req.query.format || 'html';
      const result = matchmakingReportService.getPdfDownload(reportId, req.query.lang || req.lang, format);
      if (result.format === 'json') {
        return success(res, result.payload, 'Advanced matchmaking report retrieved successfully', 200);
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
      const result = matchmakingReportService.listReports(userId, req.query);
      return success(res, result, 'Matchmaking reports listed successfully', 200);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new MatchmakingReportController();
