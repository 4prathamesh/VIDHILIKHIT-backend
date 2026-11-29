const PDFDocument = require("pdfkit");
const { DateTime } = require("luxon");
const numerologyService = require("./numerology.service");

const PAGE_WIDTH = 612;
const CONTENT_X = 54;
const CONTENT_WIDTH = 504;
const INK = "#1D3034";
const MUTED = "#53676A";
const TEAL = "#187A78";
const GOLD = "#B4823D";

function renderPage(doc, pageNumber, title, sections) {
  doc.addPage();
  let bodySize = 10.2;
  const contentLimit = 620;
  const measureContent = () =>
    sections.reduce((total, section) => {
      const headingHeight = doc.heightOfString(section.heading, {
        width: CONTENT_WIDTH,
        font: "Helvetica-Bold",
        fontSize: 12,
      });
      const paragraphsHeight = section.paragraphs.reduce(
        (height, paragraph) =>
          height +
          doc.heightOfString(paragraph, {
            width: CONTENT_WIDTH,
            font: "Helvetica",
            fontSize: bodySize,
            lineGap: 1.5,
          }) +
          8,
        0,
      );
      return total + headingHeight + 8 + paragraphsHeight + 3;
    }, 0);
  while (measureContent() > contentLimit && bodySize > 7) bodySize -= 0.5;

  doc.rect(0, 0, PAGE_WIDTH, 12).fill(TEAL);
  doc
    .fillColor(GOLD)
    .font("Helvetica-Bold")
    .fontSize(9)
    .text("VIDHILIKHIT  /  CHALDEAN NUMEROLOGY", CONTENT_X, 34, {
      characterSpacing: 0.6,
    });
  doc
    .fillColor(INK)
    .font("Helvetica-Bold")
    .fontSize(23)
    .text(title, CONTENT_X, 58, { width: CONTENT_WIDTH });
  doc
    .moveTo(CONTENT_X, 94)
    .lineTo(CONTENT_X + CONTENT_WIDTH, 94)
    .lineWidth(1)
    .strokeColor("#D6E0DD")
    .stroke();

  let y = 110;
  for (const section of sections) {
    doc
      .fillColor(TEAL)
      .font("Helvetica-Bold")
      .fontSize(12)
      .text(section.heading, CONTENT_X, y, { width: CONTENT_WIDTH });
    y +=
      doc.heightOfString(section.heading, {
        width: CONTENT_WIDTH,
        font: "Helvetica-Bold",
        fontSize: 12,
      }) + 5;

    for (const paragraph of section.paragraphs) {
      doc
        .fillColor(INK)
        .font("Helvetica")
        .fontSize(bodySize)
        .text(paragraph, CONTENT_X, y, {
          width: CONTENT_WIDTH,
          lineGap: 1.5,
        });
      y +=
        doc.heightOfString(paragraph, {
          width: CONTENT_WIDTH,
          font: "Helvetica",
          fontSize: bodySize,
          lineGap: 1.5,
        }) + 8;
    }
    y += 3;
  }

  doc
    .moveTo(CONTENT_X, 744)
    .lineTo(CONTENT_X + CONTENT_WIDTH, 744)
    .lineWidth(0.7)
    .strokeColor("#D6E0DD")
    .stroke();
  doc
    .fillColor(MUTED)
    .font("Helvetica")
    .fontSize(8)
    .text(
      "Reflective guidance only. Numerology does not determine or guarantee life outcomes.",
      CONTENT_X,
      754,
      { width: 410 },
    );
  doc.text(
    `${String(pageNumber).padStart(2, "0")} / 10`,
    CONTENT_X + 440,
    754,
    { width: 64, align: "right" },
  );
}

function getNameSum(nameBreakdown) {
  return nameBreakdown.words
    .map(({ word, wordSum }) => `${word} = ${wordSum}`)
    .join("  |  ");
}

