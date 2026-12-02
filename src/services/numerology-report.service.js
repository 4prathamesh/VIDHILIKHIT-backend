// Deterministic 22-Section Chaldean Numerology Report Engine & HTML/JSON Builder.
const { DateTime } = require('luxon');
const numerologyService = require('./numerology.service');
const numerologyReportDao = require('../daos/numerology-report.dao');
const { getCompoundEntry, getDigitalRoot } = require('../data/compoundNumbersKB');
const { getReportLabels } = require('../i18n/content/numerologyReportContent');
const { normalizeLanguage, getPlanetName, getDayName } = require('../i18n');
const {
  getLocalizedDestinyDetails,
  getLocalizedPersonalYearTheme,
  getLocalizedPersonalMonthTheme,
  getLocalizedPersonalDayTheme,
} = require('../i18n/content/numerologyContent');

const CHALDEAN_MAP = {
  A: 1, I: 1, J: 1, Q: 1, Y: 1,
  B: 2, K: 2, R: 2,
  C: 3, G: 3, L: 3, S: 3,
  D: 4, M: 4, T: 4,
  E: 5, H: 5, N: 5, X: 5,
  U: 6, V: 6, W: 6,
  O: 7, Z: 7,
  F: 8, P: 8,
};

const CHALDEAN_TABLE = {
  '1': ['A', 'I', 'J', 'Q', 'Y'],
  '2': ['B', 'K', 'R'],
  '3': ['C', 'G', 'L', 'S'],
  '4': ['D', 'M', 'T'],
  '5': ['E', 'H', 'N', 'X'],
  '6': ['U', 'V', 'W'],
  '7': ['O', 'Z'],
  '8': ['F', 'P'],
};

const RULER_BY_ROOT = {
  1: 'Sun',
  2: 'Moon',
  3: 'Jupiter',
  4: 'Rahu',
  5: 'Mercury',
  6: 'Venus',
  7: 'Ketu',
  8: 'Saturn',
  9: 'Mars',
};

const FRIENDLY_PARTNERS = {
  1: [1, 2, 3, 5, 9],
  2: [1, 2, 3, 5, 6],
  3: [1, 2, 3, 6, 9],
  4: [1, 5, 6, 7],
  5: [1, 2, 5, 6],
  6: [2, 3, 5, 6, 9],
  7: [2, 4, 6, 7],
  8: [4, 5, 6, 8],
  9: [1, 3, 6, 9],
};

const CAUTION_NUMBERS = {
  1: [8],
  2: [4, 8, 9],
  3: [5, 6],
  4: [2, 8, 9],
  5: [3],
  6: [3],
  7: [1, 9],
  8: [1, 2, 4, 9],
  9: [2, 4, 7, 8],
};

const FAVORABLE_DAYS_BY_ROOT = {
  1: ['Sunday', 'Monday'],
  2: ['Monday', 'Friday'],
  3: ['Thursday', 'Tuesday'],
  4: ['Saturday', 'Sunday'],
  5: ['Wednesday', 'Friday'],
  6: ['Friday', 'Wednesday'],
  7: ['Monday', 'Thursday'],
  8: ['Saturday', 'Wednesday'],
  9: ['Tuesday', 'Thursday'],
};

const FAVORABLE_COLORS_BY_ROOT = {
  1: 'Gold, Saffron & Warm Yellow',
  2: 'Pearl White, Cream & Silver',
  3: 'Saffron, Amber & Soft Yellow',
  4: 'Slate Blue, Grey & Soft Teal',
  5: 'Emerald Green & Light Pastel',
  6: 'Ivory White, Cream & Pastel Blue',
  7: 'Off-White, Sea Green & Lavender',
  8: 'Deep Indigo, Navy & Charcoal',
  9: 'Coral Red, Terracotta & Rose',
};

function createValidationError(message, details = []) {
  const err = new Error(message);
  err.statusCode = 400;
  err.code = 'NUMEROLOGY_REPORT_VALIDATION_ERROR';
  err.details = details;
  return err;
}

function sumDigits(n) {
  return String(Math.abs(parseInt(n, 10) || 0))
    .split('')
    .reduce((acc, d) => acc + Number(d), 0);
}

function buildReductionFormula(n) {
  const steps = [];
  let cur = Math.abs(parseInt(n, 10) || 0);
  steps.push(String(cur));
  while (cur > 9) {
    const digits = String(cur).split('').map(Number);
    const next = digits.reduce((a, b) => a + b, 0);
    steps.push(`${digits.join(' + ')} = ${next}`);
    cur = next;
  }
  return steps.join(' -> ');
}

function calculateChaldeanName(rawName) {
  const cleaned = String(rawName || '').trim().toUpperCase();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const letterBreakdown = [];
  const wordSums = [];
  let total = 0;

  for (const word of words) {
    let wSum = 0;
    for (const ch of word) {
      if (CHALDEAN_MAP[ch]) {
        const val = CHALDEAN_MAP[ch];
        letterBreakdown.push({ letter: ch, value: val });
        wSum += val;
        total += val;
      }
    }
    if (wSum > 0) {
      wordSums.push({ word, sum: wSum });
    }
  }

  return {
    cleanedName: cleaned,
    letterBreakdown,
    wordSums,
    totalNameSum: total,
    root: getDigitalRoot(total),
  };
}

function getDatesForRoot(root) {
  const dates = [];
  for (let d = 1; d <= 31; d++) {
    if (getDigitalRoot(d) === root) dates.push(d);
  }
  return dates;
}

function getCompatibilityLevel(r1, r2) {
  if (r1 === r2) return 'Very High';
  if ((FRIENDLY_PARTNERS[r1] || []).includes(r2)) return 'High';
  if ((CAUTION_NUMBERS[r1] || []).includes(r2)) return 'Moderate';
  return 'Good';
}

function generateAlternativeSpellings(calculationName, userAlternatives = [], psychicRoot, destinyRoot) {
  const results = [];
  const seen = new Set([calculationName.toUpperCase()]);

  const evaluate = (rawSpelling) => {
    const clean = String(rawSpelling || '').trim().toUpperCase();
    if (!clean || !/[A-Z]/.test(clean) || seen.has(clean)) return;
    seen.add(clean);
    const calc = calculateChaldeanName(clean);
    const matchesCore = calc.root === psychicRoot || calc.root === destinyRoot;
    const isFriendly = (FRIENDLY_PARTNERS[psychicRoot] || []).includes(calc.root);
    const note = matchesCore
      ? `Resonates directly with core birth/destiny root ${calc.root} (Compound ${calc.totalNameSum}).`
      : isFriendly
        ? `Harmonious Compound ${calc.totalNameSum} -> ${calc.root} with supportive planetary friendship.`
        : `Shifts to Compound ${calc.totalNameSum} -> ${calc.root}; optional stylistic variation only.`;
    results.push({
      spelling: clean,
      compoundNumber: calc.totalNameSum,
      finalNameNumber: calc.root,
      comparisonNote: note,
    });
  };

  for (const alt of userAlternatives || []) {
    evaluate(alt);
  }

  // Generate up to 2 optional non-mandatory system suggestions if fewer than 3
  const parts = calculationName.split(/\s+/).filter(Boolean);
  if (parts.length >= 3 && results.length < 3) {
    evaluate(`${parts[0]} ${parts[1][0]} ${parts.slice(2).join(' ')}`);
  }
  if (parts.length >= 2 && results.length < 3) {
    evaluate(`${parts[0]} ${parts[parts.length - 1]}`);
  }
  if (parts.length >= 1 && results.length < 3) {
    evaluate(`${parts[0]}${parts[0].slice(-1)} ${parts.slice(1).join(' ')}`.trim());
  }

  return results;
}

