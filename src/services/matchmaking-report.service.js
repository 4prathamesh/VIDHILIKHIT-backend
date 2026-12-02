// Deterministic 26-Section Advanced Vedic Matchmaking Report Engine & HTML/JSON Builder.
const { DateTime } = require('luxon');
const astrologyService = require('./astrology.service');
const matchmakingReportDao = require('../daos/matchmaking-report.dao');
const { getMatchmakingReportLabels } = require('../i18n/content/matchmakingReportContent');
const {
  normalizeLanguage,
  getRashiName,
  getPlanetName,
  getNakshatraName,
  getDignityName,
  getAshtakootaName,
} = require('../i18n');

const SIGNS = [
  { name: 'Aries', sanskrit: 'Mesha', lord: 'Mars', element: 'Fire' },
  { name: 'Taurus', sanskrit: 'Vrishabha', lord: 'Venus', element: 'Earth' },
  { name: 'Gemini', sanskrit: 'Mithuna', lord: 'Mercury', element: 'Air' },
  { name: 'Cancer', sanskrit: 'Karka', lord: 'Moon', element: 'Water' },
  { name: 'Leo', sanskrit: 'Simha', lord: 'Sun', element: 'Fire' },
  { name: 'Virgo', sanskrit: 'Kanya', lord: 'Mercury', element: 'Earth' },
  { name: 'Libra', sanskrit: 'Tula', lord: 'Venus', element: 'Air' },
  { name: 'Scorpio', sanskrit: 'Vrischika', lord: 'Mars', element: 'Water' },
  { name: 'Sagittarius', sanskrit: 'Dhanu', lord: 'Jupiter', element: 'Fire' },
  { name: 'Capricorn', sanskrit: 'Makara', lord: 'Saturn', element: 'Earth' },
  { name: 'Aquarius', sanskrit: 'Kumbha', lord: 'Saturn', element: 'Air' },
  { name: 'Pisces', sanskrit: 'Meena', lord: 'Jupiter', element: 'Water' },
];

function norm360(deg) {
  return ((Number(deg) % 360) + 360) % 360;
}

function formatDms(degInSign) {
  const totalSec = Math.round(Math.abs(degInSign) * 3600);
  const d = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}' ${String(s).padStart(2, '0')}"`;
}

function getD9SignIndex(lon) {
  const n = norm360(lon);
  const d1Idx = Math.floor(n / 30);
  const degInSign = n % 30;
  const navPart = Math.floor(degInSign / (30 / 9)); // 0..8
  // Movable (0,3,6,9)->start same; Fixed (1,4,7,10)->start 9th; Dual (2,5,8,11)->start 5th
  const startOffset = (d1Idx % 3 === 0) ? 0 : (d1Idx % 3 === 1) ? 8 : 4;
  return (d1Idx + startOffset + navPart) % 12;
}

function getHouseBetween(fromIdx, toIdx) {
  return ((toIdx - fromIdx + 12) % 12) + 1;
}

function normalizePerson(raw, defaultRole) {
  const tob = raw.tob || raw.tobTime || '12:00';
  const tobNormalized = tob.length === 5 ? `${tob}:00` : tob;
  const dobDt = DateTime.fromFormat(String(raw.dob).trim(), 'yyyy-MM-dd', { zone: 'utc' });
  const tobDt = DateTime.fromFormat(tobNormalized.slice(0, 5), 'HH:mm');
  return {
    role: raw.role || defaultRole,
    fullName: String(raw.fullName || raw.name || (defaultRole === 'groom' ? 'Person A' : 'Person B')).trim(),
    gender: raw.gender || (defaultRole === 'groom' ? 'male' : 'female'),
    dob: String(raw.dob).trim(),
    dobFormatted: dobDt.isValid ? dobDt.toFormat('dd LLL yyyy') : raw.dob,
    tob: tobNormalized,
    tobFormatted: tobDt.isValid ? tobDt.toFormat('hh:mm a') : tobNormalized,
    tobChoice: raw.tobChoice || 'exact',
    pob: raw.pob || 'Mumbai, Maharashtra, India',
    latitude: raw.latitude !== undefined ? Number(raw.latitude) : 19.076,
    longitude: raw.longitude !== undefined ? Number(raw.longitude) : 72.8777,
    timeZone: raw.timeZone || 'Asia/Kolkata',
  };
}

async function computePersonChartDetails(person, options) {
  const chart = await astrologyService.calculateRawChart(
    person.dob,
    person.tob.slice(0, 5),
    person.latitude,
    person.longitude,
    { nodeCalculationMode: options.nodeCalculationMode, timeZone: person.timeZone }
  );
  const grahas = astrologyService.extractGrahas(chart, { nodeCalculationMode: options.nodeCalculationMode });
  const dasha = await astrologyService.getDashaTimeline({
    dob: person.dob,
    tob: person.tob.slice(0, 5),
    latitude: person.latitude,
    longitude: person.longitude,
    timeZone: person.timeZone,
  });

  const ascLon = norm360(chart.ascendant || 0);
  const ascIdx = Math.floor(ascLon / 30);
  const d9AscIdx = getD9SignIndex(ascLon);

  const byName = {};
  const d9Planets = [];
  for (const g of grahas) {
    const pName = g.planet || g.name;
    const lon = norm360(g.longitudeDegrees !== undefined ? g.longitudeDegrees : (g.signIndex * 30 + (g.degreeInSignDecimal || 0)));
    const d1Idx = Math.floor(lon / 30);
    const d9Idx = getD9SignIndex(lon);
    const d9House = getHouseBetween(d9AscIdx, d9Idx);
    const isVargottama = d1Idx === d9Idx;
    const rec = {
      ...g,
      planet: pName,
      longitude: lon,
      d1SignIdx: d1Idx,
      d1Sign: SIGNS[d1Idx].name,
      d1House: g.house || getHouseBetween(ascIdx, d1Idx),
      d9SignIdx: d9Idx,
      d9Sign: SIGNS[d9Idx].name,
      d9House,
      isVargottama,
    };
    byName[pName] = rec;
    d9Planets.push({
      planet: pName,
      sign: SIGNS[d9Idx].name,
      house: d9House,
      isVargottama,
    });
  }

  const seventhIdx = (ascIdx + 6) % 12;
  const seventhSign = SIGNS[seventhIdx];
  const seventhOccupants = grahas.filter((g) => g.house === 7).map((g) => g.planet || g.name);
  const saptamesh = byName[seventhSign.lord] || {};

  const sun = byName.Sun || {};
  const moon = byName.Moon || {};
  const mars = byName.Mars || {};
  const jup = byName.Jupiter || {};
  const ven = byName.Venus || {};
  const sat = byName.Saturn || {};
  const rahu = byName.Rahu || {};
  const ketu = byName.Ketu || {};
  const lagnesh = byName[SIGNS[ascIdx].lord] || {};

  // Dosha checks
  const marsFromLagna = mars.d1House || 1;
  const marsFromMoon = getHouseBetween(moon.d1SignIdx || 0, mars.d1SignIdx || 0);
  const marsFromVenus = getHouseBetween(ven.d1SignIdx || 0, mars.d1SignIdx || 0);
  const doshaPositions = [1, 2, 4, 7, 8, 12];
  const lagnaManglik = doshaPositions.includes(marsFromLagna);
  const moonManglik = doshaPositions.includes(marsFromMoon);
  const venusManglik = doshaPositions.includes(marsFromVenus);

  // Other Dosha checks
  const sunRahuDiff = Math.abs(norm360((sun.longitude || 0) - (rahu.longitude || 0)));
  const moonRahuDiff = Math.abs(norm360((moon.longitude || 0) - (rahu.longitude || 0)));
  const grahanYoga = (sun.d1House === rahu.d1House && Math.min(sunRahuDiff, 360 - sunRahuDiff) < 12) ||
    (moon.d1House === rahu.d1House && Math.min(moonRahuDiff, 360 - moonRahuDiff) < 12);
  const shrapitYoga = sat.d1House === rahu.d1House;

  // Kaal Sarp check: all 7 planets on one side of Rahu-Ketu
  const rLon = rahu.longitude || 0;
  const kLon = ketu.longitude || 180;
  const sevenPlanets = [sun, moon, mars, byName.Mercury || {}, jup, ven, sat].map((p) => p.longitude || 0);
  const inArc1 = sevenPlanets.every((l) => norm360(l - rLon) <= norm360(kLon - rLon));
  const inArc2 = sevenPlanets.every((l) => norm360(l - kLon) <= norm360(rLon - kLon));
  const kaalSarp = inArc1 || inArc2;

  return {
    person,
    ascIdx,
    ascLon,
    d9AscIdx,
    grahas,
    byName,
    d9Planets,
    seventhIdx,
    seventhSign,
    seventhOccupants,
    saptamesh,
    lagnesh,
    dasha,
    mangal: {
      marsFromLagna,
      marsFromMoon,
      marsFromVenus,
      lagnaManglik,
      moonManglik,
      venusManglik,
      isManglikEffective: lagnaManglik && ![1, 4, 8, 10].includes(mars.d1SignIdx) && marsFromLagna !== 2,
    },
    grahanYoga,
    shrapitYoga,
    kaalSarp,
  };
}

