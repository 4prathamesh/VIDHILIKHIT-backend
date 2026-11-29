const numerologyReportService = require("../services/numerology-report.service");

class NumerologyReportController {
  async download(req, res, next) {
    try {
      const { buffer, fileName } = await numerologyReportService.createPdf(
        req.body,
      );
      res.set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Length": buffer.length,
      });
      return res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new NumerologyReportController();