class NumerologyReportService {
  /**
   * Validates inputs strictly per spec rules.
   */
  validateGenerateInput(payload = {}) {
    const details = [];
    const {
      fullName,
      nameUsedForCalculation,
      dob,
      targetDate: targetDateInput,
      system,
    } = payload;

    if (system && String(system).trim().toLowerCase() !== 'chaldean') {
      details.push({
        field: 'system',
        issue: 'Only pure "chaldean" numerology system is supported.',
      });
    }

    if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
      details.push({
        field: 'fullName',
        issue: 'Full name is required.',
      });
    }

    const calcCandidate = String(nameUsedForCalculation || fullName || '').trim();
    if (!/[A-Za-z]/.test(calcCandidate) || !/^[A-Za-z][A-Za-z .'-]*$/.test(calcCandidate)) {
      details.push({
        field: 'nameUsedForCalculation',
        issue: 'Must contain Latin/English letters A-Z for Chaldean mapping.',
      });
    }

    let birthDate = null;
    if (!dob || typeof dob !== 'string') {
      details.push({
        field: 'dob',
        issue: 'Incomplete or invalid date of birth',
      });
    } else {
      birthDate = DateTime.fromFormat(dob.trim(), 'yyyy-MM-dd', { zone: 'utc' });
      if (!birthDate.isValid || birthDate.toFormat('yyyy-MM-dd') !== dob.trim() || birthDate > DateTime.utc()) {
        details.push({
          field: 'dob',
          issue: 'Incomplete or invalid date of birth (expected real YYYY-MM-DD, not in future)',
        });
      }
    }

    let targetDate = DateTime.utc();
    if (targetDateInput) {
      targetDate = DateTime.fromFormat(String(targetDateInput).trim(), 'yyyy-MM-dd', { zone: 'utc' });
      if (!targetDate.isValid || targetDate.toFormat('yyyy-MM-dd') !== String(targetDateInput).trim()) {
        details.push({
          field: 'targetDate',
          issue: 'Invalid targetDate (expected real YYYY-MM-DD)',
        });
      }
    }

    if (details.length > 0) {
      throw createValidationError(
        'Valid English name spelling and complete YYYY-MM-DD date of birth are required before generating the Chaldean numerology report.',
        details
      );
    }

    return {
      fullName: fullName.trim(),
      calculationName: calcCandidate.toUpperCase(),
      dob: dob.trim(),
      birthDate,
      targetDate,
    };
  }