function buildPages({
  fullName,
  calculationName,
  dob,
  targetDate,
  profile,
  breakdown,
  psychic,
  destiny,
}) {
  const birth = profile.birthNumber;
  const lifePath = profile.destinyNumber;
  const name = profile.nameNumber;
  const cycles = numerologyService.getPersonalCyclesForecast(
    dob,
    targetDate.year,
  );
  const birthAnalysis = numerologyService.getDestinyDeepAnalysis(birth.root);
  const destinyAnalysis = numerologyService.getDestinyDeepAnalysis(
    lifePath.root,
  );
  const letterRows = breakdown.nameBreakdown.words.map(
    (word) =>
      `${word.word}: ${word.letters.map(({ char, value }) => `${char}(${value})`).join(" + ")} = ${word.wordSum}`,
  );
  const dateDigits = dob
    .replace(/-/g, "")
    .split("")
    .map(Number)
    .filter((digit) => digit > 0);
  const counts = Array.from(
    { length: 10 },
    (_, digit) => dateDigits.filter((item) => item === digit).length,
  );
  const present = counts
    .map((count, digit) => (count > 0 && digit > 0 ? digit : null))
    .filter((digit) => digit !== null);
  const missing = counts
    .map((count, digit) => (count === 0 && digit > 0 ? digit : null))
    .filter((digit) => digit !== null);
  const repeated = counts
    .map((count, digit) =>
      count > 1 ? `${digit} appears ${count} times` : null,
    )
    .filter(Boolean);
  const nameCompound = name.compound;
  const targetDateText = targetDate.toFormat("dd LLL yyyy");

  return [
    {
      title: "Your Personal Numerology Report",
      sections: [
        {
          heading: "Prepared for",
          paragraphs: [
            `${fullName}  |  Date of birth: ${numerologyService.formatDob(dob)}`,
            `Calculation spelling: ${calculationName}. This report uses the Chaldean letter-value system and the date supplied for the personal-cycle snapshot (${targetDateText}).`,
          ],
        },
        {
          heading: "A practical way to read this report",
          paragraphs: [
            `Your core pattern is ${birth.root} (birth day), ${lifePath.root} (full date), and ${name.root} (name), with the original compound totals ${birth.compound}, ${lifePath.compound}, and ${nameCompound}. Read the single-digit roots as a compact theme and keep the compound totals visible as calculation context.`,
            "Numerology is a symbolic framework for reflection, not a scientific forecast. The observations that follow are prompts for noticing habits, preferences, and choices. Keep what feels useful, test it against lived experience, and use ordinary evidence when making important decisions.",
          ],
        },
        {
          heading: "At a glance",
          paragraphs: [
            `Birth number ${birth.root}: ${birthAnalysis.archetype}. Destiny number ${lifePath.root}: ${destinyAnalysis.archetype}. Name number ${name.root}: ${name.title}.`,
            "The report moves from transparent calculations to personality and life-area reflections, then closes with practical prompts. No number fixes a career, relationship, health outcome, or future event.",
          ],
        },
      ],
    },
    {
      title: "Core Numbers & Calculations",
      sections: [
        {
          heading: "Birth number / Mulank",
          paragraphs: [
            `The day of birth is reduced to ${birth.root} while retaining compound ${birth.compound}. The calculation is ${breakdown.destinyBreakdown.steps[0].formula}. In this tradition, the birth number is read as a lens on instinctive reactions, immediate preferences, and the style a person may bring to everyday interactions.`,
            `The number ${birth.root} is associated with ${birth.planetaryRuler}. The existing profile describes its archetype as “${birth.title}.” Treat the archetype as a vocabulary for reflection rather than a fixed personality label.`,
          ],
        },
        {
          heading: "Destiny number / Bhagyank",
          paragraphs: [
            `The full date reduces to ${lifePath.root}, with compound total ${lifePath.compound}. The engine's verified breakdown is: ${breakdown.destinyBreakdown.steps.map((step) => `${step.component}: ${step.formula}`).join("; ")}; final reduction ${breakdown.destinyBreakdown.reductionFormula}.`,
            `This number is traditionally used to discuss long-range priorities and recurring learning themes. It does not predict specific events. Its practical value is in asking which goals feel meaningful and what consistent actions support them.`,
          ],
        },
        {
          heading: "Name number / Namank",
          paragraphs: [
            `The Chaldean sum for the calculation spelling is ${nameCompound}, reducing to ${name.root}. Word totals: ${getNameSum(breakdown.nameBreakdown)}.`,
            `The name number is commonly interpreted as an outward expression or communication lens. It is calculated from the exact English spelling shown in this report; changing a spelling changes the arithmetic and should never be treated as a requirement.`,
          ],
        },
      ],
    },
    {
      title: "Psychic Pattern & Personality",
      sections: [
        {
          heading: `Birth number ${birth.root}: inner preferences`,
          paragraphs: [
            `${birthAnalysis.summary} Its listed strengths include ${birthAnalysis.strengths.join("; ").toLowerCase()}. These qualities can be useful when they are chosen deliberately: confidence can support initiative, sensitivity can improve listening, and persistence can help complete work.`,
            `The same pattern can become tiring when overused. The traditional challenge notes include ${birthAnalysis.challenges.join("; ").toLowerCase()}. Notice whether any of these appear in a particular context rather than assuming they describe you everywhere. A small experiment, such as asking for feedback or pausing before a decision, is more useful than judging yourself by a label.`,
          ],
        },
        {
          heading: "Thinking, emotion, and communication",
          paragraphs: [
            `A balanced reading of birth number ${birth.root} asks how you respond under pressure, what helps you regain perspective, and how you communicate needs. The associated ruler is ${birth.planetaryRuler}; the symbolism can be used as a prompt to consider your preferred pace, social energy, and way of restoring focus.`,
            "Separate an observed behavior from an identity claim. “I sometimes avoid a difficult conversation” points toward a practice; “I am always avoidant” closes off options. Record examples from work, family, and friendships to see which patterns are stable and which are situational.",
          ],
        },
        {
          heading: "Reflection prompts",
          paragraphs: [
            "Which strength helps you most when a task becomes uncertain? Which challenge appears only when you are tired or overloaded? What would a trusted colleague or friend add to your self-description? Write one answer for each; these observations make the symbolic reading personal without treating it as a verdict.",
          ],
        },
      ],
    },
    {
      title: "Destiny Themes & Direction",
      sections: [
        {
          heading: `Destiny number ${lifePath.root}`,
          paragraphs: [
            `${destinyAnalysis.summary} In a reflective reading, the full-date number can represent themes that become more visible through long-term choices: the responsibilities you accept, the skills you deepen, and the kind of contribution you want to make.`,
            `The profile's ${lifePath.root} archetype is “${destinyAnalysis.archetype},” associated with ${lifePath.planetaryRuler}. Use that language as a starting point, then compare it with your own history. Which parts fit your actual decisions? Which parts do not? Your experience has priority over a generalized description.`,
          ],
        },
        {
          heading: "Purpose as a set of choices",
          paragraphs: [
            "Purpose is not a single hidden job title. It can be expressed through the quality of work, the people served, and the standards maintained. Translate the broad themes into a short list of skills to practice, relationships to strengthen, and commitments to review. A direction becomes more reliable when it is supported by evidence, feedback, and realistic planning.",
            "When evaluating an opportunity, consider role fit, compensation, learning, health, and family needs alongside personal meaning. Numerology can offer a journaling prompt, but it cannot replace research, professional advice, or a clear-eyed assessment of trade-offs.",
          ],
        },
        {
          heading: "Strengths and growth edges",
          paragraphs: [
            `The stored interpretation for ${lifePath.root} highlights strengths such as ${destinyAnalysis.strengths.slice(0, 3).join("; ").toLowerCase()}. Potential friction points include ${destinyAnalysis.challenges.slice(0, 2).join("; ").toLowerCase()}. Convert a strength into a repeatable behavior, and pair each growth edge with one practical safeguard.`,
            "For example, if persistence is a strength, define a stopping rule so effort remains sustainable. If decisiveness is difficult, set a time limit and identify the information needed to choose. The goal is not to “fix” a number but to make a useful behavior easier to repeat.",
          ],
        },
      ],
    },
    {
      title: "Name Numerology & Compounds",
      sections: [
        {
          heading: "Transparent Chaldean spelling breakdown",
          paragraphs: [
            `The name used for calculation is ${calculationName}. The Chaldean map assigns letters values from 1 through 8; no letter is assigned 9. The name totals ${nameCompound}, reducing to ${name.root}.`,
            ...letterRows,
          ],
        },
        {
          heading: `Compound ${nameCompound} and root ${name.root}`,
          paragraphs: [
            `The compound is preserved rather than discarded: ${nameCompound} -> ${String(nameCompound).split("").join(" + ")} -> ${name.root}. In this report, the compound is the arithmetic total and the root is the reduced value used for the broad symbolic theme. Both should be shown so the calculation remains auditable.`,
            `The profile associates ${name.root} with ${name.planetaryRuler} and describes it as “${name.title}.” Consider how your name is used in different settings: formal records, professional introductions, creative work, or a familiar nickname. This is context for reflection, not evidence that a spelling controls outcomes.`,
          ],
        },
        {
          heading: "Name choices are optional",
          paragraphs: [
            "A name or spelling adjustment is a personal decision, not a numerological obligation. Before changing a legal or professional name, weigh identity, family context, documentation, discoverability, and practical costs. A symbolic calculation alone is not a sufficient reason to make a change.",
            "If comparing spellings, calculate each exact version with the same mapping and retain the letter-by-letter sum. Do not infer that a higher, lower, or preferred total guarantees success.",
          ],
        },
      ],
    },
    {
      title: "Career, Skills & Resources",
      sections: [
        {
          heading: "Work themes",
          paragraphs: [
            `The combination in this report is birth ${birth.root}, destiny ${lifePath.root}, and name ${name.root}. A practical career reading looks for overlap between what energizes you, what you can learn to do well, and what an organization or customer genuinely needs. The number descriptions can suggest questions about communication, initiative, structure, or collaboration; they cannot identify a guaranteed profession.`,
            "Review your strongest recent work examples. What problem did you solve, what did others rely on you for, and which part of the work was sustainable? Those concrete observations are better evidence for a career choice than a number match.",
          ],
        },
        {
          heading: "Professional development",
          paragraphs: [
            `For a useful next step, choose one skill that supports your current goals and define a practice schedule. The ${lifePath.root} profile's listed strengths include ${destinyAnalysis.strengths.slice(0, 2).join(" and ").toLowerCase()}; pair one with a measurable outcome such as clearer documentation, stronger presentations, or more reliable delivery.`,
            "Ask a manager, mentor, or peer for specific feedback. Compare the feedback with your own view, then choose one adjustment for the next month. Small feedback loops help turn broad traits into skills that can be observed and improved.",
          ],
        },
        {
          heading: "Money and decision-making",
          paragraphs: [
            "Numerology does not forecast income, investment performance, or financial security. A grounded money plan starts with cash flow, emergency reserves, debt terms, time horizon, and personal risk tolerance. Keep written agreements for shared expenses and seek a qualified financial professional for consequential decisions.",
            "A simple monthly review can make spending and saving visible: list recurring costs, check progress against goals, and decide in advance what discretionary spending is comfortable. Use the reading as a reminder to act intentionally, not as a substitute for financial analysis.",
          ],
        },
      ],
    },
    {
      title: "Relationships & Social Life",
      sections: [
        {
          heading: "Connection and communication",
          paragraphs: [
            `The symbolic combination of ${birth.root}, ${lifePath.root}, and ${name.root} can be used to explore how you balance personal preferences with shared responsibilities. In relationships, compatibility is built through respect, communication, repair after conflict, and aligned expectations. No single number can establish whether two people will be a good match.`,
            "Notice your communication under stress. Do you ask directly for what you need, leave space for the other person, and return to unresolved topics? These habits have more influence on day-to-day relationship quality than a compatibility label.",
          ],
        },
        {
          heading: "Family and community",
          paragraphs: [
            `The ${birth.root} interpretation describes ${birthAnalysis.archetype.toLowerCase()} qualities. Consider how those themes appear in family or social roles: are you often the organizer, listener, mediator, initiator, or person who needs quiet time? The answer may differ across groups and life stages.`,
            "Healthy support includes boundaries. Caring for others does not require taking responsibility for every outcome. Clarify what you can offer, ask what others can manage themselves, and make room for your own rest and priorities.",
          ],
        },
        {
          heading: "A constructive compatibility check",
          paragraphs: [
            "For a partnership, compare practical topics directly: communication preferences, money habits, household responsibilities, future plans, and the way disagreements are handled. Treat symbolic similarities or differences as conversation starters only. Never use a reading to pressure someone into a relationship, marriage, or major decision.",
            "A strong connection allows both people to remain individuals while building shared agreements. Revisit those agreements as circumstances change.",
          ],
        },
      ],
    },
    {
      title: "Personal Cycles & Planning",
      sections: [
        {
          heading: `Personal year ${cycles.personalYear.number} · ${cycles.personalYear.year}`,
          paragraphs: [
            `The existing cycle engine identifies ${cycles.personalYear.number} as the personal-year number for ${cycles.personalYear.year}. Its theme is: ${cycles.personalYear.theme}. The cycle is a traditional planning lens, not a prediction that a particular event must occur.`,
            "Use the theme to choose a focus for the year. Write one goal, the smallest next action, and a date to review progress. Keep the plan flexible enough to respond to new information, health needs, and responsibilities.",
          ],
        },
        {
          heading: `Personal month ${cycles.personalMonth.number} · ${cycles.personalMonth.label}`,
          paragraphs: [
            `The current personal-month reading is ${cycles.personalMonth.number}: ${cycles.personalMonth.theme}. This can act as a short-term prompt for where to place attention. It does not make a day or month inherently lucky or unlucky.`,
            "Choose a manageable monthly priority and define what “done” means. If the month becomes unusually busy, reduce scope rather than treating the cycle as a demand to accomplish more.",
          ],
        },
        {
          heading: `Personal day ${cycles.personalDay.number} · ${targetDateText}`,
          paragraphs: [
            `For ${targetDateText}, the engine returns personal-day number ${cycles.personalDay.number}: ${cycles.personalDay.theme}. Treat that statement as a reflection prompt. Ordinary constraints such as deadlines, health, and other people's availability remain the deciding factors.`,
            `This report uses the target date submitted with the request, or today's date when no target date is supplied. The displayed calculation date is therefore explicit and reproducible.`,
          ],
        },
        {
          heading: "A nine-year perspective",
          paragraphs: [
            "The nine-year cycle can be used as a retrospective framework: note what you were learning, building, changing, or completing in each year. It is not a fixed sequence of external events. A useful review asks which choices helped, what circumstances changed, and what you want to carry forward.",
            "Keep a short annual note with goals, outcomes, and lessons. Over time, that record provides more personal insight than generalized cycle descriptions.",
          ],
        },
      ],
    },
    {
      title: "Patterns, Habits & Wellbeing",
      sections: [
        {
          heading: "Birth-date digit pattern",
          paragraphs: [
            `Ignoring zeroes, the date contains the digits ${dateDigits.join(", ")}. Present digits from 1–9: ${present.join(", ") || "none"}. Missing digits from 1–9: ${missing.join(", ") || "none"}. ${repeated.length ? `Repeated digits: ${repeated.join("; ")}.` : "No non-zero digit repeats."}`,
            "These counts are simple observations about the written date. Traditional interpretations sometimes assign symbolic qualities to them, but a missing digit does not mean a person lacks a trait. Skills and habits are learned through experience, support, and practice.",
          ],
        },
        {
          heading: "Build useful routines",
          paragraphs: [
            "Choose one area where a small system would make life easier: a weekly planning session, a calendar reminder, a regular movement break, a simple budget review, or a pause before responding to stressful messages. Make the action small enough to repeat on a busy day.",
            "For emotional wellbeing, use approaches that work for you and seek qualified support when needed. A numerology report is not a health assessment or treatment recommendation. Avoid replacing professional care with rituals, gemstones, or symbolic explanations.",
          ],
        },
        {
          heading: "Low-pressure reflection",
          paragraphs: [
            "What is one quality you want to practice more deliberately? What environment makes that quality easier to express? What boundary would protect your time or attention? Choose one answer and turn it into a specific action for the next seven days.",
            "Review the result without blame. If it helped, keep it; if it did not, adjust the approach. This practical cycle of noticing, trying, and revising is more dependable than waiting for a number to change circumstances.",
          ],
        },
      ],
    },
    {
      title: "Integration & Technical Notes",
      sections: [
        {
          heading: "Bringing the themes together",
          paragraphs: [
            `Your calculated anchors are birth ${birth.compound} -> ${birth.root}, destiny ${lifePath.compound} -> ${lifePath.root}, and name ${nameCompound} -> ${name.root}. The numbers are consistent outputs of the specified calculation engine; their interpretations are symbolic and open to personal judgment.`,
            "A useful summary is not a prediction. It is a small set of questions: Which strengths do you want to rely on? Which habits need support? What decision can be improved by gathering more information or talking with someone you trust?",
          ],
        },
        {
          heading: "Life phases and personal agency",
          paragraphs: [
            "Life stages are shaped by education, opportunity, relationships, health, culture, and individual choices. This report does not assign fixed events or outcomes to an age. When thinking about the future, focus on adaptable plans, meaningful relationships, and skills that remain useful as circumstances evolve.",
            "Any recommendations here are optional. No gemstone, ritual, name change, purchase, or paid service is necessary to avoid harm or secure a particular outcome.",
          ],
        },
        {
          heading: "Calculation method and references",
          paragraphs: [
            "System: Chaldean letter mapping for English A–Z, values 1–8; no letter is assigned 9. Birth and destiny numbers are calculated from the supplied Gregorian date. Name totals use the supplied English calculation spelling. Compound totals are retained alongside their reduced roots.",
            `Calculation date: ${targetDate.toISODate()}. Date of birth: ${dob}. The report is assembled from deterministic backend calculations and the existing number interpretations; no AI system calculates the numbers.`,
            "This document offers cultural and symbolic reflection, not scientific, medical, financial, legal, or psychological advice. Verify important calculations and consult qualified professionals for consequential decisions.",
          ],
        },
      ],
    },
  ];
}

