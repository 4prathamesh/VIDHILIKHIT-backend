const Joi = require('joi');

const personSchema = Joi.object({
  role: Joi.string().valid('groom', 'bride', 'personA', 'personB').optional(),
  fullName: Joi.string().trim().min(1).max(120).optional(),
  name: Joi.string().trim().min(1).max(120).optional(),
  gender: Joi.string().valid('male', 'female', 'other').optional(),
  dob: Joi.string().trim().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  tob: Joi.string().trim().optional().allow(null, ''),
  tobTime: Joi.string().trim().optional().allow(null, ''),
  tobChoice: Joi.string().valid('exact', 'approximate', 'unknown').optional(),
  pob: Joi.string().trim().max(200).optional().allow(null, ''),
  latitude: Joi.number().min(-90).max(90).optional(),
  longitude: Joi.number().min(-180).max(180).optional(),
  timeZone: Joi.string().trim().optional().allow(null, ''),
});

const generateMatchmakingReportSchema = Joi.object({
  matchId: Joi.string().trim().max(64).optional().allow(null, ''),
  profileId: Joi.string().trim().max(64).optional().allow(null, ''),
  language: Joi.string().trim().max(20).optional().allow(null, ''),
  lang: Joi.string().trim().max(20).optional().allow(null, ''),
  chartStyle: Joi.string().valid('north_indian', 'south_indian').optional(),
  ayanamsa: Joi.string().trim().optional(),
  nodeCalculationMode: Joi.string().valid('MEAN', 'TRUE', 'mean', 'true').optional(),
  includePdf: Joi.boolean().optional(),
  includeSections: Joi.alternatives().try(Joi.string(), Joi.array().items(Joi.string())).optional(),
  personA: personSchema.optional(),
  personB: personSchema.optional(),
  person1: personSchema.optional(),
  person2: personSchema.optional(),
}).custom((value, helpers) => {
  if ((!value.personA && !value.person1) || (!value.personB && !value.person2)) {
    return helpers.message('Both personA (or person1) and personB (or person2) are required.');
  }
  return value;
});

module.exports = { generateMatchmakingReportSchema };