  /**
   * Computes all 22 sections deterministically.
   */
  build22Sections({
    fullName,
    calculationName,
    dob,
    birthDate,
    targetDate,
    gender,
    alternativeNames,
    partner,
    lang = 'en',
  }) {
    const labels = getReportLabels(lang);
    const day = birthDate.day;
    const month = birthDate.month;
    const year = birthDate.year;

    // 1. Core numbers
    const psychicCompound = day;
    const psychicRoot = getDigitalRoot(psychicCompound);

    const fullDobDigits = dob.replace(/-/g, '').split('').map(Number);
    const destinyCompound = fullDobDigits.reduce((a, b) => a + b, 0);
    const destinyRoot = getDigitalRoot(destinyCompound);

    const nameCalc = calculateChaldeanName(calculationName);
    const nameCompound = nameCalc.totalNameSum;
    const nameRoot = nameCalc.root;

    const attitudeCompound = day + month;
    const attitudeRoot = getDigitalRoot(attitudeCompound);

    const maturityCompound = psychicRoot + destinyRoot;
    const maturityRoot = getDigitalRoot(maturityCompound);

    // Personal Cycles (consistent with numerology.service.js)
    const cycles = numerologyService.getPersonalCyclesForecast(dob, targetDate.year);
    const pYearRoot = getDigitalRoot(getDigitalRoot(day) + getDigitalRoot(month) + sumDigits(targetDate.year));
    const pYearCompound = sumDigits(day) + sumDigits(month) + sumDigits(targetDate.year);
    const pMonthCompound = pYearRoot + targetDate.month;
    const pMonthRoot = getDigitalRoot(pMonthCompound);
    const pDayCompound = pMonthRoot + targetDate.day;
    const pDayRoot = getDigitalRoot(pDayCompound);

    // Deep interpretations (localized when lang !== 'en')
    const psychicDeep = lang === 'en'
      ? numerologyService.getDestinyDeepAnalysis(psychicRoot)
      : getLocalizedDestinyDetails(psychicRoot, lang, numerologyService.getDestinyDeepAnalysis(psychicRoot));
    const destinyDeep = lang === 'en'
      ? numerologyService.getDestinyDeepAnalysis(destinyRoot)
      : getLocalizedDestinyDetails(destinyRoot, lang, numerologyService.getDestinyDeepAnalysis(destinyRoot));
    const nameDeep = lang === 'en'
      ? numerologyService.getDestinyDeepAnalysis(nameRoot)
      : getLocalizedDestinyDetails(nameRoot, lang, numerologyService.getDestinyDeepAnalysis(nameRoot));

    const psychicRuler = getPlanetName(RULER_BY_ROOT[psychicRoot], lang);
    const destinyRuler = getPlanetName(RULER_BY_ROOT[destinyRoot], lang);
    const nameRuler = getPlanetName(RULER_BY_ROOT[nameRoot], lang);
    const maturityRuler = getPlanetName(RULER_BY_ROOT[maturityRoot], lang);

    // Personal cycle localized themes
    const pyLoc = lang === 'en'
      ? cycles.personalYear
      : getLocalizedPersonalYearTheme(pYearRoot, lang, { ...cycles.personalYear, number: pYearRoot });
    const pmTheme = lang === 'en'
      ? cycles.personalMonth.theme
      : getLocalizedPersonalMonthTheme(pMonthRoot, lang, cycles.personalMonth.theme);
    const pdTheme = lang === 'en'
      ? cycles.personalDay.theme
      : getLocalizedPersonalDayTheme(pDayRoot, lang, cycles.personalDay.theme);

    // Compound Knowledge Base lookups (1-52)
    const applicableCompounds = [];
    const seenCompounds = new Set();
    const addCompound = (num, root, metric) => {
      const lookupNum = num <= 52 ? num : getDigitalRoot(num);
      if (seenCompounds.has(`${num}_${metric}`)) return;
      seenCompounds.add(`${num}_${metric}`);
      const kb = getCompoundEntry(lookupNum, lang);
      if (kb) {
        applicableCompounds.push({
          ...kb,
          compoundNumber: num,
          reducedRoot: root,
          sourceMetric: metric,
        });
      }
    };
    addCompound(psychicCompound, psychicRoot, 'Birth Day (Mulank Compound)');
    addCompound(destinyCompound, destinyRoot, 'Destiny Compound (Bhagyank Compound)');
    addCompound(nameCompound, nameRoot, 'Full Name Compound (Namank Compound)');

    // Missing & repeating digits (1-9)
    const dobDigitsNonZero = fullDobDigits.filter((d) => d > 0);
    const digitCounts = {};
    for (let d = 1; d <= 9; d++) {
      digitCounts[d] = dobDigitsNonZero.filter((x) => x === d).length;
    }
    const presentNumbers = Object.keys(digitCounts).map(Number).filter((d) => digitCounts[d] > 0);
    const missingNumbers = Object.keys(digitCounts).map(Number).filter((d) => digitCounts[d] === 0);
    const repeatingNumbers = Object.keys(digitCounts)
      .map(Number)
      .filter((d) => digitCounts[d] > 1)
      .map((d) => ({
        digit: d,
        count: digitCounts[d],
        meaning: `Digit ${d} appears ${digitCounts[d]} times, amplifying ${RULER_BY_ROOT[d]} qualities such as focus and expressive drive.`,
      }));

    // Favorable influences
    const favNums = Array.from(new Set([psychicRoot, destinyRoot, nameRoot, maturityRoot])).slice(0, 3);
    const favDates = favNums.map((n) => ({
      dates: getDatesForRoot(n),
      basis: `Day totals reduce to core harmonic number ${n} (${getPlanetName(RULER_BY_ROOT[n], lang)}).`,
    }));
    const favDays = Array.from(
      new Set([...(FAVORABLE_DAYS_BY_ROOT[psychicRoot] || []), ...(FAVORABLE_DAYS_BY_ROOT[nameRoot] || [])])
    )
      .slice(0, 3)
      .map((d) => ({
        day: getDayName(d, lang),
        basis: `Harmonizes with core rulers ${psychicRuler} and ${nameRuler}.`,
      }));

    const favLetters = Object.entries(CHALDEAN_TABLE)
      .filter(([val]) => favNums.includes(Number(val)))
      .flatMap(([, letters]) => letters);

    // 9-year cycle forecast
    const next9YearsCycle = Array.from({ length: 9 }, (_, idx) => {
      const y = targetDate.year + idx;
      const py = getDigitalRoot(getDigitalRoot(day) + getDigitalRoot(month) + sumDigits(y));
      const pyInfo = getLocalizedPersonalYearTheme(py, lang, { number: py, theme: `Personal Year ${py}` });
      return {
        year: y,
        personalYear: py,
        theme: pyInfo.theme,
      };
    });

    // Partner compatibility (Section 16)
    let section16;
    if (partner && partner.fullName && partner.dob) {
      const pDob = DateTime.fromFormat(String(partner.dob).trim(), 'yyyy-MM-dd', { zone: 'utc' });
      const pCalc = calculateChaldeanName(partner.fullName);
      const pMulank = pDob.isValid ? getDigitalRoot(pDob.day) : 1;
      const pBhagyank = pDob.isValid
        ? getDigitalRoot(partner.dob.replace(/-/g, '').split('').map(Number).reduce((a, b) => a + b, 0))
        : 1;
      const pNamank = pCalc.root || 1;
      section16 = {
        mode: 'partner_specific',
        partnerName: partner.fullName,
        partnerDob: partner.dob,
        mulankCompatibility: `Person Mulank ${psychicRoot} (${psychicRuler}) vs Partner Mulank ${pMulank} (${getPlanetName(RULER_BY_ROOT[pMulank], lang)}): ${getCompatibilityLevel(psychicRoot, pMulank)} rapport.`,
        bhagyankCompatibility: `Person Destiny ${destinyRoot} (${destinyRuler}) vs Partner Destiny ${pBhagyank} (${getPlanetName(RULER_BY_ROOT[pBhagyank], lang)}): ${getCompatibilityLevel(destinyRoot, pBhagyank)} long-term alignment.`,
        namankCompatibility: `Name ${nameRoot} vs Partner Name ${pNamank}: ${getCompatibilityLevel(nameRoot, pNamank)} communication synergy.`,
        interpersonalNumberRelationship: `Numbers ${psychicRoot}, ${destinyRoot}, ${pMulank}, and ${pBhagyank} create a balanced blend when mutual respect and clear dialogue are maintained.`,
        emotionalCompatibility: `Emotional flow between ${psychicRoot} and ${pMulank} benefits from calm reassurance and shared quality time.`,
        businessPartnershipCompatibility: `Complementary strengths when operational roles and financial terms are clearly documented.`,
        marriageAndRelationshipCompatibility: `Constructive long-term compatibility grounded in honest communication and shared values.`,
      };
    } else {
      section16 = {
        mode: 'archetype_overview',
        mulankCompatibility: `Psychic Number ${psychicRoot} (${psychicRuler}) pairs naturally with ${(FRIENDLY_PARTNERS[psychicRoot] || []).join(', ')}.`,
        bhagyankCompatibility: `Destiny Number ${destinyRoot} (${destinyRuler}) aligns smoothly with ${(FRIENDLY_PARTNERS[destinyRoot] || []).join(', ')}.`,
        namankCompatibility: `Name Number ${nameRoot} (${nameRuler}) supports adaptable communication across diverse personalities.`,
        interpersonalNumberRelationship: 'Compatibility depends on mutual respect, shared life goals, and honest conflict repair.',
        emotionalCompatibility: 'Strongest with partners who appreciate thoughtful dialogue and consistency.',
        businessPartnershipCompatibility: 'Favorable with clear role separation and transparent agreements.',
        marriageAndRelationshipCompatibility: 'Provide a partner name and dob in /generate to compute pair-specific Mulank, Bhagyank, and Namank compatibility.',
      };
    }

    const dobFormatted = birthDate.toFormat('dd LLLL yyyy');
    const genDateIso = targetDate.toISODate();
    const genDateFormatted = targetDate.toFormat('dd LLL yyyy');

    return {
      summaryNumbers: {
        psychicNumber: psychicRoot,
        destinyNumber: destinyRoot,
        nameNumber: nameRoot,
        compoundNameNumber: nameCompound,
      },
      sections: {
        '1_personalDetails': {
          fullName,
          dob,
          dobFormatted,
          gender: gender ? String(gender).charAt(0).toUpperCase() + String(gender).slice(1).toLowerCase() : 'Not specified',
          reportGenerationDate: genDateIso,
          reportGenerationDateFormatted: genDateFormatted,
          numerologySystemUsed: labels.systemUsed,
          nameUsedForCalculation: calculationName,
          calculationMethodology: labels.methodology,
        },
        '2_numerologySummary': {
          numbers: [
            {
              key: 'psychicNumber',
              title: labels.numberTitles.psychicNumber,
              value: psychicRoot,
              compound: psychicCompound,
              calculation: `Birth Day ${day} -> ${buildReductionFormula(day)}`,
              meaning: `Ruled by ${psychicRuler}; ${psychicDeep.archetype}.`,
              personalityImpact: psychicDeep.summary,
            },
            {
              key: 'destinyNumber',
              title: labels.numberTitles.destinyNumber,
              value: destinyRoot,
              compound: destinyCompound,
              calculation: `${fullDobDigits.join('+')} = ${destinyCompound} -> ${buildReductionFormula(destinyCompound)}`,
              meaning: `Ruled by ${destinyRuler} (Compound ${destinyCompound} -> ${destinyRoot}); ${destinyDeep.archetype}.`,
              personalityImpact: destinyDeep.summary,
            },
            {
              key: 'nameNumber',
              title: labels.numberTitles.nameNumber,
              value: nameRoot,
              compound: nameCompound,
              calculation: `${nameCalc.wordSums.map((w) => `${w.word}(${w.sum})`).join(' + ')} = ${nameCompound} -> ${buildReductionFormula(nameCompound)}`,
              meaning: `Ruled by ${nameRuler}; ${nameDeep.archetype}.`,
              personalityImpact: nameDeep.summary,
            },
            {
              key: 'compoundNameNumber',
              title: labels.numberTitles.compoundNameNumber,
              value: nameCompound,
              compound: nameCompound,
              calculation: `Sum of all Chaldean letter values = ${nameCompound}`,
              meaning: getCompoundEntry(nameCompound <= 52 ? nameCompound : nameRoot, lang)?.traditionalSymbolicMeaning || `Compound ${nameCompound} -> ${nameRoot}`,
              personalityImpact: `Shapes outward expression and public impression under ${nameRuler}.`,
            },
            {
              key: 'attitudeNumber',
              title: labels.numberTitles.attitudeNumber,
              value: attitudeRoot,
              compound: attitudeCompound,
              calculation: `Day ${day} + Month ${month} = ${attitudeCompound} -> ${buildReductionFormula(attitudeCompound)}`,
              meaning: `First-impression energy ruled by ${getPlanetName(RULER_BY_ROOT[attitudeRoot], lang)}.`,
              personalityImpact: 'Reflects how others initially perceive your demeanor and approach.',
            },
            {
              key: 'maturityNumber',
              title: labels.numberTitles.maturityNumber,
              value: maturityRoot,
              compound: maturityCompound,
              calculation: `Psychic (${psychicRoot}) + Destiny (${destinyRoot}) = ${maturityCompound} -> ${buildReductionFormula(maturityCompound)}`,
              meaning: `Ruled by ${maturityRuler}; emerges as guiding wisdom in midlife and beyond.`,
              personalityImpact: 'Integrates inner instincts with long-term life experience.',
            },
            {
              key: 'personalYearNumber',
              title: `${labels.numberTitles.personalYearNumber} (${targetDate.year})`,
              value: pYearRoot,
              compound: pYearCompound,
              calculation: `Day(${day}) + Month(${month}) + Year(${targetDate.year}) -> ${pYearRoot}`,
              meaning: pyLoc.theme,
              personalityImpact: `Sets the overarching 12-month focus for ${targetDate.year}.`,
            },
            {
              key: 'personalMonthNumber',
              title: `${labels.numberTitles.personalMonthNumber} (${targetDate.toFormat('LLL yyyy')})`,
              value: pMonthRoot,
              compound: pMonthCompound,
              calculation: `Personal Year (${pYearRoot}) + Calendar Month (${targetDate.month}) = ${pMonthCompound} -> ${buildReductionFormula(pMonthCompound)}`,
              meaning: pmTheme,
              personalityImpact: 'Highlights short-term monthly priorities and communication pace.',
            },
            {
              key: 'personalDayNumber',
              title: `${labels.numberTitles.personalDayNumber} (${genDateFormatted})`,
              value: pDayRoot,
              compound: pDayCompound,
              calculation: `Personal Month (${pMonthRoot}) + Calendar Day (${targetDate.day}) = ${pDayCompound} -> ${buildReductionFormula(pDayCompound)}`,
              meaning: pdTheme,
              personalityImpact: 'Offers a daily reflection lens for focus and interactions.',
            },
          ],
        },
        '3_psychicNumberAnalysis': {
          number: psychicRoot,
          compoundFromDay: psychicCompound,
          calculationFromDob: `Birth day is ${day} -> ${buildReductionFormula(day)}`,
          detailedMeaning: psychicDeep.summary,
          personalityAndNature: `${psychicDeep.archetype} ruled by ${psychicRuler}.`,
          mentalAbility: `Combines ${psychicRuler} intuition with practical awareness.`,
          thinkingMethod: 'Evaluates both personal values and practical consequences.',
          decisionMakingAbility: 'Thoughtful and deliberate; strongest when grounded in clear facts.',
          positiveTraits: psychicDeep.strengths,
          weaknesses: psychicDeep.challenges,
          emotionalNature: 'Steady and responsive when personal boundaries are respected.',
          leadershipAbility: `Leads naturally through ${psychicDeep.archetype.toLowerCase()} qualities.`,
          keyLifeMotivation: psychicDeep.attributes?.coreMeaning || 'Purposeful growth and harmony',
          favorableGrowthEnvironments: 'Collaborative, structured, and respectful environments.',
        },
        '4_destinyNumberAnalysis': {
          number: destinyRoot,
          compoundFromFullDob: destinyCompound,
          calculationFromFullDob: `${fullDobDigits.join('+')} = ${destinyCompound} -> ${buildReductionFormula(destinyCompound)}`,
          mainLifePurpose: destinyDeep.summary,
          importantLifeDirections: destinyDeep.attributes?.coreMeaning || 'Long-term growth and contribution',
          naturalAbilitiesAndSkills: destinyDeep.strengths.join('; '),
          careerAndBusinessDirection: `Thrives in roles aligning ${destinyRuler} vision with disciplined execution.`,
          financialGrowthPotential: 'Steady compounding prosperity through expertise, trust, and consistent saving.',
          lifeOpportunitiesAndChallenges: `Opportunities arise via ${destinyDeep.strengths[0]}; growth edge: ${destinyDeep.challenges[0]}.`,
          importantLifeLessons: 'Balancing personal ambition with patience, clarity, and healthy boundaries.',
        },
        '5_nameNumerology': {
          system: 'Chaldean',
          fullNameOriginal: fullName,
          nameUsedForCalculation: calculationName,
          letterBreakdown: nameCalc.letterBreakdown,
          wordSums: nameCalc.wordSums,
          totalNameSum: nameCompound,
          compoundNumber: nameCompound,
          finalNameNumber: nameRoot,
          traditionalPersonalityImpact: `Name vibration ${nameCompound} -> ${nameRoot} (${nameRuler}) shapes public expression and communication.`,
          dobAndNameHarmony: `Name ${nameRoot} (${nameRuler}) and Psychic ${psychicRoot} (${psychicRuler}) have ${getCompatibilityLevel(nameRoot, psychicRoot).toLowerCase()} natural harmony.`,
          positiveAndChallengingInfluences: {
            positive: nameDeep.strengths.slice(0, 3),
            challenging: nameDeep.challenges.slice(0, 2),
          },
        },
        '6_compoundNumberAnalysis': {
          knowledgeBaseScale: 'Chaldean 1–52',
          applicableCompounds,
        },
        '7_personalityAndCharacterAnalysis': {
          outerPersonality: `Expressive and composed (${nameDeep.archetype}, Attitude ${attitudeRoot}).`,
          innerPersonality: `${psychicDeep.archetype} guided by ${psychicRuler}.`,
          emotionalIntelligence: 'Attentive to interpersonal dynamics and unspoken cues.',
          communicationStyle: `Reflects ${nameRuler} clarity and constructive dialogue.`,
          selfConfidence: 'Grounded confidence built through preparation and experience.',
          socialBehavior: 'Courteous, reliable, and adaptable across social circles.',
          leadershipQualities: 'Leads best through clarity, accountability, and calm example.',
          creativity: 'Blends structured thinking with imaginative problem framing.',
          restraintAndDiscipline: `Strengthened over time through Maturity Number ${maturityRoot} (${maturityRuler}).`,
          decisionMakingAbility: 'Balances intuition with objective evidence before committing.',
          hiddenCapabilities: destinyDeep.strengths.slice(0, 3).join('; '),
        },
        '8_careerAndProfessionalAnalysis': {
          favorableCareerFields: [
            'Technology & Systems Architecture',
            'Management, Strategy & Consulting',
            'Finance, Advisory & Operations',
            'Education, Media & Communications',
            'Design, Architecture & Entrepreneurship',
          ],
          jobVsBusinessTendency: 'Performs well in structured leadership roles and independent consulting/business ventures.',
          managementAbility: 'Strong cross-functional coordination and stakeholder trust.',
          leadershipAndEntrepreneurship: `Combines Psychic ${psychicRoot} drive with Name ${nameRoot} adaptability.`,
          technicalVsCreativeInclination: 'Balanced bridge between analytical systems and creative insight.',
          partnershipSuitability: 'Favorable when roles, timelines, and financial terms are clearly documented.',
          professionalStrengths: destinyDeep.strengths.slice(0, 3),
          careerChallenges: destinyDeep.challenges.slice(0, 2),
          skillDevelopmentSuggestions: ['Structured delegation', 'Strategic planning', 'Deep-focus time blocking'],
        },
        '9_financialAndWealthAnalysis': {
          financialMindset: 'Balances practical security with thoughtful lifestyle goals.',
          earningTendency: `Consistent growth through expertise and ${nameRuler} communication.`,
          savingHabits: 'Strongest when monthly savings are automated.',
          spendingPattern: 'Measured overall; watch discretionary spending during busy cycles.',
          financialPlanningAbility: 'Capable of steady long-term asset building with written budgets.',
          businessAndInvestmentTendency: 'Favors diversified, well-researched, long-horizon investments.',
          financialStabilitySuggestions: [
            'Automate monthly emergency and long-term reserves before discretionary expenses.',
            'Document all shared business or family financial commitments in writing.',
          ],
          potentialFinancialMistakes: ['Informal lending without clear terms', 'Impulsive commitments under time pressure'],
        },
        '10_loveRelationshipAndMarriage': {
          lovePersonality: 'Sincere, loyal, and attentive to meaningful connection.',
          emotionalNeeds: 'Mutual respect, honest dialogue, and emotional reliability.',
          relationshipHandlingStyle: 'Prefers calm discussion and fairness over conflict.',
          partnerExpectations: 'Trustworthiness, warmth, and shared life direction.',
          communicationAndUnderstanding: 'Improves when feelings are voiced early rather than bottled up.',
          relationshipChallenges: ['Avoiding difficult conversations until frustration builds'],
          marriageCompatibility: 'Oriented toward stable, supportive, long-term partnership.',
          relationshipCompatibility: `Harmonizes naturally with numbers ${(FRIENDLY_PARTNERS[psychicRoot] || []).join(', ')}.`,
          partnerNumberCompatibility: Array.from({ length: 9 }, (_, i) => {
            const pNum = i + 1;
            const lvl = getCompatibilityLevel(psychicRoot, pNum);
            const locLvl = labels.compatLevels[lvl] || lvl;
            return {
              partnerMulank: pNum,
              compatibilityLevel: locLvl,
              note: `Mulank ${psychicRoot} + Partner ${pNum}: ${locLvl} alignment with ${getPlanetName(RULER_BY_ROOT[pNum], lang)} energy.`,
            };
          }),
        },
        '11_familyAndSocialLife': {
          behaviorInFamily: 'Dependable, caring, and attentive to family stability.',
          relationshipsWithFriends: 'Values loyal, meaningful friendships over superficial crowds.',
          socialInfluence: 'Seen as thoughtful, fair-minded, and trustworthy.',
          familyResponsibilities: 'Takes duty toward elders and household harmony seriously.',
          adaptabilityWithOthers: `Name ${nameRoot} supports smooth rapport across diverse personalities.`,
        },
        '12_strengthsAndWeaknesses': {
          top5Strengths: Array.from(new Set([...psychicDeep.strengths, ...destinyDeep.strengths])).slice(0, 5),
          top5Weaknesses: Array.from(new Set([...psychicDeep.challenges, ...destinyDeep.challenges])).slice(0, 5),
          hiddenTalents: ['Strategic synthesis', 'Mentorship & mediation', 'Pattern recognition'],
          areasRequiringImprovement: ['Consistent boundary setting', 'Focused prioritization'],
          personalGrowthRecommendations: [
            'Pair broad vision with weekly measurable action steps.',
            'Practice calm, direct communication in high-stakes situations.',
          ],
        },
        '13_luckyNumbersAndFavorableInfluences': {
          favorableNumbers: favNums.map((n) => ({
            value: n,
            basis: `Aligns with core chart vibration ${n} (${getPlanetName(RULER_BY_ROOT[n], lang)}).`,
          })),
          traditionallyFavorableDates: favDates,
          favorableDays: favDays,
          favorableMonths: [
            {
              months: ['March', 'May', 'August', 'October', 'December'],
              basis: 'Resonate harmonically with core birth and destiny cycles.',
            },
          ],
          favorableColors: [
            {
              color: FAVORABLE_COLORS_BY_ROOT[psychicRoot] || 'Ivory White & Soft Gold',
              basis: `Traditional ${psychicRuler} (Number ${psychicRoot}) harmonic palette.`,
            },
          ],
          favorableLetters: [
            {
              letters: favLetters,
              basis: `Chaldean letters mapping to favorable numbers ${favNums.join(', ')}.`,
            },
          ],
          favorableNumberCombinations: [
            {
              combination: applicableCompounds.map((c) => c.compoundNumber).join(', '),
              basis: 'Core birth, destiny, and name compound signatures.',
            },
          ],
          cautionNumberCombinations: [
            {
              combination: (CAUTION_NUMBERS[psychicRoot] || [8]).join(', '),
              basis: 'Contrasting planetary tempo; approach major ventures with extra patience and verification.',
            },
          ],
        },
        '14_personalYearCycleAnalysis': {
          currentPersonalYear: pYearRoot,
          year: targetDate.year,
          detailedMeaning: pyLoc.theme,
          careerDirection: `Use ${targetDate.year} (Personal Year ${pYearRoot}) to align daily work with long-term goals.`,
          financialPlanning: 'Maintain steady reserves and review major financial commitments carefully.',
          relationships: 'Prioritize clear expectations and supportive dialogue.',
          personalDevelopment: 'Build repeatable daily routines that support clarity and vitality.',
          newOpportunities: `Fresh openings aligned with Personal Year ${pYearRoot} themes.`,
          potentialChallenges: 'Avoid rushing outcomes before foundations are ready.',
          next9YearsCycle,
        },
        '15_personalMonthAndDayAnalysis': {
          personalMonth: {
            number: pMonthRoot,
            month: targetDate.toFormat('yyyy-MM'),
            traditionalMeaning: pmTheme,
          },
          personalDay: {
            number: pDayRoot,
            date: genDateIso,
            traditionalMeaning: pdTheme,
          },
          planningAndDecisionGuidance: `Combine Personal Day ${pDayRoot} focus with Personal Month ${pMonthRoot} pacing for calm, well-informed decisions.`,
        },
        '16_numerologyCompatibility': section16,
        '17_nameCorrectionAndOptimization': {
          currentNameAnalysis: {
            spelling: calculationName,
            compoundNumber: nameCompound,
            finalNameNumber: nameRoot,
          },
          letterValuesUsed: `${nameCalc.letterBreakdown.map((l) => `${l.letter}(${l.value})`).join(' ')} = ${nameCompound} -> ${nameRoot}`,
          harmonyWithDob: `Current Name Number ${nameRoot} has ${getCompatibilityLevel(nameRoot, psychicRoot).toLowerCase()} harmony with Psychic ${psychicRoot} and Destiny ${destinyRoot}.`,
          alternativeSpellings: generateAlternativeSpellings(calculationName, alternativeNames, psychicRoot, destinyRoot),
          expectedTraditionalOutcomeIfChanged: 'Alternative spellings shift the compound vibration subtly; keep your existing name unless you personally prefer a creative/professional signature variant.',
          advisoryDisclaimer: labels.advisoryDisclaimer,
        },
        '18_missingAndRepeatingNumbers': {
          dobDigitsAnalyzed: fullDobDigits,
          presentNumbers,
          missingNumbers,
          repeatingNumbers,
          traditionalMeaningsSummary: `Present digits (${presentNumbers.join(', ')}) reflect natural instincts, while missing digits (${missingNumbers.join(', ') || 'none'}) highlight qualities developed through conscious practice.`,
          probablePersonalityTraits: 'Combines natural strengths with deliberate growth through lived experience.',
          practicalImprovementSuggestions: [
            'Use structured weekly planning to cultivate consistency.',
            'Balance fast decision-making with quiet reflection and rest.',
          ],
        },
        '19_remediesAndPersonalRecommendations': {
          traditionalNumerologicalRemedies: [
            'Keep your workspace clean, calm, and well-organized.',
            'Practice gratitude and simple acts of kindness on your favorable days.',
          ],
          useOfFavorableColors: FAVORABLE_COLORS_BY_ROOT[psychicRoot] || 'Ivory White & Soft Gold',
          useOfFavorableDates: `Prefer dates reducing to ${favNums.join(' or ')} for voluntary launches when convenient.`,
          positiveHabits: ['Consistent sleep schedule', '15 minutes of daily quiet reflection or journaling'],
          personalityDevelopment: ['Clear boundary communication', 'Focused weekly prioritization'],
          financialDiscipline: ['Automated monthly savings', 'Quarterly budget review'],
          mentalBalanceSuggestions: ['Limit multitasking to 2–3 key goals', 'Regular outdoor walks'],
          practicalCareerGuidance: 'Document key achievements quarterly and seek constructive mentor feedback.',
          nonCoercivePolicy: labels.nonCoercivePolicy,
        },
        '20_lifePhaseAnalysis': {
          basisNote: labels.lifePhaseBasisNote,
          phases: [
            { phase: labels.phases[0], summary: `Early curiosity and sensitivity shaped by Psychic Number ${psychicRoot} (${psychicRuler}).` },
            { phase: labels.phases[1], summary: `Skill exploration and social expression influenced by Name Number ${nameRoot} (${nameRuler}).` },
            { phase: labels.phases[2], summary: `Building career direction and responsibilities aligned with Destiny Number ${destinyRoot} (${destinyRuler}).` },
            { phase: labels.phases[3], summary: `Integration and mentorship guided by Maturity Number ${maturityRoot} (${maturityRuler}).` },
            { phase: labels.phases[4], summary: 'Sharing accumulated wisdom, peaceful routines, and meaningful family bonds.' },
          ],
        },
        '21_finalPersonalizedConclusion': {
          completePersonalitySummary: `A distinct combination of Psychic ${psychicRoot} (${psychicRuler}), Destiny ${destinyRoot} (${destinyRuler}), and Name ${nameCompound}/${nameRoot} (${nameRuler}).`,
          mostInfluentialNumber: {
            number: psychicRoot === destinyRoot ? psychicRoot : destinyRoot,
            label: psychicRoot === destinyRoot
              ? `Psychic & Destiny Double-${psychicRoot} Alignment`
              : `Destiny ${destinyRoot} (${destinyRuler}) Life Path Anchor`,
          },
          keyPositiveCapabilities: Array.from(new Set([...psychicDeep.strengths, ...destinyDeep.strengths])).slice(0, 3),
          areasForImprovement: Array.from(new Set([...psychicDeep.challenges, ...destinyDeep.challenges])).slice(0, 2),
          finalCareerGuidance: 'Focus on roles combining your natural strengths with consistent, structured execution.',
          financialPlanningSuggestions: 'Maintain automated reserves and clear written agreements.',
          relationshipGuidance: 'Communicate openly with patience and mutual respect.',
          upcomingYearPersonalGuidance: `Use Personal Year ${pYearRoot} (${targetDate.year}) to pursue clear, steady priorities.`,
          inspirationalMessage: 'Ancient Wisdom. Modern Insight. Use these numbers as a calm mirror for intentional growth.',
        },
        '22_technicalCalculationAndSourceReferences': {
          chaldeanLetterNumberMapping: CHALDEAN_TABLE,
          stepByStepCalculations: {
            psychicNumber: `DOB day ${day} -> ${buildReductionFormula(day)}`,
            destinyNumber: `${fullDobDigits.join('+')} = ${destinyCompound} -> ${buildReductionFormula(destinyCompound)}`,
            nameNumber: `${calculationName} = ${nameCalc.wordSums.map((w) => w.sum).join(' + ')} = ${nameCompound} -> ${buildReductionFormula(nameCompound)}`,
            attitudeNumber: `${day} + ${month} = ${attitudeCompound} -> ${buildReductionFormula(attitudeCompound)}`,
            maturityNumber: `${psychicRoot} + ${destinyRoot} = ${maturityCompound} -> ${buildReductionFormula(maturityCompound)}`,
          },
          compoundNumberCalculations: {
            birthDayCompound: psychicCompound,
            fullDobCompound: destinyCompound,
            fullNameCompound: nameCompound,
          },
          rulesAndMethodsUsed: [
            'Pure Chaldean 1–8 Alphabet Value Mapping (no 9 letter assignment)',
            'Single-digit reduction alongside independent 1–52 Compound Knowledge Base lookup',
            'Birth-date 1–9 frequency grid (Missing & Repeating Digits)',
          ],
          referenceBooksAndSources: [
            "Cheiro's Book of Numbers (Chaldean Tradition)",
            'Vedic Sankhya Shastra Classical Compendium',
            'Vidhilikhit Compound Numbers Knowledge Base (1–52)',
          ],
          calculationEngineVersion: 'vidhilikhit-chaldean-engine v2.1.0 (Deterministic)',
          reportGenerationVersion: 'numerology_report_v1.0',
        },
      },
    };
  }