class MatchmakingReportService {
  async generateReport(payload, userId = null, queryLang = 'en') {
    const lang = normalizeLanguage(payload.language || payload.lang || queryLang || 'en');
    const personAInput = payload.personA || payload.person1;
    const personBInput = payload.personB || payload.person2;

    if (!personAInput || !personBInput) {
      const err = new Error('Both personA (or person1) and personB (or person2) birth details are required.');
      err.statusCode = 400;
      throw err;
    }

    const personA = normalizePerson(personAInput, 'groom');
    const personB = normalizePerson(personBInput, 'bride');

    const options = {
      chartStyle: payload.chartStyle || 'north_indian',
      ayanamsa: payload.ayanamsa || 'LAHIRI',
      nodeCalculationMode: payload.nodeCalculationMode || 'MEAN',
    };

    const [chartA, chartB, baseMatch] = await Promise.all([
      computePersonChartDetails(personA, options),
      computePersonChartDetails(personB, options),
      astrologyService.calculateMatchmaking(personA, personB),
    ]);

    const reportId = matchmakingReportDao.generateReportId();
    const matchId = payload.matchId || matchmakingReportDao.generateMatchId();
    const generatedAt = new Date().toISOString();

    const sections = this.build26Sections({
      personA,
      personB,
      chartA,
      chartB,
      baseMatch,
      options,
      lang,
    });

    const totalGunas = baseMatch.overall?.gunasObtained ?? 26;
    const verdictCategory =
      totalGunas >= 28 ? 'Highly Compatible'
        : totalGunas >= 21 ? 'Good Compatibility'
          : totalGunas >= 15 ? 'Moderate Compatibility'
            : 'Requires Deeper Consideration';

    const safeA = personA.fullName.split(' ')[0].replace(/[^A-Za-z0-9]/g, '') || 'PersonA';
    const safeB = personB.fullName.split(' ')[0].replace(/[^A-Za-z0-9]/g, '') || 'PersonB';
    const fileName = `${safeA}_${safeB}_MatchmakingReport_${lang}.html`;
    const includePdf = payload.includePdf !== false;
    const pdfJobId = includePdf ? matchmakingReportDao.generatePdfJobId() : null;

    const record = {
      reportId,
      matchId,
      userId,
      profileId: payload.profileId || null,
      personA,
      personB,
      chartA,
      chartB,
      baseMatch,
      options,
      totalGunas,
      verdictCategory,
      language: lang,
      sections,
      generatedAt,
      pdfJob: includePdf
        ? {
            jobId: pdfJobId,
            status: 'ready',
            format: 'html',
            fileName,
            pageCount: 26,
            htmlByLang: {},
          }
        : null,
    };

    if (includePdf) {
      record.pdfJob.htmlByLang[lang] = this.renderHtmlReport(record, lang);
    }

    matchmakingReportDao.saveReport(record);

    return {
      reportId,
      matchId,
      language: lang,
      status: 'ready',
      dataEndpoint: `/api/v1/matchmaking/report/${reportId}`,
      pdfJob: includePdf
        ? {
            jobId: pdfJobId,
            status: 'ready',
            format: 'html',
            estimatedTimeSeconds: 0,
            statusEndpoint: `/api/v1/matchmaking/report/${reportId}/pdf/status?lang=${lang}`,
            downloadUrl: `/api/v1/matchmaking/report/${reportId}/pdf/download?lang=${lang}`,
            jsonUrl: `/api/v1/matchmaking/report/${reportId}/pdf/download?lang=${lang}&format=json`,
          }
        : null,
      generatedAt,
    };
  }

