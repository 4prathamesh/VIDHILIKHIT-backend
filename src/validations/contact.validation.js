const Joi = require('joi');

const submitContactSchema = Joi.object({
  fullName: Joi.string().trim().min(2).max(100).messages({
    'string.empty': 'Full name is required.',
    'string.min': 'Full name must be at least 2 characters.',
    'string.max': 'Full name cannot exceed 100 characters.',
  }),
  name: Joi.string().trim().min(2).max(100).optional(),
  email: Joi.string().trim().email().max(255).required().messages({
    'any.required': 'Email address is required.',
    'string.empty': 'Email address is required.',
    'string.email': 'Please provide a valid email address.',
  }),
  subject: Joi.string().trim().min(2).max(200).required().messages({
    'any.required': 'Subject is required.',
    'string.empty': 'Subject is required.',
    'string.min': 'Subject must be at least 2 characters.',
    'string.max': 'Subject cannot exceed 200 characters.',
  }),
  message: Joi.string().trim().min(10).max(5000).required().messages({
    'any.required': 'Message is required.',
    'string.empty': 'Message is required.',
    'string.min': 'Message must be at least 10 characters.',
    'string.max': 'Message cannot exceed 5000 characters.',
  }),
})
  .or('fullName', 'name')
  .messages({
    'object.missing': 'Full name is required.',
  });

module.exports = {
  submitContactSchema,
};
