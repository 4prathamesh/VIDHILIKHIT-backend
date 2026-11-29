const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const numerologyReportService = require("../src/services/numerology-report.service");

describe("Dedicated numerology report PDF", () => {
  test("generates a ten-page PDF without changing numerology calculation APIs", async () => {
    const { buffer, fileName } = await numerologyReportService.createPdf({
      fullName: "Arjun Sharma",
      dob: "1999-07-29",
      targetDate: "2026-11-29",
    });

    assert.ok(buffer.subarray(0, 8).toString("ascii").startsWith("%PDF-"));
    assert.equal(
      (buffer.toString("latin1").match(/\/Type \/Page\b/g) || []).length,
      10,
    );
    assert.equal(fileName, "Arjun_Sharma_Numerology_Report.pdf");
  });

  test("rejects invalid dates and missing Latin calculation spellings", async () => {
    await assert.rejects(
      numerologyReportService.createPdf({
        fullName: "Arjun Sharma",
        dob: "1999-02-31",
      }),
      { statusCode: 400 },
    );
    await assert.rejects(
      numerologyReportService.createPdf({
        fullName: "अर्जुन शर्मा",
        dob: "1999-07-29",
      }),
      { statusCode: 400 },
    );
  });
});