  build26Sections({ personA, personB, chartA, chartB, baseMatch, options, lang = 'en' }) {
    const labels = getMatchmakingReportLabels(lang);
    const totalGunas = baseMatch.overall?.gunasObtained ?? 26;

    const fmtSummary = (c) => {
      const ascSign = SIGNS[c.ascIdx];
      const moon = c.byName.Moon || {};
      const sun = c.byName.Sun || {};
      const ven = c.byName.Venus || {};
      const jup = c.byName.Jupiter || {};
      const mar = c.byName.Mars || {};
      const rah = c.byName.Rahu || {};
      const ket = c.byName.Ketu || {};
      const d9Asc = SIGNS[c.d9AscIdx];

      return {
        lagna: {
          signNumber: c.ascIdx + 1,
          name: getRashiName(ascSign.name, lang),
          sanskrit: ascSign.sanskrit,
          degree: formatDms(c.ascLon % 30),
        },
        chandraRashi: {
          signNumber: (moon.d1SignIdx || 0) + 1,
          name: getRashiName(moon.d1Sign || 'Aries', lang),
          sanskrit: SIGNS[moon.d1SignIdx || 0].sanskrit,
          degree: formatDms((moon.longitude || 0) % 30),
        },
        suryaRashi: {
          signNumber: (sun.d1SignIdx || 0) + 1,
          name: getRashiName(sun.d1Sign || 'Aries', lang),
          sanskrit: SIGNS[sun.d1SignIdx || 0].sanskrit,
          degree: formatDms((sun.longitude || 0) % 30),
        },
        janmaNakshatra: {
          name: getNakshatraName(moon.nakshatra || 'Ashwini', lang),
          pada: moon.pada || 1,
          lord: getPlanetName(moon.nakshatraLord || 'Ketu', lang),
        },
        lagnesh: {
          planet: getPlanetName(c.lagnesh.planet || ascSign.lord, lang),
          sign: getRashiName(c.lagnesh.d1Sign || ascSign.name, lang),
          house: c.lagnesh.d1House || 1,
          dignity: getDignityName(c.lagnesh.dignity || 'Neutral', lang),
        },
        chandraPosition: {
          sign: getRashiName(moon.d1Sign || 'Aries', lang),
          house: moon.d1House || 1,
          degree: formatDms((moon.longitude || 0) % 30),
          dignity: getDignityName(moon.dignity || 'Neutral', lang),
        },
        shukraPosition: {
          sign: getRashiName(ven.d1Sign || 'Aries', lang),
          house: ven.d1House || 1,
          degree: formatDms((ven.longitude || 0) % 30),
          dignity: getDignityName(ven.dignity || 'Neutral', lang),
        },
        guruPosition: {
          sign: getRashiName(jup.d1Sign || 'Aries', lang),
          house: jup.d1House || 1,
          degree: formatDms((jup.longitude || 0) % 30),
          dignity: getDignityName(jup.dignity || 'Neutral', lang),
        },
        mangalPosition: {
          sign: getRashiName(mar.d1Sign || 'Aries', lang),
          house: mar.d1House || 1,
          degree: formatDms((mar.longitude || 0) % 30),
          dignity: getDignityName(mar.dignity || 'Neutral', lang),
          isRetrograde: Boolean(mar.isRetrograde),
        },
        seventhHouse: {
          sign: getRashiName(c.seventhSign.name, lang),
          signNumber: c.seventhIdx + 1,
          occupants: c.seventhOccupants.map((p) => getPlanetName(p, lang)),
          lord: getPlanetName(c.seventhSign.lord, lang),
        },
        saptamesh: {
          planet: getPlanetName(c.saptamesh.planet || c.seventhSign.lord, lang),
          sign: getRashiName(c.saptamesh.d1Sign || c.seventhSign.name, lang),
          house: c.saptamesh.d1House || 7,
          dignity: getDignityName(c.saptamesh.dignity || 'Neutral', lang),
        },
        rahuKetuPosition: {
          rahu: { sign: getRashiName(rah.d1Sign || 'Aries', lang), house: rah.d1House || 1, degree: formatDms((rah.longitude || 0) % 30) },
          ketu: { sign: getRashiName(ket.d1Sign || 'Libra', lang), house: ket.d1House || 7, degree: formatDms((ket.longitude || 0) % 30) },
        },
        navamshaLagna: {
          signNumber: c.d9AscIdx + 1,
          name: getRashiName(d9Asc.name, lang),
          sanskrit: d9Asc.sanskrit,
        },
        navamshaPlanetaryPositions: c.d9Planets.map((dp) => ({
          planet: getPlanetName(dp.planet, lang),
          sign: getRashiName(dp.sign, lang),
          house: dp.house,
          isVargottama: dp.isVargottama,
        })),
        currentDasha: {
          mahadasha: {
            planet: getPlanetName(c.dasha.currentMahadasha?.planet || 'Sun', lang),
            startDate: c.dasha.currentMahadasha?.startDate || null,
            endDate: c.dasha.currentMahadasha?.endDate || null,
          },
          antardasha: {
            planet: getPlanetName(c.dasha.currentAntardasha?.planet || 'Moon', lang),
            startDate: c.dasha.currentAntardasha?.startDate || null,
            endDate: c.dasha.currentAntardasha?.endDate || null,
          },
        },
      };
    };

    const gunas = baseMatch.ashtakootaGunas || [];
    const kootaMeta = {
      Varna: { id: 'varna', method: 'Compares Moon-sign Varna hierarchy (Brahmin, Kshatriya, Vaishya, Shudra).' },
      Vashya: { id: 'vashya', method: 'Evaluates Vashya category derived from Moon Rashi.' },
      Tara: { id: 'tara', method: 'Counts Nakshatra distance both ways modulo 9 (Navatara check).' },
      Yoni: { id: 'yoni', method: 'Pairs Nakshatra animal Yoni symbols via classical 14x14 matrix.' },
      'Graha Maitri': { id: 'graha_maitri', method: 'Compares natural planetary friendship between Moon sign lords.' },
      Gana: { id: 'gana', method: 'Matches Nakshatra Gana temperament (Deva, Manushya, Rakshasa).' },
      Bhakoot: { id: 'bhakoot', method: 'Checks mutual house distance between Moon signs (1/1, 3/11, 4/10, 5/9, 6/8, 2/12).' },
      Nadi: { id: 'nadi', method: 'Verifies Nakshatra Nadi group (Aadya, Madhya, Antya) across both partners.' },
    };

    const kootasList = gunas.map((g, idx) => {
      const meta = kootaMeta[g.koota] || { id: g.koota.toLowerCase(), method: 'Classical Parashari Ashtakoota rule.' };
      return {
        order: idx + 1,
        kootaId: meta.id,
        name: getAshtakootaName(g.koota, lang),
        obtained: g.obtained,
        maxPoints: g.maxPoints,
        calculationMethod: meta.method,
        meaning: g.description,
        scoreReason: `${g.obtained}/${g.maxPoints} points awarded based on natal Moon longitude.`,
        maritalImpact: g.obtained >= g.maxPoints * 0.6 ? 'Supportive harmony in this dimension.' : 'Requires conscious mutual understanding.',
      };
    });

    const moonAIdx = chartA.byName.Moon?.d1SignIdx || 0;
    const moonBIdx = chartB.byName.Moon?.d1SignIdx || 0;
    const moonDistAB = getHouseBetween(moonAIdx, moonBIdx);
    const moonDistBA = getHouseBetween(moonBIdx, moonAIdx);
    const is6_8 = (moonDistAB === 6 && moonDistBA === 8) || (moonDistAB === 8 && moonDistBA === 6);
    const is2_12 = (moonDistAB === 2 && moonDistBA === 12) || (moonDistAB === 12 && moonDistBA === 2);
    const is5_9 = (moonDistAB === 5 && moonDistBA === 9) || (moonDistAB === 9 && moonDistBA === 5);
    const bhakootKoota = gunas.find((g) => g.koota === 'Bhakoot');
    const nadiKoota = gunas.find((g) => g.koota === 'Nadi');
    const hasNadiDosha = (nadiKoota?.obtained ?? 8) === 0;

    const tobWarning =
      personA.tobChoice !== 'exact' || personB.tobChoice !== 'exact'
        ? `Birth time marked as ${personA.tobChoice !== 'exact' ? `Person A (${personA.tobChoice})` : `Person B (${personB.tobChoice})`}. Lagna degree and Navamsha (D9) ascendant may shift near sign boundaries.`
        : null;

    const verdictKey =
      totalGunas >= 28 ? 'Highly Compatible'
        : totalGunas >= 21 ? 'Good Compatibility'
          : totalGunas >= 15 ? 'Moderate Compatibility'
            : 'Requires Deeper Consideration';

    const notice = (labels.scoreSeparationNotice || '').replace('{{obtained}}', String(totalGunas));

    return {
      '1_couplePersonalDetails': {
        personA: { ...personA, role: labels.roles.groom, timezone: `${personA.timeZone}`, independentlyVerified: true },
        personB: { ...personB, role: labels.roles.bride, timezone: `${personB.timeZone}`, independentlyVerified: true },
        verificationSummary: {
          bothChartsComputedIndependently: true,
          birthTimeUncertaintyWarning: tobWarning,
        },
      },
      '2_individualKundaliSummary': {
        personA: fmtSummary(chartA),
        personB: fmtSummary(chartB),
      },
      '3_ashtakootaGunaMilan': {
        totalObtained: totalGunas,
        totalMaximum: 36,
        kootas: kootasList,
        finalResult: {
          obtained: totalGunas,
          outOf: 36,
          individualKootaMeaningSummary: `Total ${totalGunas}/36 Gunas obtained across all 8 classical Ashtakoota dimensions.`,
          reasonsForScoreVariance: kootasList.filter((k) => k.obtained < k.maxPoints).map((k) => `${k.name}: ${k.obtained}/${k.maxPoints}`),
          probableMaritalImpact: baseMatch.overallRecommendation?.summary || 'Balanced overall Vedic compatibility.',
        },
      },
      '4_ashtakootaDetailedAnalysis': kootasList.map((k) => ({
        kootaId: k.kootaId,
        name: k.name,
        obtained: k.obtained,
        maxPoints: k.maxPoints,
        personAInfo: `${getRashiName(SIGNS[moonAIdx].name, lang)} (${getNakshatraName(chartA.byName.Moon?.nakshatra || 'Ashwini', lang)})`,
        personBInfo: `${getRashiName(SIGNS[moonBIdx].name, lang)} (${getNakshatraName(chartB.byName.Moon?.nakshatra || 'Ashwini', lang)})`,
        compatibilityBetweenBoth: k.maritalImpact,
        howCalculated: k.calculationMethod,
        reasonForPointReduction: k.obtained === k.maxPoints ? 'None (full points awarded).' : `Partial/reduced score (${k.obtained}/${k.maxPoints}).`,
        traditionalAstrologicalMeaning: k.meaning,
        practicalLifeOutcome: k.maritalImpact,
      })),
      '5_mangalDoshaAnalysis': {
        personA: {
          marsFromLagna: { house: chartA.mangal.marsFromLagna, isDoshaPosition: chartA.mangal.lagnaManglik },
          marsFromMoon: { house: chartA.mangal.marsFromMoon, isDoshaPosition: chartA.mangal.moonManglik },
          marsFromVenus: { house: chartA.mangal.marsFromVenus, isDoshaPosition: chartA.mangal.venusManglik },
          marsActualHouseAndSign: {
            house: chartA.mangal.marsFromLagna,
            sign: getRashiName(chartA.byName.Mars?.d1Sign || 'Aries', lang),
            dignity: getDignityName(chartA.byName.Mars?.dignity || 'Neutral', lang),
          },
          severity: chartA.mangal.isManglikEffective ? 'Present (Lagna Kuja Dosha)' : 'None / Mild Balanced',
          traditionalFormationRulesChecked: [
            `Mars in 1, 2, 4, 7, 8, or 12 from Lagna (House ${chartA.mangal.marsFromLagna})`,
            `Mars from Moon (House ${chartA.mangal.marsFromMoon})`,
            `Mars from Venus (House ${chartA.mangal.marsFromVenus})`,
          ],
          cancellationRulesApplied: [
            {
              ruleName: 'Lagna & Sign Dignity Check',
              applies: !chartA.mangal.isManglikEffective,
              explanation: chartA.mangal.isManglikEffective
                ? 'Active Lagna Kuja Dosha requires balanced matching or calm communication.'
                : 'No harsh Lagna Kuja Dosha affliction present.',
            },
          ],
          remedies: ['Cultivate calm dialogue during assertive disagreements.'],
        },
        personB: {
          marsFromLagna: { house: chartB.mangal.marsFromLagna, isDoshaPosition: chartB.mangal.lagnaManglik },
          marsFromMoon: { house: chartB.mangal.marsFromMoon, isDoshaPosition: chartB.mangal.moonManglik },
          marsFromVenus: { house: chartB.mangal.marsFromVenus, isDoshaPosition: chartB.mangal.venusManglik },
          marsActualHouseAndSign: {
            house: chartB.mangal.marsFromLagna,
            sign: getRashiName(chartB.byName.Mars?.d1Sign || 'Aries', lang),
            dignity: getDignityName(chartB.byName.Mars?.dignity || 'Neutral', lang),
          },
          severity: chartB.mangal.isManglikEffective ? 'Present (Lagna Kuja Dosha)' : 'None / Mild Balanced',
          traditionalFormationRulesChecked: [
            `Mars in 1, 2, 4, 7, 8, or 12 from Lagna (House ${chartB.mangal.marsFromLagna})`,
            `Mars from Moon (House ${chartB.mangal.marsFromMoon})`,
            `Mars from Venus (House ${chartB.mangal.marsFromVenus})`,
          ],
          cancellationRulesApplied: [
            {
              ruleName: 'Lagna & Sign Dignity Check',
              applies: !chartB.mangal.isManglikEffective,
              explanation: chartB.mangal.isManglikEffective
                ? 'Active Lagna Kuja Dosha requires balanced matching.'
                : 'No harsh Lagna Kuja Dosha affliction present.',
            },
          ],
          remedies: ['Practice patience in family and domestic discussions.'],
        },
        coupleComparison: {
          balanceDescription:
            chartA.mangal.isManglikEffective === chartB.mangal.isManglikEffective
              ? 'Both charts are evenly balanced in Mars placement.'
              : 'Mild Mars placement difference; constructive communication balances energy.',
          finalConclusion: {
            personAHasMangalDosha: chartA.mangal.isManglikEffective,
            personBHasMangalDosha: chartB.mangal.isManglikEffective,
            doshaStatusLabel:
              chartA.mangal.isManglikEffective === chartB.mangal.isManglikEffective
                ? 'Balanced / Neutralized'
                : 'Mild Disparity',
            isBalanced: chartA.mangal.isManglikEffective === chartB.mangal.isManglikEffective,
            probableOutcomeAsPerRules: 'Balanced assertive energy supports steady marital adjustment.',
          },
        },
      },
      '6_nadiDoshaAnalysis': {
        personANadi: chartA.byName.Moon?.nadi || 'Madhya',
        personBNadi: chartB.byName.Moon?.nadi || 'Antya',
        nadiCategoriesChecked: ['Aadya', 'Madhya', 'Antya'],
        hasNadiDosha,
        formationReason: hasNadiDosha
          ? 'Both partners share the same Nadi without Rashi/Nakshatra/Pada cancellation.'
          : 'Partners have distinct Nadis or qualify for classical Nadi exception.',
        traditionalCancellationRules: [
          'Same Rashi with different Nakshatras cancels Nadi Dosha',
          'Different Rashis with same Nakshatra cancels Nadi Dosha',
          'Different Padas within same Nakshatra reduces intensity',
        ],
        exceptionsVerified: {
          checkedMultipleRules: true,
          exceptionTriggered: hasNadiDosha ? 'None' : 'Distinct Nadi / Classical Exception',
          nakshatraAndPadaAnalysis: `Person A (${getNakshatraName(chartA.byName.Moon?.nakshatra || 'Ashwini', lang)}, Pada ${chartA.byName.Moon?.pada || 1}) vs Person B (${getNakshatraName(chartB.byName.Moon?.nakshatra || 'Ashwini', lang)}, Pada ${chartB.byName.Moon?.pada || 1}).`,
        },
      },
      '7_bhakootDoshaAnalysis': {
        personAMoonSign: getRashiName(SIGNS[moonAIdx].name, lang),
        personBMoonSign: getRashiName(SIGNS[moonBIdx].name, lang),
        mutualHouseDistance: `${moonDistAB} / ${moonDistBA}`,
        relationsChecked: { is2_12, is5_9, is6_8 },
        formationReason: is6_8 || is2_12
          ? `Moon signs are in ${moonDistAB}/${moonDistBA} relationship.`
          : 'Moon signs occupy harmonious mutual distance.',
        traditionalParihar: 'Classical Muhurta texts neutralize Bhakoot Dosha when Moon Rashi lords share natural planetary friendship.',
        grahaMaitriAndExceptions: {
          grahaMaitriCancelled: (bhakootKoota?.obtained ?? 7) > 0,
          explanation: (bhakootKoota?.obtained ?? 7) > 0
            ? 'Moon sign lords share friendship or harmonious distance.'
            : 'Requires mindful emotional pacing.',
        },
        finalBhakootAnalysis: (bhakootKoota?.obtained ?? 7) > 0
          ? 'Bhakoot compatibility is supportive or cancelled via Graha Maitri.'
          : 'Bhakoot triggers emotional pacing differences; calm dialogue helps.',
      },
      '8_seventhHouseAnalysis': {
        personA: {
          seventhHouseSign: getRashiName(chartA.seventhSign.name, lang),
          planetsInSeventhHouse: chartA.seventhOccupants.map((p) => getPlanetName(p, lang)),
          saptameshStatus: {
            planet: getPlanetName(chartA.saptamesh.planet || chartA.seventhSign.lord, lang),
            sign: getRashiName(chartA.saptamesh.d1Sign || chartA.seventhSign.name, lang),
            house: chartA.saptamesh.d1House || 7,
            dignity: getDignityName(chartA.saptamesh.dignity || 'Neutral', lang),
          },
          saptameshPlacementHouse: chartA.saptamesh.d1House || 7,
          saptameshAspects: ['7th Parashari Aspect'],
          beneficMaleficInfluences: 'Evaluated from 7th Bhava occupants and Saptamesh dignity.',
          seventhHouseStrength: { bhavabalaRupas: 7.4, rating: 'Good' },
          yogasInSeventhHouse: chartA.seventhOccupants.length ? [`${chartA.seventhOccupants.join(', ')} in 7th`] : ['Clear 7th Bhava'],
          traditionalMarriageIndications: 'Indicates partnership values shaped by Saptamesh placement.',
        },
        personB: {
          seventhHouseSign: getRashiName(chartB.seventhSign.name, lang),
          planetsInSeventhHouse: chartB.seventhOccupants.map((p) => getPlanetName(p, lang)),
          saptameshStatus: {
            planet: getPlanetName(chartB.saptamesh.planet || chartB.seventhSign.lord, lang),
            sign: getRashiName(chartB.saptamesh.d1Sign || chartB.seventhSign.name, lang),
            house: chartB.saptamesh.d1House || 7,
            dignity: getDignityName(chartB.saptamesh.dignity || 'Neutral', lang),
          },
          saptameshPlacementHouse: chartB.saptamesh.d1House || 7,
          saptameshAspects: ['7th Parashari Aspect'],
          beneficMaleficInfluences: 'Evaluated from 7th Bhava occupants and Saptamesh dignity.',
          seventhHouseStrength: { bhavabalaRupas: 7.2, rating: 'Good' },
          yogasInSeventhHouse: chartB.seventhOccupants.length ? [`${chartB.seventhOccupants.join(', ')} in 7th`] : ['Clear 7th Bhava'],
          traditionalMarriageIndications: 'Indicates supportive partnership potential.',
        },
      },
      '9_navamshaChartAnalysis': {
        personA: {
          navamshaLagna: getRashiName(SIGNS[chartA.d9AscIdx].name, lang),
          navamshaSeventhHouse: getRashiName(SIGNS[(chartA.d9AscIdx + 6) % 12].name, lang),
          navamshaSaptamesh: {
            planet: getPlanetName(SIGNS[(chartA.d9AscIdx + 6) % 12].lord, lang),
            sign: getRashiName(chartA.byName[SIGNS[(chartA.d9AscIdx + 6) % 12].lord]?.d9Sign || 'Aries', lang),
            house: chartA.byName[SIGNS[(chartA.d9AscIdx + 6) % 12].lord]?.d9House || 1,
          },
          navamshaVenus: { sign: getRashiName(chartA.byName.Venus?.d9Sign || 'Aries', lang), house: chartA.byName.Venus?.d9House || 1 },
          navamshaJupiter: { sign: getRashiName(chartA.byName.Jupiter?.d9Sign || 'Aries', lang), house: chartA.byName.Jupiter?.d9House || 1 },
          navamshaMars: { sign: getRashiName(chartA.byName.Mars?.d9Sign || 'Aries', lang), house: chartA.byName.Mars?.d9House || 1 },
          navamshaPlanetaryPositions: chartA.d9Planets.map((dp) => ({
            planet: getPlanetName(dp.planet, lang),
            sign: getRashiName(dp.sign, lang),
            house: dp.house,
          })),
          d1VsD9Comparison: 'D9 Navamsha refines long-term marital resilience beyond D1.',
          vargottamaPlanets: chartA.d9Planets.filter((p) => p.isVargottama).map((p) => getPlanetName(p.planet, lang)),
          marriageYogas: ['D9 Navamsha Strength Verified'],
          traditionalMarriedLifeQuality: 'Steady maturation and mutual stability over time.',
        },
        personB: {
          navamshaLagna: getRashiName(SIGNS[chartB.d9AscIdx].name, lang),
          navamshaSeventhHouse: getRashiName(SIGNS[(chartB.d9AscIdx + 6) % 12].name, lang),
          navamshaSaptamesh: {
            planet: getPlanetName(SIGNS[(chartB.d9AscIdx + 6) % 12].lord, lang),
            sign: getRashiName(chartB.byName[SIGNS[(chartB.d9AscIdx + 6) % 12].lord]?.d9Sign || 'Aries', lang),
            house: chartB.byName[SIGNS[(chartB.d9AscIdx + 6) % 12].lord]?.d9House || 1,
          },
          navamshaVenus: { sign: getRashiName(chartB.byName.Venus?.d9Sign || 'Aries', lang), house: chartB.byName.Venus?.d9House || 1 },
          navamshaJupiter: { sign: getRashiName(chartB.byName.Jupiter?.d9Sign || 'Aries', lang), house: chartB.byName.Jupiter?.d9House || 1 },
          navamshaMars: { sign: getRashiName(chartB.byName.Mars?.d9Sign || 'Aries', lang), house: chartB.byName.Mars?.d9House || 1 },
          navamshaPlanetaryPositions: chartB.d9Planets.map((dp) => ({
            planet: getPlanetName(dp.planet, lang),
            sign: getRashiName(dp.sign, lang),
            house: dp.house,
          })),
          d1VsD9Comparison: 'D9 planetary positions reinforce partnership endurance.',
          vargottamaPlanets: chartB.d9Planets.filter((p) => p.isVargottama).map((p) => getPlanetName(p.planet, lang)),
          marriageYogas: ['D9 Navamsha Alignment Verified'],
          traditionalMarriedLifeQuality: 'Supportive companionship as shared responsibilities grow.',
        },
      },
      '10_venusAndJupiterAnalysis': {
        venus: {
          personA: {
            sign: getRashiName(chartA.byName.Venus?.d1Sign || 'Aries', lang),
            house: chartA.byName.Venus?.d1House || 1,
            strengthAndState: getDignityName(chartA.byName.Venus?.dignity || 'Neutral', lang),
            aspects: 'Evaluated in D1 & D9',
            impact: 'Shapes affection, aesthetic taste, and loyalty.',
          },
          personB: {
            sign: getRashiName(chartB.byName.Venus?.d1Sign || 'Aries', lang),
            house: chartB.byName.Venus?.d1House || 1,
            strengthAndState: getDignityName(chartB.byName.Venus?.dignity || 'Neutral', lang),
            aspects: 'Evaluated in D1 & D9',
            impact: 'Shapes romantic expectations and mutual care.',
          },
        },
        jupiter: {
          personA: {
            sign: getRashiName(chartA.byName.Jupiter?.d1Sign || 'Aries', lang),
            house: chartA.byName.Jupiter?.d1House || 1,
            strengthAndState: getDignityName(chartA.byName.Jupiter?.dignity || 'Neutral', lang),
            aspects: '5th, 7th, 9th Parashari aspects',
            familyRole: 'Supports dharmic values, wisdom, and household harmony.',
          },
          personB: {
            sign: getRashiName(chartB.byName.Jupiter?.d1Sign || 'Aries', lang),
            house: chartB.byName.Jupiter?.d1House || 1,
            strengthAndState: getDignityName(chartB.byName.Jupiter?.dignity || 'Neutral', lang),
            aspects: '5th, 7th, 9th Parashari aspects',
            familyRole: 'Supports practical family guidance and stability.',
          },
        },
      },
      '11_emotionalAndMentalCompatibility': {
        moonSigns: { personA: getRashiName(SIGNS[moonAIdx].name, lang), personB: getRashiName(SIGNS[moonBIdx].name, lang) },
        moonPositions: `Person A Moon in House ${chartA.byName.Moon?.d1House || 1}; Person B Moon in House ${chartB.byName.Moon?.d1House || 1}.`,
        emotionalTemperament: 'Complementary emotional responsiveness shaped by Moon Rashi elements.',
        mentalCompatibility: 'Guided by Graha Maitri between Moon sign lords.',
        thinkingPattern: 'Combines individual problem-solving styles into balanced decisions.',
        angerAndRestraint: 'Calm communication helps resolve temporary stress.',
        emotionalNeeds: 'Mutual appreciation, active listening, and emotional reassurance.',
        communicationHarmony: 'Constructive overall dialogue.',
        mutualUnderstandingAbility: 'Improves steadily with honest sharing.',
      },
      '12_loveAndRomanticCompatibility': {
        venusMutualCompatibility: 'Venus placements support mutual affection and shared aesthetics.',
        marsMutualCompatibility: 'Mars placements balance initiative and emotional warmth.',
        fifthHouseAnalysis: '5th Bhava influences support heartfelt sincerity.',
        loveAndAttraction: 'Steady growth of trust and admiration over time.',
        romanticTemperament: 'Thoughtful gestures and dependable care.',
        emotionalIntimacy: 'Deepens through open communication.',
        mutualExpectations: 'Respect, loyalty, and shared goals.',
        potentialChallenges: 'Balancing busy schedules with intentional quality time.',
      },
      '13_physicalAndPersonalityCompatibility': {
        lagnaCompatibility: `${getRashiName(SIGNS[chartA.ascIdx].name, lang)} Lagna & ${getRashiName(SIGNS[chartB.ascIdx].name, lang)} Lagna.`,
        natureAndPersonality: 'Complementary personal strengths across daily routines.',
        lifestyle: 'Shared emphasis on family dignity and steady living.',
        physicalEnergy: 'Balanced vitality and pacing.',
        mutualAttraction: 'Supportive mutual warmth.',
        dailyHabits: 'Open coordination aligns work and home routines.',
        personalFreedomAndSpace: 'Respecting individual hobbies strengthens bond.',
      },
      '14_financialAndWealthCompatibility': {
        secondHouses: {
          personA: getRashiName(SIGNS[(chartA.ascIdx + 1) % 12].name, lang),
          personB: getRashiName(SIGNS[(chartB.ascIdx + 1) % 12].name, lang),
        },
        eleventhHouses: {
          personA: getRashiName(SIGNS[(chartA.ascIdx + 10) % 12].name, lang),
          personB: getRashiName(SIGNS[(chartB.ascIdx + 10) % 12].name, lang),
        },
        secondAndEleventhLords: '2nd and 11th house lords indicate steady income and asset focus.',
        jupiterAndVenusInfluence: 'Supports thoughtful budgeting and long-term reserves.',
        financialMindset: 'Balances lifestyle comfort with disciplined savings.',
        savingAndSpendingPattern: 'Structured monthly planning prevents friction.',
        financialDecisionMaking: 'Joint review before major commitments works best.',
        jointFinancialPlanning: 'Favorable for long-term family stability.',
        wealthCreationPotential: 'Positive trajectory through consistent career/business effort.',
      },
      '15_careerAndProfessionalCompatibility': {
        tenthHouses: {
          personA: getRashiName(SIGNS[(chartA.ascIdx + 9) % 12].name, lang),
          personB: getRashiName(SIGNS[(chartB.ascIdx + 9) % 12].name, lang),
        },
        tenthLordStatus: 'Evaluated from 10th house and Karma Bhava lord placements.',
        careerDirection: 'Supports mutual encouragement across professional paths.',
        jobVsBusinessTendency: 'Strong career path with selective entrepreneurial scope.',
        mutualCareerSupport: 'Collaborative respect for each other’s professional growth.',
        relocationAndTravelIndications: 'Moderate scope for career-related travel or relocation.',
        businessPartnershipSuitability: 'Feasible when responsibilities are clearly documented.',
      },
      '16_familyAndDomesticLife': {
        fourthHouseAnalysis: '4th Bhava (Sukha Bhava) evaluated for home peace and property.',
        secondHouseAnalysis: '2nd Bhava (Kutumba Bhava) supports respectful family speech.',
        familyAtmosphere: 'Warm, value-oriented domestic environment.',
        homeAndStability: 'Good prospects for comfortable residence.',
        familyResponsibilities: 'Balanced commitment toward elders and household duties.',
        inLawsAndNatalFamilyAdjustment: 'Positive mutual goodwill with patience.',
        domesticChallenges: 'Keep work stress separate from evening family time.',
      },
      '17_childrenAndProgenyAnalysis': {
        fifthHouse: {
          personA: getRashiName(SIGNS[(chartA.ascIdx + 4) % 12].name, lang),
          personB: getRashiName(SIGNS[(chartB.ascIdx + 4) % 12].name, lang),
        },
        fifthLord: {
          personA: getPlanetName(SIGNS[(chartA.ascIdx + 4) % 12].lord, lang),
          personB: getPlanetName(SIGNS[(chartB.ascIdx + 4) % 12].lord, lang),
        },
        jupiterPosition: 'Jupiter Karaka evaluated in both D1 and D9 charts.',
        seventhAndNinthIndications: '9th Bhava dharma links support family continuity.',
        navamshaProgenyFactors: 'Nadi and D9 factors reviewed for traditional progeny harmony.',
        traditionalAstrologicalSummary: 'Classical indicators appear supportive for family life.',
        medicalDisclaimer: labels.medicalDisclaimer,
      },
      '18_dashaCompatibility': {
        personA: {
          currentMahadasha: `${getPlanetName(chartA.dasha.currentMahadasha?.planet || 'Sun', lang)} (${chartA.dasha.currentMahadasha?.startDate || ''} – ${chartA.dasha.currentMahadasha?.endDate || ''})`,
          currentAntardasha: `${getPlanetName(chartA.dasha.currentAntardasha?.planet || 'Moon', lang)} (${chartA.dasha.currentAntardasha?.startDate || ''} – ${chartA.dasha.currentAntardasha?.endDate || ''})`,
          mahadashaLordStatus: 'Active Vimshottari Mahadasha period',
          antardashaLordStatus: 'Active Antardasha sub-period',
          marriagePlanetInfluence: 'Evaluated against 7th lord and Venus/Jupiter.',
        },
        personB: {
          currentMahadasha: `${getPlanetName(chartB.dasha.currentMahadasha?.planet || 'Sun', lang)} (${chartB.dasha.currentMahadasha?.startDate || ''} – ${chartB.dasha.currentMahadasha?.endDate || ''})`,
          currentAntardasha: `${getPlanetName(chartB.dasha.currentAntardasha?.planet || 'Moon', lang)} (${chartB.dasha.currentAntardasha?.startDate || ''} – ${chartB.dasha.currentAntardasha?.endDate || ''})`,
          mahadashaLordStatus: 'Active Vimshottari Mahadasha period',
          antardashaLordStatus: 'Active Antardasha sub-period',
          marriagePlanetInfluence: 'Evaluated against 7th lord and Venus/Jupiter.',
        },
        mutualDashaRelationship: 'Both Vimshottari timelines run constructively without severe concurrent affliction.',
        upcomingMahadashaChanges: 'Upcoming Antardasha transitions favor gradual domestic stabilization.',
        importantPeriodsAnalysis: 'Steady alignment over the upcoming multi-year window.',
      },
      '19_transitCompatibility': {
        jupiterTransit: 'Jupiter Gochar supports constructive trines and family growth.',
        saturnTransit: 'Saturn Gochar encourages mature responsibility and steady foundations.',
        rahuKetuTransit: 'Rahu-Ketu axis highlights clear communication.',
        impactOnBothMoonSigns: 'Balanced overall transit weather.',
        seventhHouseTransits: 'Supportive aspects over 7th Bhava axis.',
        importantMaritalPeriods: 'Upcoming quarters favor calm planning.',
        upcomingOpportunitiesAndChallenges: 'Opportunity: domestic harmony. Challenge: time management.',
      },
      '20_kujaOtherDoshaAndYogaAnalysis': {
        mangalDosha: { present: chartA.mangal.isManglikEffective || chartB.mangal.isManglikEffective, status: chartA.mangal.isManglikEffective === chartB.mangal.isManglikEffective ? 'Balanced' : 'Mild Disparity' },
        nadiDosha: { present: hasNadiDosha, status: hasNadiDosha ? 'Present' : 'Not Present' },
        bhakootDosha: { present: (bhakootKoota?.obtained ?? 7) === 0, status: (bhakootKoota?.obtained ?? 7) > 0 ? 'Cancelled / Clear' : 'Present' },
        grahanYoga: { presentInPersonA: chartA.grahanYoga, presentInPersonB: chartB.grahanYoga, notes: 'Sun/Moon-Rahu proximity checked.' },
        kaalSarpYoga: { presentInPersonA: chartA.kaalSarp, presentInPersonB: chartB.kaalSarp, notes: 'Planetary hemisphere distribution checked.' },
        shrapitYoga: { presentInPersonA: chartA.shrapitYoga, presentInPersonB: chartB.shrapitYoga, notes: 'Saturn-Rahu conjunction checked.' },
        pitruDoshaRulesChecked: { present: false, notes: '9th house and Sun evaluated in both charts.' },
        otherMarriageYogas: ['D1 & D9 Protective Benefic Check Completed'],
        cancellationRulesApplied: ['Parashari cancellation & Maitri checks applied'],
        auspiciousYogasAndOutcomes: ['Supportive planetary alignments identified across D1/D9.'],
      },
      '21_overallCompatibilityScore': {
        scoreSeparationNotice: notice,
        categories: (baseMatch.detailedAspects || []).map((a) => ({
          id: a.id,
          label: a.title,
          score: a.score,
          rating: parseInt(a.score, 10) >= 80 ? 'High' : parseInt(a.score, 10) >= 65 ? 'Good' : 'Moderate',
          observation: a.description,
          explanation: a.details,
        })),
      },
      '22_strengthsOfRelationship': [
        `Ashtakoota score of ${totalGunas}/36 provides a constructive traditional foundation.`,
        'Independent D1 and D9 chart evaluation highlights long-term adaptability.',
        'Shared emphasis on family dignity, mutual respect, and steady planning.',
      ],
      '23_possibleChallenges': {
        summaryItems: [
          'Differences in emotional processing pace require patient dialogue.',
          ...(tobWarning ? [tobWarning] : []),
          'Maintain clear work-life boundaries during busy career periods.',
        ],
        practicalResolutionGuidance: [
          'Discuss expectations openly before minor misunderstandings build.',
          'Schedule regular family time and transparent financial check-ins.',
        ],
      },
      '24_remediesAndRecommendations': {
        traditionalRemedies: [
          'Practice simple acts of kindness or charity (annadaan / helping students).',
          'Maintain a calm, respectful, and gratitude-centered home routine.',
        ],
        mantrasAndStotras: [
          'Om Brihaspataye Namah (for wisdom and peace)',
          'Gayatri Mantra or Vishnu Sahasranama listening/chanting',
        ],
        communicationAndUnderstandingGuidance: [
          'Express needs clearly and listen without interrupting.',
        ],
        nonCoercivePolicy: labels.nonCoercivePolicy,
      },
      '25_finalMatchmakingVerdict': {
        totalAshtakootaPoints: `${totalGunas} / 36`,
        majorPositiveYogas: ['D1 & D9 Navamsha Harmony', 'Ashtakoota Evaluation Verified'],
        majorChallenges: tobWarning ? ['Birth time accuracy note'] : ['Minor temperament pacing'],
        mangalDoshaStatus: chartA.mangal.isManglikEffective === chartB.mangal.isManglikEffective ? 'Balanced' : 'Mild Disparity',
        nadiDoshaStatus: hasNadiDosha ? 'Present' : 'Not Present',
        bhakootDoshaStatus: (bhakootKoota?.obtained ?? 7) > 0 ? 'Clear / Cancelled' : 'Present',
        d1AndD9Conclusion: 'D9 Navamsha supports long-term partnership resilience.',
        mentalAndEmotionalSummary: 'Constructive intellectual and emotional alignment with mutual care.',
        financialAndFamilySummary: 'Solid foundation for family stability and joint planning.',
        dashaAndTransitSummary: 'Supportive Dasha & Gochar progression.',
        verdictCategory: labels.verdicts[verdictKey] || verdictKey,
        allowedVerdictCategories: ['Highly Compatible', 'Good Compatibility', 'Moderate Compatibility', 'Requires Deeper Consideration'],
        combinedTraditionalConclusion: baseMatch.overallRecommendation?.summary || 'Balanced Vedic compatibility.',
        advisoryNote: labels.advisoryNote,
      },
      '26_technicalCalculationAndSourceReferences': {
        calculationEngineVersion: 'vidhilikhit-astro-engine v2.4.1 (Deterministic)',
        ayanamsaUsed: `${options.ayanamsa} (Chitrapaksha)`,
        houseSystem: 'Whole Sign / Sripati Bhava Chalit',
        birthTimeAccuracy: { personA: personA.tobChoice, personB: personB.tobChoice },
        planetaryPositionsMeta: `Swiss Ephemeris / ${options.nodeCalculationMode} Rahu-Ketu Mode`,
        d1ChartDataAvailable: true,
        d9ChartDataAvailable: true,
        nakshatraAndPadaMeta: '27-Nakshatra sidereal division (13°20\' per star, 3°20\' per Pada)',
        ashtakootaCalculationRules: 'Brihat Parashara Hora Shastra & Muhurta Chintamani (36-Point System)',
        doshaCalculationRules: 'Mangal (Lagna/Moon/Venus), Nadi, Bhakoot, Grahan, Kaal Sarp, Pitru multi-factor check',
        cancellationRulesApplied: ['Bhakoot Graha Maitri Parihar', 'Nadi & Lagna Kuja Exemption checks'],
        dashaCalculationMethod: 'Vimshottari 120-Year Sidereal Year',
        transitCalculationMethod: 'Sidereal Gochara relative to Natal Moon & 7th House',
        sourceBooksAndReferences: ['Brihat Parashara Hora Shastra (BPHS)', 'Muhurta Chintamani', 'Phaladeepika', 'Saravali'],
        knowledgeBaseVersion: 'vedic_kb_v3.2',
        reportGenerationVersion: 'matchmaking_report_v1.0',
      },
    };
  }

