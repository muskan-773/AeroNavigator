const AppError = require('../utils/AppError');

/**
 * Runs a Zod schema and converts failure into the centralized 400 pipeline
 * with field-level details, so controllers stay two lines long.
 */
function parseOr400(schema, data, label = 'request') {
  const outcome = schema.safeParse(data);
  if (!outcome.success) {
    const details = {};
    for (const issue of outcome.error.issues) {
      details[issue.path.join('.') || '_'] = issue.message;
    }
    throw new AppError(400, `Invalid ${label}`, details);
  }
  return outcome.data;
}

module.exports = { parseOr400 };
