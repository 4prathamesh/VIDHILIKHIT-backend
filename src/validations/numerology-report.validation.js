// Joi validation schema for Complete Chaldean Numerology Report generation.
// Note: Deep domain rules (real YYYY-MM-DD DOB, Latin A-Z spelling, Chaldean purity)
// are validated in numerologyReportService.validateGenerateInput to return the exact
// spec-compliant NUMEROLOGY_REPORT_VALIDATION_ERROR envelope.
const Joi = require('joi');

const generateNumerologyReportSchema = Joi.object({
  profileId: Joi.string().trim().max(64).optional().allow(null, ''),
  fullName: Joi.string().trim().max(120).optional().allow(''),
  nameUsedForCalculation: Joi.string().trim().max(120).optional().allow(null, ''),
  dob: Joi.string().trim().optional().allow(null, ''),
  gender: Joi.string().trim().valid('male', 'female', 'other', 'Male', 'Female', 'Other').optional().allow(null, ''),
  targetDate: Joi.string().trim().optional().allow(null, ''),
  system: Joi.string().trim().optional().allow(null, ''),
  language: Joi.string().trim().max(20).optional().allow(null, ''),
  lang: Joi.string().trim().max(20).optional().allow(null, ''),
  includeNameOptimization: Joi.boolean().optional(),
  alternativeNames: Joi.array().items(Joi.string().trim().max(120)).optional(),
  partner: Joi.object({
    fullName: Joi.string().trim().max(120).required(),
    dob: Joi.string().trim().required(),
  }).optional().allow(null),
  includePdf: Joi.boolean().optional(),
});

module.exports = { generateNumerologyReportSchema };