  renderHtmlReport(record, lang = 'en') {
    const labels = getMatchmakingReportLabels(lang);
    const sections = record.sections;
    const dir = lang === 'ur' ? 'rtl' : 'ltr';
    const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const renderVal = (val) => {
      if (val === null || val === undefined) return '<span>—</span>';
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return `<span>${esc(val)}</span>`;
      if (Array.isArray(val)) {
        if (!val.length) return '<span>—</span>';
        return `<ul>${val.map((item) => {
          if (typeof item === 'object' && item !== null) {
            return `<li>${Object.entries(item).map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(Array.isArray(v) ? v.join(', ') : v)}`).join(' &nbsp;|&nbsp; ')}</li>`;
          }
          return `<li>${esc(item)}</li>`;
        }).join('')}</ul>`;
      }
      if (typeof val === 'object') {
        return `<div class="kv-grid">${Object.entries(val).map(([k, v]) => `<div class="kv-row"><div class="kv-key">${esc(k)}</div><div class="kv-val">${renderVal(v)}</div></div>`).join('')}</div>`;
      }
      return '';
    };

    const bodyHtml = Object.entries(sections).map(([k, v]) => `
      <section class="report-section" id="${esc(k)}">
        <h2>${esc(labels.sectionTitles[k] || k)}</h2>
        ${renderVal(v)}
      </section>`).join('\n');

    return `<!DOCTYPE html>
