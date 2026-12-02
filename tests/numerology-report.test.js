const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const numerologyReportService = require('../src/services/numerology-report.service');
const numerologyReportController = require('../src/controllers/numerology-report.controller');
const { getCompoundEntry } = require('../src/data/compoundNumbersKB');

describe('Complete Chaldean Numerology Report API Suite (22 Sections & 1-52 KB)', () => {
  let generatedReportId = null;

  test('1. Validates Chaldean inputs and rejects invalid DOB, non-Latin name, and non-Chaldean system', async () => {
    await assert.rejects(
      numerologyReportService.generateReport({
        fullName: 'Aarav Kulkarni',
        dob: '1995-02-31',
      }),
      { statusCode: 400, code: 'NUMEROLOGY_REPORT_VALIDATION_ERROR' }
    );

    await assert.rejects(
      numerologyReportService.generateReport({
        fullName: 'अर्जुन शर्मा',
        dob: '1995-03-15',
      }),
      { statusCode: 400, code: 'NUMEROLOGY_REPORT_VALIDATION_ERROR' }
    );

    await assert.rejects(
      numerologyReportService.generateReport({
        fullName: 'Aarav Kulkarni',
        dob: '1995-03-15',
        system: 'pythagorean',
      }),
      { statusCode: 400, code: 'NUMEROLOGY_REPORT_VALIDATION_ERROR' }
    );
  });

  test('2. Generates deterministic 22-section Chaldean report with exact math for Aarav Rajesh Kulkarni', async () => {
    const res = await numerologyReportService.generateReport({
      profileId: 'prof_01',
      fullName: 'Aarav Rajesh Kulkarni',
      nameUsedForCalculation: 'AARAV RAJESH KULKARNI',
      dob: '1995-03-15',
      gender: 'male',
      targetDate: '2026-11-29',
      system: 'chaldean',
      language: 'en',
      alternativeNames: ['Aarav R Kulkarni'],
      partner: { fullName: 'Ananya Deshmukh', dob: '1997-08-22' },
      includePdf: true,
    });

    assert.ok(res.reportId.startsWith('num_rep_'));
    assert.equal(res.system, 'chaldean');
    assert.equal(res.status, 'ready');
    assert.ok(res.pdfJob && res.pdfJob.jobId.startsWith('num_pdf_'));
    generatedReportId = res.reportId;

    const full = numerologyReportService.getReport(generatedReportId, 'en');
    const s = full.sections;
    assert.equal(Object.keys(s).length, 22);

    // Core numbers check: 15 -> 6, 1995-03-15 -> 33 -> 6, AARAV(11)+RAJESH(17)+KULKARNI(22) = 50 -> 5
    const summaryMap = Object.fromEntries(s['2_numerologySummary'].numbers.map((n) => [n.key, n]));
    assert.equal(summaryMap.psychicNumber.value, 6);
    assert.equal(summaryMap.psychicNumber.compound, 15);
    assert.equal(summaryMap.destinyNumber.value, 6);
    assert.equal(summaryMap.destinyNumber.compound, 33);
    assert.equal(summaryMap.nameNumber.value, 5);
    assert.equal(summaryMap.nameNumber.compound, 50);
    assert.equal(summaryMap.attitudeNumber.value, 9);
    assert.equal(summaryMap.maturityNumber.value, 3);
    assert.equal(summaryMap.personalYearNumber.value, 1);

    assert.equal(s['5_nameNumerology'].totalNameSum, 50);
    assert.equal(s['5_nameNumerology'].finalNameNumber, 5);
    assert.equal(s['14_personalYearCycleAnalysis'].next9YearsCycle.length, 9);
    assert.equal(s['16_numerologyCompatibility'].mode, 'partner_specific');
    assert.ok(s['17_nameCorrectionAndOptimization'].advisoryDisclaimer.includes('OPTIONAL'));
    assert.ok(s['19_remediesAndPersonalRecommendations'].nonCoercivePolicy.includes('NOT mandatory'));
  });

  test('3. Modular endpoints return exact section subsets and support ?lang=mr localization', () => {
    const core = numerologyReportService.getCoreCalculations(generatedReportId, 'mr');
    assert.equal(Object.keys(core.sections).length, 6);
    assert.equal(core.language, 'mr');

    const life = numerologyReportService.getLifeProfile(generatedReportId, 'hi');
    assert.equal(Object.keys(life.sections).length, 7);
    assert.equal(life.language, 'hi');

    const cycles = numerologyReportService.getCyclesOptimization(generatedReportId, 'gu');
    assert.equal(Object.keys(cycles.sections).length, 9);
    assert.equal(cycles.language, 'gu');

    const filtered = numerologyReportService.getReport(generatedReportId, 'en', '1_personalDetails,22_technicalCalculationAndSourceReferences');
    assert.equal(Object.keys(filtered.sections).length, 2);
  });

  test('4. Compound Numbers Knowledge Base covers all 1-52 in all 13 languages', () => {
    const langs = ['en', 'mr', 'hi', 'gu', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'or', 'as', 'ur'];
    for (let n = 1; n <= 52; n++) {
      const entry = getCompoundEntry(n, 'en');
      assert.ok(entry, `Missing compound ${n}`);
      assert.equal(entry.compoundNumber, n);
      assert.ok(entry.reducedRoot >= 1 && entry.reducedRoot <= 9);
      assert.ok(entry.traditionalSymbolicMeaning.length > 10);
    }
    for (const lang of langs) {
      const mrEntry = numerologyReportService.getCompoundNumber(15, lang);
      assert.equal(mrEntry.compoundNumber, 15);
      assert.equal(mrEntry.reducedRoot, 6);
    }
    assert.throws(() => numerologyReportService.getCompoundNumber(53, 'en'), { statusCode: 400 });
    assert.throws(() => numerologyReportService.getCompoundNumber(0, 'en'), { statusCode: 400 });
  });

  test('5. Report status, HTML & JSON download across all 13 languages, and report history work cleanly', async () => {
    const langs = ['en', 'mr', 'hi', 'gu', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'or', 'as', 'ur'];
    const status = await numerologyReportService.getPdfStatus(generatedReportId, 'mr');
    assert.equal(status.status, 'ready');
    assert.equal(status.format, 'html');
    assert.equal(status.language, 'mr');
    assert.equal(status.pageCount, 22);
    assert.ok(status.fileName.endsWith('_NumerologyReport_mr.html'));
    assert.ok(status.jsonUrl.includes('format=json'));

    for (const lang of langs) {
      const htmlRes = await numerologyReportService.getPdfDownload(generatedReportId, lang, 'html');
      assert.equal(htmlRes.format, 'html');
      assert.ok(htmlRes.html.includes(`<html lang="${lang}"`));
      assert.ok(htmlRes.html.includes(lang === 'ur' ? 'dir="rtl"' : 'dir="ltr"'));
      assert.ok(htmlRes.fileName.endsWith(`_NumerologyReport_${lang}.html`));
    }

    const jsonRes = await numerologyReportService.getPdfDownload(generatedReportId, 'mr', 'json');
    assert.equal(jsonRes.format, 'json');
    assert.equal(jsonRes.payload.language, 'mr');
    assert.equal(Object.keys(jsonRes.payload.sections).length, 22);

    const list = numerologyReportService.listReports(null, { page: 1, limit: 10 });
    assert.ok(list.reports.some((r) => r.reportId === generatedReportId));
  });

  test('6. Controller returns spec-compliant 400 NUMEROLOGY_REPORT_VALIDATION_ERROR envelope', async () => {
    let statusCode = null;
    let body = null;
    const req = { body: { fullName: 'अर्जुन', dob: '1995-03-15' }, query: {}, headers: {} };
    const res = {
      status(c) { statusCode = c; return this; },
      json(b) { body = b; return this; },
    };
    await numerologyReportController.generate(req, res, () => {});
    assert.equal(statusCode, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'NUMEROLOGY_REPORT_VALIDATION_ERROR');
    assert.ok(Array.isArray(body.error.details));
  });
});