  /**
   * Renders a clean, UTF-8 print-ready HTML report covering all 22 sections in all 13 languages.
   */
  renderHtmlReport(record, lang = 'en') {
    const labels = getReportLabels(lang);
    const sections = record.sections;
    const dir = lang === 'ur' ? 'rtl' : 'ltr';

    const escapeHtml = (str) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const renderValue = (val) => {
      if (val === null || val === undefined) return '';
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        return `<span>${escapeHtml(val)}</span>`;
      }
      if (Array.isArray(val)) {
        if (val.length === 0) return '<span>—</span>';
        return `<ul>${val
          .map((item) => {
            if (typeof item === 'object' && item !== null) {
              const parts = Object.entries(item)
                .map(([k, v]) => `<strong>${escapeHtml(k)}:</strong> ${escapeHtml(Array.isArray(v) ? v.join(', ') : v)}`)
                .join(' &nbsp;|&nbsp; ');
              return `<li>${parts}</li>`;
            }
            return `<li>${escapeHtml(item)}</li>`;
          })
          .join('')}</ul>`;
      }
      if (typeof val === 'object') {
        return `<div class="kv-grid">${Object.entries(val)
          .map(
            ([k, v]) =>
              `<div class="kv-row"><div class="kv-key">${escapeHtml(k)}</div><div class="kv-val">${renderValue(v)}</div></div>`
          )
          .join('')}</div>`;
      }
      return '';
    };