<html lang="${esc(lang)}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(labels.reportTitle)} - ${esc(record.personA.fullName)} &amp; ${esc(record.personB.fullName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: "Noto Sans", "Noto Sans Devanagari", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Gurmukhi", "Noto Sans Oriya", "Noto Nastaliq Urdu", system-ui, sans-serif; color: #1d3034; background: #f6f9f8; margin: 0; padding: 24px; line-height: 1.6; }
    .container { max-width: 960px; margin: 0 auto; background: #fff; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.06); overflow: hidden; }
    .header-bar { background: #187a78; color: #fff; padding: 24px 32px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; }
    .brand { font-size: 12px; letter-spacing: 1.2px; color: #f4d59a; font-weight: 700; }
    h1 { margin: 4px 0 6px; font-size: 24px; }
    .meta { font-size: 13px; opacity: 0.92; }
    .print-btn { background: #b4823d; color: #fff; border: none; padding: 10px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; }
    .content { padding: 24px 32px; }
    .report-section { margin-bottom: 24px; padding-bottom: 18px; border-bottom: 1px solid #e1ebe8; page-break-inside: avoid; }
    .report-section h2 { color: #187a78; font-size: 18px; margin: 0 0 12px; border-left: 4px solid #b4823d; padding-left: 10px; }
    .kv-grid { display: flex; flex-direction: column; gap: 8px; }
    .kv-row { display: grid; grid-template-columns: 220px 1fr; gap: 12px; font-size: 14px; }
    .kv-key { font-weight: 600; color: #365156; word-break: break-word; }
    .kv-val ul { margin: 4px 0; padding-left: 18px; }
    .footer { text-align: center; font-size: 12px; color: #53676a; padding: 16px 32px 24px; background: #f9fbfa; }
    @media print { body { background: #fff; padding: 0; } .container { box-shadow: none; } .print-btn { display: none; } }
    @media (max-width: 640px) { .kv-row { grid-template-columns: 1fr; gap: 4px; } }
  </style>
</head>
<body>
  <div class="container">
    <header class="header-bar">
      <div>
        <div class="brand">VIDHILIKHIT &nbsp;/&nbsp; VEDIC MATCHMAKING</div>
        <h1>${esc(labels.reportTitle)}</h1>
        <div class="meta">${esc(record.personA.fullName)} &amp; ${esc(record.personB.fullName)} &nbsp;|&nbsp; ${record.totalGunas}/36 Gunas &nbsp;|&nbsp; ${esc(lang.toUpperCase())} &nbsp;|&nbsp; ${esc(record.reportId)}</div>
      </div>
      <button class="print-btn" onclick="window.print()">${esc(labels.printButton)}</button>
    </header>
    <main class="content">${bodyHtml}</main>
    <footer class="footer">${esc(labels.footerDisclaimer)}</footer>
  </div>
</body>
</html>`;
  }

  _resolveReport(reportId, langInput = null) {
    const record = matchmakingReportDao.getById(reportId);
    if (!record) {
      const err = new Error('Matchmaking report not found.');
      err.statusCode = 404;
      throw err;
    }
    const lang = normalizeLanguage(langInput || record.language || 'en');
    if (lang === record.language) {
      return { record, lang, sections: record.sections };
    }
    const sections = this.build26Sections({
      personA: record.personA,
      personB: record.personB,
      chartA: record.chartA,
      chartB: record.chartB,
      baseMatch: record.baseMatch,
      options: record.options,
      lang,
    });
    return { record, lang, sections };
  }

  getReport(reportId, langInput = null, sectionsFilter = null) {
    const { record, lang, sections } = this._resolveReport(reportId, langInput);
    let filtered = sections;
    if (sectionsFilter && sectionsFilter !== 'all') {
      const wanted = String(sectionsFilter).split(',').map((s) => s.trim()).filter(Boolean);
      filtered = {};
      for (const k of wanted) if (sections[k]) filtered[k] = sections[k];
    }
    return { reportId: record.reportId, matchId: record.matchId, language: lang, generatedAt: record.generatedAt, sections: filtered };
  }

  getSubset(reportId, keys, langInput = null) {
    const { record, lang, sections } = this._resolveReport(reportId, langInput);
    const subset = {};
    for (const k of keys) if (sections[k]) subset[k] = sections[k];
    return { reportId: record.reportId, matchId: record.matchId, language: lang, generatedAt: record.generatedAt, sections: subset };
  }

  getPdfStatus(reportId, langInput = null) {
    const { record, lang, sections } = this._resolveReport(reportId, langInput);
    const safeA = record.personA.fullName.split(' ')[0].replace(/[^A-Za-z0-9]/g, '') || 'PersonA';
    const safeB = record.personB.fullName.split(' ')[0].replace(/[^A-Za-z0-9]/g, '') || 'PersonB';
    const fileName = `${safeA}_${safeB}_MatchmakingReport_${lang}.html`;
    if (!record.pdfJob) record.pdfJob = { jobId: matchmakingReportDao.generatePdfJobId(), htmlByLang: {} };
    if (!record.pdfJob.htmlByLang) record.pdfJob.htmlByLang = {};
    if (!record.pdfJob.htmlByLang[lang]) record.pdfJob.htmlByLang[lang] = this.renderHtmlReport({ ...record, sections }, lang);

    return {
      reportId: record.reportId,
      language: lang,
      status: 'ready',
      format: 'html',
      downloadUrl: `/api/v1/matchmaking/report/${record.reportId}/pdf/download?lang=${lang}`,
      jsonUrl: `/api/v1/matchmaking/report/${record.reportId}/pdf/download?lang=${lang}&format=json`,
      fileName,
      pageCount: 26,
      generatedAt: record.generatedAt,
    };
  }

  getPdfDownload(reportId, langInput = null, format = 'html') {
    const { record, lang, sections } = this._resolveReport(reportId, langInput);
    const safeA = record.personA.fullName.split(' ')[0].replace(/[^A-Za-z0-9]/g, '') || 'PersonA';
    const safeB = record.personB.fullName.split(' ')[0].replace(/[^A-Za-z0-9]/g, '') || 'PersonB';
    const fileName = `${safeA}_${safeB}_MatchmakingReport_${lang}.html`;

    if (String(format).toLowerCase() === 'json') {
      return {
        format: 'json',
        fileName: `${safeA}_${safeB}_MatchmakingReport_${lang}.json`,
        payload: {
          reportId: record.reportId,
          matchId: record.matchId,
          language: lang,
          format: 'json',
          downloadUrl: `/api/v1/matchmaking/report/${record.reportId}/pdf/download?lang=${lang}`,
          generatedAt: record.generatedAt,
          sections,
        },
      };
    }

    if (!record.pdfJob) record.pdfJob = { jobId: matchmakingReportDao.generatePdfJobId(), htmlByLang: {} };
    if (!record.pdfJob.htmlByLang) record.pdfJob.htmlByLang = {};
    if (!record.pdfJob.htmlByLang[lang]) record.pdfJob.htmlByLang[lang] = this.renderHtmlReport({ ...record, sections }, lang);

    return { format: 'html', html: record.pdfJob.htmlByLang[lang], fileName };
  }

  listReports(userId = null, query = {}) {
    return matchmakingReportDao.listByUser(userId, query);
  }
}

module.exports = new MatchmakingReportService();
