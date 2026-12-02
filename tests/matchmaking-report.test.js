const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const matchmakingReportService = require('../src/services/matchmaking-report.service');
const matchmakingReportController = require('../src/controllers/matchmaking-report.controller');

describe('Advanced Matchmaking Report API Suite (26 Sections & 13 Languages)', () => {
  let generatedReportId = null;

  test('1. Generates complete 26-section report with independent D1/D9 calculations and TOB warning', async () => {
    const res = await matchmakingReportService.generateReport({
      matchId: 'match_83921',
      profileId: 'prof_01',
      language: 'en',
      personA: {
        role: 'groom',
        fullName: 'Aarav Rajesh Kulkarni',
        gender: 'male',
        dob: '1995-03-15',
        tob: '10:30',
        tobChoice: 'exact',
        pob: 'Pune, Maharashtra, India',
        latitude: 18.5204,
        longitude: 73.8567,
        timeZone: 'Asia/Kolkata',
      },
      personB: {
        role: 'bride',
        fullName: 'Ananya Vivek Deshmukh',
        gender: 'female',
        dob: '1997-08-22',
        tob: '14:15',
        tobChoice: 'approximate',
        pob: 'Mumbai, Maharashtra, India',
        latitude: 19.076,
        longitude: 72.8777,
        timeZone: 'Asia/Kolkata',
      },
    });

    assert.ok(res.reportId.startsWith('mm_rep_'));
    assert.equal(res.matchId, 'match_83921');
    assert.equal(res.status, 'ready');
    generatedReportId = res.reportId;

    const full = matchmakingReportService.getReport(generatedReportId, 'en');
    const s = full.sections;
    assert.equal(Object.keys(s).length, 26);

    assert.equal(s['1_couplePersonalDetails'].verificationSummary.bothChartsComputedIndependently, true);
    assert.ok(s['1_couplePersonalDetails'].verificationSummary.birthTimeUncertaintyWarning.includes('approximate'));
    assert.equal(s['2_individualKundaliSummary'].personA.navamshaPlanetaryPositions.length, 9);
    assert.equal(s['2_individualKundaliSummary'].personB.navamshaPlanetaryPositions.length, 9);
    assert.equal(s['3_ashtakootaGunaMilan'].kootas.length, 8);
    assert.equal(s['3_ashtakootaGunaMilan'].totalMaximum, 36);
    assert.equal(s['4_ashtakootaDetailedAnalysis'].length, 8);
    assert.ok(s['17_childrenAndProgenyAnalysis'].medicalDisclaimer.includes('NOT constitute medical'));
    assert.ok(s['24_remediesAndRecommendations'].nonCoercivePolicy.includes('No expensive gemstones'));
    assert.ok(['Highly Compatible', 'Good Compatibility', 'Moderate Compatibility', 'Requires Deeper Consideration'].includes(s['25_finalMatchmakingVerdict'].verdictCategory));
  });

  test('2. Modular endpoints return exact section subsets and ?sections= filtering works', () => {
    const kc = matchmakingReportService.getSubset(
      generatedReportId,
      ['1_couplePersonalDetails', '2_individualKundaliSummary', '8_seventhHouseAnalysis', '9_navamshaChartAnalysis', '10_venusAndJupiterAnalysis'],
      'mr'
    );
    assert.equal(Object.keys(kc.sections).length, 5);
    assert.equal(kc.language, 'mr');

    const ad = matchmakingReportService.getSubset(
      generatedReportId,
      ['3_ashtakootaGunaMilan', '4_ashtakootaDetailedAnalysis', '5_mangalDoshaAnalysis', '6_nadiDoshaAnalysis', '7_bhakootDoshaAnalysis', '20_kujaOtherDoshaAndYogaAnalysis'],
      'hi'
    );
    assert.equal(Object.keys(ad.sections).length, 6);

    const filtered = matchmakingReportService.getReport(generatedReportId, 'en', '1_couplePersonalDetails,25_finalMatchmakingVerdict');
    assert.equal(Object.keys(filtered.sections).length, 2);
  });

  test('3. HTML & JSON downloads and status work across all 13 languages (including RTL Urdu)', () => {
    const langs = ['en', 'mr', 'hi', 'gu', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'or', 'as', 'ur'];
    const status = matchmakingReportService.getPdfStatus(generatedReportId, 'mr');
    assert.equal(status.status, 'ready');
    assert.equal(status.format, 'html');
    assert.equal(status.pageCount, 26);
    assert.ok(status.fileName.endsWith('_MatchmakingReport_mr.html'));

    for (const lang of langs) {
      const htmlRes = matchmakingReportService.getPdfDownload(generatedReportId, lang, 'html');
      assert.equal(htmlRes.format, 'html');
      assert.ok(htmlRes.html.includes(`<html lang="${lang}"`));
      assert.ok(htmlRes.html.includes(lang === 'ur' ? 'dir="rtl"' : 'dir="ltr"'));
    }

    const jsonRes = matchmakingReportService.getPdfDownload(generatedReportId, 'mr', 'json');
    assert.equal(jsonRes.format, 'json');
    assert.equal(Object.keys(jsonRes.payload.sections).length, 26);

    const list = matchmakingReportService.listReports(null, { page: 1, limit: 10 });
    assert.ok(list.reports.some((r) => r.reportId === generatedReportId));
  });

  test('4. Controller supports person1/person2 aliases and returns 201', async () => {
    let status = null;
    let body = null;
    const req = {
      body: {
        person1: { fullName: 'Rahul', dob: '1994-05-10', tob: '09:00', gender: 'male' },
        person2: { fullName: 'Priya', dob: '1996-11-12', tob: '16:20', gender: 'female' },
      },
      query: {},
      headers: {},
      lang: 'mr',
    };
    const res = {
      status(c) { status = c; return this; },
      json(b) { body = b; return this; },
    };
    await matchmakingReportController.generate(req, res, (err) => { throw err; });
    assert.equal(status, 201);
    assert.equal(body.success, true);
    assert.ok(body.data.reportId.startsWith('mm_rep_'));
  });
});