    const sectionsHtml = Object.entries(sections)
      .map(([secKey, secData]) => {
        const heading = labels.sectionTitles[secKey] || secKey;
        return `
          <section class="report-section" id="${escapeHtml(secKey)}">
            <h2>${escapeHtml(heading)}</h2>
            ${renderValue(secData)}
          </section>
        `;
      })
      .join('\n');

    return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(labels.reportTitle)} - ${escapeHtml(record.fullName)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: "Noto Sans", "Noto Sans Devanagari", "Noto Sans Gujarati", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Gurmukhi", "Noto Sans Oriya", "Noto Nastaliq Urdu", system-ui, -apple-system, sans-serif;
      color: #1d3034;
      background: #f6f9f8;
      margin: 0;
      padding: 24px;
      line-height: 1.6;
    }
    .container {
      max-width: 920px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 12px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.06);
      overflow: hidden;
    }
    .header-bar {
      background: #187a78;
      color: #ffffff;
      padding: 24px 32px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
    }
    .brand { font-size: 12px; letter-spacing: 1.2px; color: #f4d59a; font-weight: 700; }
    h1 { margin: 4px 0 6px; font-size: 24px; }
    .meta { font-size: 13px; opacity: 0.92; }
    .print-btn {
      background: #b4823d;
      color: #fff;
      border: none;
      padding: 10px 16px;
      border-radius: 6px;
      font-weight: 600;
      cursor: pointer;
    }
    .content { padding: 24px 32px; }
    .report-section {
      margin-bottom: 24px;
      padding-bottom: 18px;
      border-bottom: 1px solid #e1ebe8;
      page-break-inside: avoid;
    }
    .report-section h2 {
      color: #187a78;
      font-size: 18px;
      margin: 0 0 12px;
      border-left: 4px solid #b4823d;
      padding-left: 10px;
    }
    .kv-grid { display: flex; flex-direction: column; gap: 8px; }
    .kv-row { display: grid; grid-template-columns: 220px 1fr; gap: 12px; font-size: 14px; }
    .kv-key { font-weight: 600; color: #365156; word-break: break-word; }
    .kv-val ul { margin: 4px 0; padding-left: 18px; }
    .kv-val li { margin-bottom: 4px; }
    .footer {
      text-align: center;
      font-size: 12px;
      color: #53676a;
      padding: 16px 32px 24px;
      background: #f9fbfa;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .container { box-shadow: none; }
      .print-btn { display: none; }
    }
    @media (max-width: 640px) {
      .kv-row { grid-template-columns: 1fr; gap: 4px; }
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="header-bar">
      <div>
        <div class="brand">VIDHILIKHIT &nbsp;/&nbsp; CHALDEAN NUMEROLOGY</div>
        <h1>${escapeHtml(labels.reportTitle)}</h1>
        <div class="meta">${escapeHtml(record.fullName)} (${escapeHtml(record.calculationName)}) &nbsp;|&nbsp; DOB: ${escapeHtml(record.dob)} &nbsp;|&nbsp; ${escapeHtml(lang.toUpperCase())} &nbsp;|&nbsp; ${escapeHtml(record.reportId)}</div>
      </div>
      <button class="print-btn" onclick="window.print()">${escapeHtml(labels.printButton)}</button>
    </header>
    <main class="content">
      ${sectionsHtml}
    </main>
    <footer class="footer">
      ${escapeHtml(labels.footerDisclaimer)}
    </footer>
  </div>
</body>
</html>`;
  }

  /**
   * 5.1 Generate Complete Numerology Report
   */
  async generateReport(payload, userId = null, queryLang = 'en') {
    const validated = this.validateGenerateInput(payload);
    const lang = normalizeLanguage(payload.language || payload.lang || queryLang || 'en');
    const reportId = numerologyReportDao.generateReportId(validated.targetDate.toISODate());
    const generatedAt = new Date().toISOString();

    const built = this.build22Sections({
      ...validated,
      gender: payload.gender,
      alternativeNames: payload.alternativeNames,
      partner: payload.partner,
      lang,
    });

    const safeFilePrefix =
      validated.calculationName
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'User';
    const fileName = `${safeFilePrefix}_NumerologyReport_${lang}.html`;

    const includePdf = payload.includePdf !== false;
    const pdfJobId = includePdf ? numerologyReportDao.generatePdfJobId() : null;

    const record = {
      reportId,
      userId,
      profileId: payload.profileId || null,
      fullName: validated.fullName,
      calculationName: validated.calculationName,
      dob: validated.dob,
      birthDate: validated.birthDate,
      targetDate: validated.targetDate,
      gender: payload.gender || null,
      alternativeNames: payload.alternativeNames || [],
      partner: payload.partner || null,
      system: 'chaldean',
      language: lang,
      summaryNumbers: built.summaryNumbers,
      sections: built.sections,
      generatedAt,
      pdfJob: includePdf
        ? {
            jobId: pdfJobId,
            status: 'ready',
            format: 'html',
            estimatedTimeSeconds: 0,
            fileName,
            pageCount: 22,
            downloadUrl: `/api/v1/numerology/report/${reportId}/pdf/download?lang=${lang}`,
            jsonUrl: `/api/v1/numerology/report/${reportId}/pdf/download?lang=${lang}&format=json`,
            htmlByLang: {},
          }
        : null,
    };

    if (includePdf) {
      record.pdfJob.htmlByLang[lang] = this.renderHtmlReport(record, lang);
    }

    numerologyReportDao.saveReport(record);

    return {
      reportId,
      system: 'chaldean',
      language: lang,
      status: 'ready',
      dataEndpoint: `/api/v1/numerology/report/${reportId}`,
      pdfJob: includePdf
        ? {
            jobId: pdfJobId,
            status: 'ready',
            format: 'html',
            estimatedTimeSeconds: 0,
            statusEndpoint: `/api/v1/numerology/report/${reportId}/pdf/status?lang=${lang}`,
            downloadUrl: `/api/v1/numerology/report/${reportId}/pdf/download?lang=${lang}`,
            jsonUrl: `/api/v1/numerology/report/${reportId}/pdf/download?lang=${lang}&format=json`,
          }
        : null,
      generatedAt,
    };
  }

  _resolveReportAndSections(reportId, langInput = null) {
    const record = numerologyReportDao.getById(reportId);
    if (!record) {
      const err = new Error('Numerology report not found.');
      err.statusCode = 404;
      throw err;
    }
    const lang = normalizeLanguage(langInput || record.language || 'en');
    if (lang === record.language) {
      return { record, lang, sections: record.sections };
    }
    const rebuilt = this.build22Sections({
      fullName: record.fullName,
      calculationName: record.calculationName,
      dob: record.dob,
      birthDate: record.birthDate,
      targetDate: record.targetDate,
      gender: record.gender,
      alternativeNames: record.alternativeNames,
      partner: record.partner,
      lang,
    });
    return { record, lang, sections: rebuilt.sections };
  }

  getReport(reportId, langInput = null, sectionsFilter = null) {
    const { record, lang, sections } = this._resolveReportAndSections(reportId, langInput);
    let filteredSections = sections;

    if (sectionsFilter && sectionsFilter !== 'all') {
      const requested = String(sectionsFilter)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      filteredSections = {};
      for (const key of requested) {
        if (sections[key]) filteredSections[key] = sections[key];
      }
    }

    return {
      reportId: record.reportId,
      language: lang,
      generatedAt: record.generatedAt,
      sections: filteredSections,
    };
  }

  getCoreCalculations(reportId, langInput = null) {
    const { record, lang, sections } = this._resolveReportAndSections(reportId, langInput);
    const keys = [
      '1_personalDetails',
      '2_numerologySummary',
      '3_psychicNumberAnalysis',
      '4_destinyNumberAnalysis',
      '5_nameNumerology',
      '6_compoundNumberAnalysis',
    ];
    const subset = {};
    for (const k of keys) subset[k] = sections[k];
    return { reportId: record.reportId, language: lang, generatedAt: record.generatedAt, sections: subset };
  }

  getLifeProfile(reportId, langInput = null) {
    const { record, lang, sections } = this._resolveReportAndSections(reportId, langInput);
    const keys = [
      '7_personalityAndCharacterAnalysis',
      '8_careerAndProfessionalAnalysis',
      '9_financialAndWealthAnalysis',
      '10_loveRelationshipAndMarriage',
      '11_familyAndSocialLife',
      '12_strengthsAndWeaknesses',
      '13_luckyNumbersAndFavorableInfluences',
    ];
    const subset = {};
    for (const k of keys) subset[k] = sections[k];
    return { reportId: record.reportId, language: lang, generatedAt: record.generatedAt, sections: subset };
  }

  getCyclesOptimization(reportId, langInput = null) {
    const { record, lang, sections } = this._resolveReportAndSections(reportId, langInput);
    const keys = [
      '14_personalYearCycleAnalysis',
      '15_personalMonthAndDayAnalysis',
      '16_numerologyCompatibility',
      '17_nameCorrectionAndOptimization',
      '18_missingAndRepeatingNumbers',
      '19_remediesAndPersonalRecommendations',
      '20_lifePhaseAnalysis',
      '21_finalPersonalizedConclusion',
      '22_technicalCalculationAndSourceReferences',
    ];
    const subset = {};
    for (const k of keys) subset[k] = sections[k];
    return { reportId: record.reportId, language: lang, generatedAt: record.generatedAt, sections: subset };
  }

  getCompoundNumber(compoundNumber, langInput = 'en') {
    const num = parseInt(compoundNumber, 10);
    if (Number.isNaN(num) || num < 1 || num > 52) {
      throw createValidationError('compoundNumber must be an integer between 1 and 52.', [
        { field: 'compoundNumber', issue: 'Must be an integer from 1 to 52' },
      ]);
    }
    const lang = normalizeLanguage(langInput || 'en');
    return getCompoundEntry(num, lang);
  }

  async getPdfStatus(reportId, langInput = null) {
    const { record, lang, sections } = this._resolveReportAndSections(reportId, langInput);
    const safeFilePrefix =
      record.calculationName
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'User';
    const fileName = `${safeFilePrefix}_NumerologyReport_${lang}.html`;

    if (!record.pdfJob) {
      record.pdfJob = {
        jobId: numerologyReportDao.generatePdfJobId(),
        status: 'ready',
        format: 'html',
        htmlByLang: {},
      };
    }

    if (!record.pdfJob.htmlByLang) record.pdfJob.htmlByLang = {};
    if (!record.pdfJob.htmlByLang[lang]) {
      record.pdfJob.htmlByLang[lang] = this.renderHtmlReport({ ...record, sections }, lang);
    }

    return {
      reportId: record.reportId,
      language: lang,
      status: 'ready',
      format: 'html',
      downloadUrl: `/api/v1/numerology/report/${record.reportId}/pdf/download?lang=${lang}`,
      jsonUrl: `/api/v1/numerology/report/${record.reportId}/pdf/download?lang=${lang}&format=json`,
      fileName,
      pageCount: 22,
      generatedAt: record.pdfJob.generatedAt || record.generatedAt,
    };
  }

  async getPdfDownload(reportId, langInput = null, format = 'html') {
    const { record, lang, sections } = this._resolveReportAndSections(reportId, langInput);
    const safeFilePrefix =
      record.calculationName
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'User';
    const fileName = `${safeFilePrefix}_NumerologyReport_${lang}.html`;

    if (String(format).toLowerCase() === 'json') {
      return {
        format: 'json',
        fileName: `${safeFilePrefix}_NumerologyReport_${lang}.json`,
        payload: {
          reportId: record.reportId,
          language: lang,
          format: 'json',
          downloadUrl: `/api/v1/numerology/report/${record.reportId}/pdf/download?lang=${lang}`,
          generatedAt: record.generatedAt,
          sections,
        },
      };
    }

    if (!record.pdfJob) {
      record.pdfJob = { jobId: numerologyReportDao.generatePdfJobId(), status: 'ready', format: 'html', htmlByLang: {} };
    }
    if (!record.pdfJob.htmlByLang) record.pdfJob.htmlByLang = {};
    if (!record.pdfJob.htmlByLang[lang]) {
      record.pdfJob.htmlByLang[lang] = this.renderHtmlReport({ ...record, sections }, lang);
    }

    return {
      format: 'html',
      html: record.pdfJob.htmlByLang[lang],
      fileName,
    };
  }

  listReports(userId = null, query = {}) {
    return numerologyReportDao.listByUser(userId, query);
  }
}

module.exports = new NumerologyReportService();