class NumerologyReportService {
  async createPdf({
    fullName,
    nameUsedForCalculation,
    dob,
    targetDate: targetDateInput,
  }) {
    const calculationName = (nameUsedForCalculation || fullName).trim();
    if (!/^[A-Za-z][A-Za-z .'-]*$/.test(calculationName)) {
      const err = new Error(
        "Provide an English A-Z spelling in nameUsedForCalculation for Chaldean name calculations.",
      );
      err.statusCode = 400;
      throw err;
    }

    const birthDate = DateTime.fromFormat(dob, "yyyy-MM-dd", { zone: "utc" });
    if (
      !birthDate.isValid ||
      birthDate.toFormat("yyyy-MM-dd") !== dob ||
      birthDate > DateTime.utc()
    ) {
      const err = new Error(
        "dob must be a real date in YYYY-MM-DD format and cannot be in the future.",
      );
      err.statusCode = 400;
      throw err;
    }

    const targetDate = targetDateInput
      ? DateTime.fromFormat(targetDateInput, "yyyy-MM-dd", { zone: "utc" })
      : DateTime.utc();
    if (
      !targetDate.isValid ||
      (targetDateInput && targetDate.toFormat("yyyy-MM-dd") !== targetDateInput)
    ) {
      const err = new Error(
        "targetDate must be a real date in YYYY-MM-DD format.",
      );
      err.statusCode = 400;
      throw err;
    }

    const profile = numerologyService.calculateFullProfile({
      fullName: calculationName,
      dob,
      targetYear: targetDate.year,
    });
    const breakdown = numerologyService.getCalculationBreakdown(
      calculationName,
      dob,
      "chaldean",
    );
    const psychic = numerologyService.getDestinyDeepAnalysis(
      profile.birthNumber.root,
    );
    const destiny = numerologyService.getDestinyDeepAnalysis(
      profile.destinyNumber.root,
    );
    const pages = buildPages({
      fullName,
      calculationName,
      dob,
      targetDate,
      profile,
      breakdown,
      psychic,
      destiny,
    });

    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 40, right: 54, bottom: 20, left: 54 },
      autoFirstPage: false,
      bufferPages: false,
    });
    const chunks = [];
    const pdf = new Promise((resolve, reject) => {
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
    });

    pages.forEach((page, index) =>
      renderPage(doc, index + 1, page.title, page.sections),
    );
    doc.end();
    const buffer = await pdf;
    const safeName =
      fullName
        .normalize("NFKD")
        .replace(/[^A-Za-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 48) || "Numerology";
    return { buffer, fileName: `${safeName}_Numerology_Report.pdf` };
  }
}

module.exports = new NumerologyReportService();
