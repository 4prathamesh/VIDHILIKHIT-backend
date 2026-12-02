// Assumption: Matchmaking endpoints can be accessed with authentication.
const express = require('express');
const matchmakingController = require('../controllers/matchmaking.controller');
const matchmakingReportController = require('../controllers/matchmaking-report.controller');
const authenticate = require('../middlewares/auth.middleware');
const validate = require('../middlewares/validate.middleware');
const { calculateMatchSchema } = require('../validations/matchmaking.validation');
const { generateMatchmakingReportSchema } = require('../validations/matchmaking-report.validation');

const router = express.Router();

router.use(authenticate);

/**
 * @route   POST /api/v1/matchmaking/calculate
 * @desc    Calculate compatibility report
 * @access  Private
 */
router.post('/calculate', validate(calculateMatchSchema), (req, res, next) => {
  matchmakingController.calculateMatch(req, res, next);
});

/**
 * @route   GET /api/v1/matchmaking/:matchId/details
 * @desc    Get detailed Ashtakoota breakdown and 7 aspects
 * @access  Private
 */
router.get('/:matchId/details', (req, res, next) => {
  matchmakingController.getMatchDetails(req, res, next);
});

// 26-Section Advanced Matchmaking Report APIs
router.post('/report/generate', validate(generateMatchmakingReportSchema), (req, res, next) => {
  matchmakingReportController.generate(req, res, next);
});
router.get('/reports', (req, res, next) => {
  matchmakingReportController.listReports(req, res, next);
});
router.get('/report/:reportId/kundali-comparison', (req, res, next) => {
  matchmakingReportController.getKundaliComparison(req, res, next);
});
router.get('/report/:reportId/ashtakoota-doshas', (req, res, next) => {
  matchmakingReportController.getAshtakootaDoshas(req, res, next);
});
router.get('/report/:reportId/life-compatibility', (req, res, next) => {
  matchmakingReportController.getLifeCompatibility(req, res, next);
});
router.get('/report/:reportId/verdict-references', (req, res, next) => {
  matchmakingReportController.getVerdictReferences(req, res, next);
});
router.get('/report/:reportId/pdf/status', (req, res, next) => {
  matchmakingReportController.getPdfStatus(req, res, next);
});
router.get('/report/:reportId/pdf/download', (req, res, next) => {
  matchmakingReportController.downloadPdf(req, res, next);
});
router.get('/report/:reportId', (req, res, next) => {
  matchmakingReportController.getReport(req, res, next);
});

module.exports = router;

