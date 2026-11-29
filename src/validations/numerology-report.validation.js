const Joi = require("joi");

const numerologyReportSchema = Joi.object({
  fullName: Joi.string().trim().min(1).max(120).required(),
  nameUsedForCalculation: Joi.string()
    .trim()
    .max(120)
    .pattern(/^[A-Za-z][A-Za-z .'-]*$/)
    .allow(""),
  dob: Joi.string().required(),
  targetDate: Joi.string().optional(),
});

module.exports = { numerologyReportSchema };
